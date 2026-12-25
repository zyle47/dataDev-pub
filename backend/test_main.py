import os
import shutil
import tempfile
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from images import MAX_FILE_SIZE
from database import prepare_database
from main import app, get_db

# Create temporary database for tests
TEST_DB_PATH = tempfile.mktemp(suffix=".db")
TEST_DATABASE_URL = f"sqlite:///{TEST_DB_PATH}"

# Override the engine and SessionLocal
engine = create_engine(TEST_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db

client = TestClient(app)

TEMP_UPLOAD_DIR = "test_uploads"
TEMP_THUMBNAIL_DIR = "test_thumbnails"


@pytest.fixture(scope="session", autouse=True)
def setup_and_teardown():
    os.makedirs(TEMP_UPLOAD_DIR, exist_ok=True)
    os.makedirs(TEMP_THUMBNAIL_DIR, exist_ok=True)

    # Override app state dirs
    app.state.UPLOAD_DIR = TEMP_UPLOAD_DIR
    app.state.THUMBNAIL_DIR = TEMP_THUMBNAIL_DIR

    prepare_database(engine)

    yield

    shutil.rmtree(TEMP_UPLOAD_DIR)
    shutil.rmtree(TEMP_THUMBNAIL_DIR)
    engine.dispose()
    os.remove(TEST_DB_PATH)


def picture(format="PNG", size=(40, 30)):
    buffer = BytesIO()
    Image.new("RGB", size, "teal").save(buffer, format)
    return buffer.getvalue()


def upload(content, name="test.png", content_type="image/png"):
    return client.post("/images/", files={"file": (name, content, content_type)})


def upload_dummy_image():
    response = upload(picture())
    assert response.status_code == 200
    return response.json()["image_id"]


# ------------------ TEST CASES ------------------

@pytest.mark.parametrize("format, extension", [("PNG", ".png"), ("JPEG", ".jpg"), ("WEBP", ".webp")])
def test_upload_image(format, extension):
    response = upload(picture(format), name="whatever.html")
    assert response.status_code == 200
    # the extension follows the content, not the name that was sent
    assert response.json()["url"].endswith(extension)


@pytest.mark.parametrize("content", [
    b"<script>alert(1)</script>",
    os.urandom(1024),
    b"",
    picture()[:60],
])
def test_upload_that_is_not_a_picture_is_refused(content):
    before = os.listdir(TEMP_UPLOAD_DIR)
    response = upload(content)
    assert response.status_code == 400
    assert os.listdir(TEMP_UPLOAD_DIR) == before


def test_too_large_upload_is_refused():
    response = upload(picture() + b"0" * MAX_FILE_SIZE)
    assert response.status_code == 400
    assert "too large" in response.json()["detail"]


def test_bulk_upload_keeps_the_good_ones():
    response = client.post("/images/bulk", files=[
        ("files", ("good.png", picture(), "image/png")),
        ("files", ("bad.png", b"nope", "image/png")),
    ])
    data = response.json()
    assert (data["success_count"], data["error_count"]) == (1, 1)
    assert data["errors"] == [{"filename": "bad.png", "error": "Invalid image format"}]


def test_thumbnail_is_small_and_goes_away_with_the_image():
    image_id = upload(picture(size=(2000, 1000)), name="wide.png").json()["image_id"]
    listed = next(i for i in client.get("/images/").json() if i["image_id"] == image_id)
    assert listed["name"] == "wide.png"

    response = client.get(listed["thumbnail"])
    assert Image.open(BytesIO(response.content)).size == (640, 320)
    assert len(os.listdir(TEMP_THUMBNAIL_DIR)) == 1

    client.delete(f"/images/{image_id}")
    assert os.listdir(TEMP_THUMBNAIL_DIR) == []
    assert client.get(listed["thumbnail"]).status_code == 404


def test_database_from_the_first_version_still_works(tmp_path):
    old = create_engine(f"sqlite:///{tmp_path}/old.db")
    with old.begin() as connection:
        connection.execute(text("CREATE TABLE images (id INTEGER PRIMARY KEY, filename VARCHAR)"))
        connection.execute(text("INSERT INTO images (filename) VALUES ('a.png')"))
    prepare_database(old)
    prepare_database(old)  # and starting again changes nothing
    with old.begin() as connection:
        assert connection.execute(text("SELECT id, filename, name FROM images")).all() == [(1, "a.png", None)]
    old.dispose()


def test_put_replaces_the_whole_set():
    url = f"/images/{upload_dummy_image()}/annotations"
    box = {"type": "box", "x": 1, "y": 2, "w": 3, "h": 4}
    client.put(url, json=[{**box, "label": "old"}, {**box, "label": "stays"}])
    response = client.put(url, json=[{**box, "label": "stays"}, {**box, "label": "new"}])
    assert response.status_code == 200
    assert [a["label"] for a in client.get(url).json()] == ["stays", "new"]


def test_refused_put_changes_nothing():
    url = f"/images/{upload_dummy_image()}/annotations"
    box = {"type": "box", "label": "keep", "x": 1, "y": 2, "w": 3, "h": 4}
    client.put(url, json=[box])
    assert client.put(url, json=[{**box, "label": "  "}]).status_code == 422
    assert client.get(url).json() == [box]


def test_event_says_which_image_and_who_changed_it():
    image_id = upload_dummy_image()
    with client.websocket_connect("/ws") as socket:
        client.put(f"/images/{image_id}/annotations", json=[], headers={"X-Client-Id": "window-1"})
        assert socket.receive_json() == {
            "type": "annotations.updated",
            "image_id": image_id,
            "client_id": "window-1",
        }


@pytest.mark.parametrize("annotation", [
    {"type": "box", "label": "flat", "x": 1, "y": 1, "w": 0, "h": 5},
    {"type": "polygon", "label": "line", "points": [[0, 0], [5, 5]]},
    {"type": "polygon", "label": "broken", "points": [[0, 0], [5, 5], [9]]},
])
def test_impossible_shapes_are_refused(annotation):
    url = f"/images/{upload_dummy_image()}/annotations"
    assert client.post(url, json=[annotation]).status_code == 422


def test_add_annotations():
    image_id = upload_dummy_image()
    annotations = [
        {"type": "box", "label": "cat", "x": 10, "y": 20, "w": 100, "h": 200},
        {"type": "box", "label": "dog", "x": 50, "y": 60, "w": 80, "h": 120},
    ]
    response = client.post(f"/images/{image_id}/annotations", json=annotations)
    assert response.status_code == 200
    assert response.json() == {"status": "annotations saved"}


def test_get_annotations():
    image_id = upload_dummy_image()
    annotations = [{"type": "box", "label": "tree", "x": 5, "y": 5, "w": 10, "h": 15}]
    client.post(f"/images/{image_id}/annotations", json=annotations)

    response = client.get(f"/images/{image_id}/annotations")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert data[0]["label"] == "tree"


def test_download_annotations():
    image_id = upload_dummy_image()
    annotations = [{"type": "box", "label": "car", "x": 1, "y": 2, "w": 3, "h": 4}]
    client.post(f"/images/{image_id}/annotations", json=annotations)

    response = client.get(f"/images/{image_id}/download-annotations")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/json"


def test_add_annotations_to_nonexistent_image():
    non_existent_id = 9999
    annotations = [{"type": "box", "label": "ghost", "x": 1, "y": 1, "w": 1, "h": 1}]
    response = client.post(f"/images/{non_existent_id}/annotations", json=annotations)
    assert response.status_code == 404


def test_add_invalid_annotation_format():
    image_id = upload_dummy_image()
    invalid_annotations = [{"label": "missing_type", "x": 0, "y": 0, "w": 10, "h": 10}]
    response = client.post(f"/images/{image_id}/annotations", json=invalid_annotations)
    assert response.status_code == 422
