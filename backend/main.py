from fastapi import FastAPI, UploadFile, File, HTTPException, Depends, Body, Header, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from database import SessionLocal, engine, prepare_database
from models import Annotation
from schemas import AnnotationSchema
from crud import (
    create_image,
    delete_image,
    get_all_images,
    get_annotations_by_image,
    get_image,
    replace_annotations,
    save_annotations,
)
from images import MAX_FILE_SIZE, InvalidImage, image_extension, make_thumbnail
import os
import uuid
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
import json


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Through nginx or the Vite dev server everything is on one origin, so this only
# matters for a frontend served from somewhere else: "http://a.example,http://b.example"
ALLOWED_ORIGINS = [origin for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if origin]

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# app.state for configurable paths
app.state.UPLOAD_DIR = "uploads"
app.state.THUMBNAIL_DIR = "data/thumbnails"
favicon_path = 'static/favicon.ico'

os.makedirs(app.state.UPLOAD_DIR, exist_ok=True)
os.makedirs(app.state.THUMBNAIL_DIR, exist_ok=True)

prepare_database(engine)
app.mount("/uploads", StaticFiles(directory=app.state.UPLOAD_DIR), name="uploads")
app.mount("/static", StaticFiles(directory="static"), name="static")

# WebSocket client management for live broadcasts
_ws_clients: set[WebSocket] = set()

async def broadcast_event(event: dict) -> None:
    """Broadcast event to all connected WebSocket clients."""
    dead_clients = set()
    for ws in _ws_clients:
        try:
            await ws.send_json(event)
        except Exception:
            # mark disconnected clients for removal
            dead_clients.add(ws)
    _ws_clients.difference_update(dead_clients)


async def broadcast_annotations(image_id: int, client_id: str | None) -> None:
    """client_id lets the window that made the change ignore its own event."""
    await broadcast_event({"type": "annotations.updated", "image_id": image_id, "client_id": client_id})


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    _ws_clients.add(websocket)
    try:
        while True:
            # keep connection alive
            await websocket.receive_text()
    except WebSocketDisconnect:
        _ws_clients.discard(websocket)
    except Exception:
        _ws_clients.discard(websocket)


@app.get('/favicon.ico', include_in_schema=False)
async def favicon():
    return FileResponse(favicon_path)


@app.get("/")
def read_root():
    with open("static/api_description.json", "r") as file:
        data = json.load(file)
    return data


def store_upload(file: UploadFile, db: Session) -> dict:
    """Save one checked picture. Raises InvalidImage when it is not one."""
    content = file.file.read(MAX_FILE_SIZE + 1)
    filename = f"{uuid.uuid4()}{image_extension(content)}"
    filepath = os.path.join(app.state.UPLOAD_DIR, filename)

    with open(filepath, "wb") as buffer:
        buffer.write(content)

    image = create_image(db, filename, file.filename)
    return {"image_id": image.id, "url": f"/uploads/{filename}"}


@app.post("/images/")
async def upload_image(file: UploadFile = File(...), db: Session = Depends(get_db)):
    try:
        # Decoding a big picture takes a moment; do not hold up everyone else.
        uploaded = await run_in_threadpool(store_upload, file, db)
    except InvalidImage as error:
        raise HTTPException(status_code=400, detail=str(error))

    await broadcast_event({"type": "images.updated", "image_id": uploaded["image_id"]})
    return uploaded


@app.post("/images/bulk")
async def upload_images_bulk(files: list[UploadFile] = File(...), db: Session = Depends(get_db)):
    """Upload multiple images at once"""
    uploaded = []
    errors = []

    for file in files:
        try:
            stored = await run_in_threadpool(store_upload, file, db)
            uploaded.append({**stored, "original_name": file.filename})
        except InvalidImage as error:
            errors.append({"filename": file.filename, "error": str(error)})

    if uploaded:
        await broadcast_event({"type": "images.updated"})

    return {
        "uploaded": uploaded,
        "errors": errors,
        "total": len(files),
        "success_count": len(uploaded),
        "error_count": len(errors),
    }


@app.get("/images/")
def list_images(db: Session = Depends(get_db)):
    images = get_all_images(db)
    return images


def thumbnail_path(filename: str) -> str:
    return os.path.join(app.state.THUMBNAIL_DIR, f"{filename}.webp")


@app.get("/images/{image_id}/thumbnail")
def get_thumbnail(image_id: int, db: Session = Depends(get_db)):
    """A small version for the list, made the first time somebody asks for it"""
    image = get_image(db, image_id)
    source = image and os.path.join(app.state.UPLOAD_DIR, image.filename)
    if not image or not os.path.exists(source):
        raise HTTPException(status_code=404, detail="Image not found")

    path = thumbnail_path(image.filename)
    if not os.path.exists(path):
        # Written under another name first, so a second request never gets half a file.
        draft = f"{path}.{uuid.uuid4()}"
        make_thumbnail(source, draft)
        os.replace(draft, path)
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "max-age=31536000, immutable"})


@app.post("/images/{image_id}/annotations")
async def add_annotations(
    image_id: int,
    annotations: list[AnnotationSchema] = Body(...),
    db: Session = Depends(get_db),
    x_client_id: str | None = Header(default=None),
):
    if not get_image(db, image_id):
        raise HTTPException(status_code=404, detail="Image not found")

    save_annotations(db, image_id, annotations)
    await broadcast_annotations(image_id, x_client_id)
    return {"status": "annotations saved"}


@app.put("/images/{image_id}/annotations")
async def set_annotations(
    image_id: int,
    annotations: list[AnnotationSchema] = Body(...),
    db: Session = Depends(get_db),
    x_client_id: str | None = Header(default=None),
):
    """Replace all annotations of an image with the given set"""
    if not get_image(db, image_id):
        raise HTTPException(status_code=404, detail="Image not found")

    replace_annotations(db, image_id, annotations)
    await broadcast_annotations(image_id, x_client_id)
    return {"status": "annotations saved"}


@app.get("/images/{image_id}/annotations")
def get_annotations(image_id: int, db: Session = Depends(get_db)):
    ann = get_annotations_by_image(db, image_id)
    return ann


@app.get("/images/{image_id}/download-annotations")
def download_annotations(image_id: int, db: Session = Depends(get_db)):
    annotations = get_annotations_by_image(db, image_id)

    if not annotations:
        raise HTTPException(status_code=404, detail="No annotations found")

    return JSONResponse(
        annotations,
        headers={"Content-Disposition": f'attachment; filename="{image_id}_annotations.json"'},
    )


@app.delete("/images/{image_id}/annotations")
async def delete_all_annotations(
    image_id: int,
    db: Session = Depends(get_db),
    x_client_id: str | None = Header(default=None),
):
    if not get_image(db, image_id):
        raise HTTPException(status_code=404, detail="Image not found")

    deleted_count = db.query(Annotation).filter(Annotation.image_id == image_id).delete()
    db.commit()
    await broadcast_annotations(image_id, x_client_id)
    return {"status": "success", "deleted_count": deleted_count}


@app.delete("/images/{image_id}")
async def delete_image_endpoint(image_id: int, db: Session = Depends(get_db)):
    """Delete an image and all its annotations"""
    image = get_image(db, image_id)
    if not image:
        raise HTTPException(status_code=404, detail="Image not found")

    # Delete all annotations for this image
    db.query(Annotation).filter(Annotation.image_id == image_id).delete()

    # Delete the image and its thumbnail from disk
    filename = delete_image(db, image_id)
    if filename:
        for path in (os.path.join(app.state.UPLOAD_DIR, filename), thumbnail_path(filename)):
            try:
                os.remove(path)
            except FileNotFoundError:
                pass
    # notify clients that images changed
    await broadcast_event({"type": "images.updated", "image_id": image_id})
    return {"status": "success", "message": "Image and all annotations deleted"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
