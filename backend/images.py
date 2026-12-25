"""Checks that an upload really is a picture before anything is written to disk."""
import warnings
from io import BytesIO

from PIL import Image, ImageOps

MAX_FILE_SIZE = 10 * 1024 * 1024  # keep in step with UPLOAD_CONFIG in the frontend
MAX_PIXELS = 100_000_000

# The extension comes from the content, never from the name the browser sent.
EXTENSIONS = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}


THUMBNAIL_SIZE = 320


class InvalidImage(Exception):
    """The message is safe to show to the user."""


def image_extension(content: bytes) -> str:
    if len(content) > MAX_FILE_SIZE:
        raise InvalidImage(f"File too large (max {MAX_FILE_SIZE // (1024 * 1024)}MB)")
    try:
        with warnings.catch_warnings():
            # Pillow warns about very large pictures; the limit below decides.
            warnings.simplefilter("ignore", Image.DecompressionBombWarning)
            with Image.open(BytesIO(content), formats=list(EXTENSIONS)) as image:
                if image.width * image.height > MAX_PIXELS:
                    raise InvalidImage("Image has too many pixels")
                extension = EXTENSIONS[image.format]
                image.load()
    except InvalidImage:
        raise
    except Exception as error:
        raise InvalidImage("Invalid image format") from error
    return extension


def make_thumbnail(source: str, target: str) -> None:
    with Image.open(source) as image:
        # Lets JPEGs be decoded at a fraction of their size.
        image.draft("RGB", (THUMBNAIL_SIZE * 2, THUMBNAIL_SIZE * 2))
        small = ImageOps.exif_transpose(image).convert("RGB")
        small.thumbnail((THUMBNAIL_SIZE * 2, THUMBNAIL_SIZE))
        small.save(target, "WEBP", quality=80)
