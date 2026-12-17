"""Image ingest for capture photos.

Bytes in, bytes out - no filesystem, no database. Everything stored goes
through process_upload, so every photo on disk is a plain JPEG with no
embedded metadata.
"""

from __future__ import annotations

from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener

# Teach Pillow to read iPhone HEIC. Once, at import.
register_heif_opener()

MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # generous for phone original
MAX_EDGE = 1600  # px on long edge after downscaling
JPEG_QUALITY = 85
THUMB_EDGE = 192  # px: an avatar in a list is 36-48 px, so 2-4x for sharp screens
THUMB_QUALITY = 80


class ImageRejected(ValueError):
    """The upload is not an image we are willing to store.

    ValueError because it means bad input from the caller, not a bug here -
    the API turns it into a 4xx, while anything else becomes 500.
    """


class ImageTooLarge(ImageRejected):
    """Upload exceeds MAX_UPLOAD_BYTES.

    Subclass so the API can answer 413 specifically while every other
    rejection stays a 415
    """


def process_upload(data: bytes, *, max_edge: int = MAX_EDGE, quality: int = JPEG_QUALITY) -> bytes:
    """Validate, rotate, strip metadata, downscale, re-encode as JPEG.

    Raises:
        ImageRejected: empty, too large, or not a decodable image.
    """
    if not data:
        raise ImageRejected("Empty upload")
    if len(data) > MAX_UPLOAD_BYTES:
        raise ImageTooLarge(f"Upload is {len(data)} bytes; limit is {MAX_UPLOAD_BYTES}")

    out = BytesIO()
    try:
        with Image.open(BytesIO(data)) as opened:
            # Apply the orientation tag BEFORE metadata is dropped
            img = ImageOps.exif_transpose(opened)

            # JPEG cannot encode RGBA / palette modes (HEIC, PNG, GIF)
            img = img.convert("RGB")

            # In place, keeps aspect ratio, never upscales
            img.thumbnail((max_edge, max_edge))

            # No exif= argument: this is where GPS and timestamps are dropped
            img.save(out, format="JPEG", quality=quality, optimize=True)
    except UnidentifiedImageError as exc:
        raise ImageRejected("Not a readable image") from exc
    except Image.DecompressionBombError as exc:
        raise ImageRejected("Image dimensions are implausibly large") from exc
    except OSError as exc:
        raise ImageRejected(f"Could not process image: {exc}") from exc

    return out.getvalue()


def thumbnail(data: bytes, edge: int = THUMB_EDGE) -> bytes:
    """A small copy of a stored photo, for lists. Made on request, never stored.

    The input is one of our own JPEGs (already rotated and stripped), so this
    only shrinks it. Square-ish crops are the browser's job (object-fit).
    """
    out = BytesIO()
    with Image.open(BytesIO(data)) as img:
        small = img.convert("RGB")
        small.thumbnail((edge, edge))
        small.save(out, format="JPEG", quality=THUMB_QUALITY, optimize=True)
    return out.getvalue()
