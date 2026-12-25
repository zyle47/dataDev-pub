from sqlalchemy.orm import Session
from models import Image, Annotation
import json


def create_image(db: Session, filename: str, name: str | None = None):
    image = Image(filename=filename, name=name)
    db.add(image)
    db.commit()
    db.refresh(image)
    return image


def get_all_images(db: Session):
    return [
        {
            "image_id": img.id,
            "url": f"/uploads/{img.filename}",
            "name": img.name,
            # SQLite gives a deleted id to the next image; ?v= keeps browsers from showing the old one.
            "thumbnail": f"/images/{img.id}/thumbnail?v={img.filename}",
        }
        for img in db.query(Image).all()
    ]


def get_image(db: Session, image_id: int):
    return db.query(Image).filter(Image.id == image_id).first()


def replace_annotations(db: Session, image_id: int, annotations: list):
    """Swap the whole set in one transaction, so a failure never leaves half of it."""
    db.query(Annotation).filter(Annotation.image_id == image_id).delete()
    save_annotations(db, image_id, annotations)


def save_annotations(db: Session, image_id: int, annotations: list):
    for ann in annotations:
        annotation = Annotation(
            image_id=image_id,
            type=ann.type,
            data=json.dumps(ann.model_dump()),
            label=ann.label
        )
        db.add(annotation)
    db.commit()


def get_annotations_by_image(db: Session, image_id: int):
    anns = db.query(Annotation).filter(Annotation.image_id == image_id).all()
    return [json.loads(ann.data) for ann in anns]


def delete_image(db: Session, image_id: int):
    image = db.query(Image).filter(Image.id == image_id).first()
    if not image:
        return None
    filename = image.filename
    db.delete(image)
    db.commit()
    return filename
