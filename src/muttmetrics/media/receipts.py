"""Receipt files (#268): a photo of a paper receipt, a PDF, or an e-invoice.

- **Photos** are treated like capture photos (rotated, location and other
  metadata stripped, re-encoded as JPEG) but kept larger, so small print stays
  readable. The paper original is filed by the groomer; this is the copy.
- **PDFs and e-invoices (XML)** are kept **byte for byte**: for an electronic
  invoice the file itself is the original (GoBD), so it is never converted.

Files live under ``PHOTO_ROOT/receipts/<year>/`` (same disk, backups and
permissions as photos); ``storage`` does the writing.
"""

from __future__ import annotations

import uuid

from muttmetrics.media import images

MAX_UPLOAD_BYTES = images.MAX_UPLOAD_BYTES
# Readable small print on a phone photo of a till slip.
RECEIPT_EDGE = 2400
RECEIPT_QUALITY = 88

EXTENSIONS = {
    "image/jpeg": "jpg",
    "application/pdf": "pdf",
    "application/xml": "xml",
}


class ReceiptRejected(ValueError):
    """Not a file we keep as a receipt."""


class ReceiptTooLarge(ReceiptRejected):
    """Over MAX_UPLOAD_BYTES."""


def _looks_like_xml(data: bytes) -> bool:
    head = data[:512].lstrip(b"\xef\xbb\xbf \t\r\n")
    return head.startswith(b"<?xml") or head.startswith(b"<")


def process_receipt(data: bytes) -> tuple[bytes, str]:
    """Return (bytes to store, content type). Raises ReceiptRejected."""
    if not data:
        raise ReceiptRejected("Empty upload")
    if len(data) > MAX_UPLOAD_BYTES:
        raise ReceiptTooLarge(f"Upload is {len(data)} bytes; limit is {MAX_UPLOAD_BYTES}")

    # Decided by the bytes, never by the file name or what the browser claims.
    if data.startswith(b"%PDF-"):
        return data, "application/pdf"
    if _looks_like_xml(data):
        return data, "application/xml"
    try:
        processed = images.process_upload(data, max_edge=RECEIPT_EDGE, quality=RECEIPT_QUALITY)
    except images.ImageRejected as exc:
        raise ReceiptRejected("Not a photo, PDF or e-invoice") from exc
    return processed, "image/jpeg"


def build_key(year: int, content_type: str) -> str:
    """New unique key: 'receipts/<year>/<uuid4hex>.<ext>'."""
    return f"receipts/{year}/{uuid.uuid4().hex}.{EXTENSIONS[content_type]}"
