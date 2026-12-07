"""Account-owned document slots. Bytes are outside StaticFiles; metadata never contains a public URL."""

import io
import logging
import re
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import AccountDocument, User

ROOT = Path(__file__).resolve().parents[3] / "var" / "account_documents"
LIMIT = 25 * 1024 * 1024
SLOTS = {
    "student": {"certificate", "course"},
    "teacher": {"dbs", "id", "rtw", "cert", "safe"},
    "parent": {"registration"},
}
router = APIRouter()


def _authorize(user: User, role: str):
    roles = {m.role.value for m in user.memberships}
    # Accounts without a student/teacher membership or tutor profile use the parent view.
    if role == "parent" and not roles.intersection({"teacher", "student"}) and not user.tutor_profile:
        return
    if role not in SLOTS or role not in roles:
        raise HTTPException(403, "No membership for this document area")


def display_filename(name: str) -> str:
    return re.sub(r"[\x00-\x1f\x7f]", "", name.replace("\\", "/").split("/")[-1]).strip()[:200] or "Document"


def write_private(data: bytes, directory: Path) -> Path:
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = directory / uuid4().hex
    target = path.open("xb")
    try:
        with target:
            target.write(data)
    except Exception:
        remove_private(path)
        raise
    return path


def remove_private(path: Path):
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logging.getLogger(__name__).exception("Could not remove superseded private document")


def _meta(row: AccountDocument) -> dict:
    present = (ROOT / str(row.user_id) / row.storage_key).is_file()
    return {"kind": row.kind, "name": row.name, "status": "uploaded" if present else "unavailable"}


def _slot(user: User, role: str, kind: str):
    _authorize(user, role)
    if kind not in SLOTS[role]:
        raise HTTPException(404, "Unknown document slot")
    return select(AccountDocument).where(
        AccountDocument.user_id == user.id, AccountDocument.role == role, AccountDocument.kind == kind
    )


@router.get("/account/documents/{role}")
async def list_documents(role: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    _authorize(user, role)
    rows = (await db.scalars(select(AccountDocument).where(
        AccountDocument.user_id == user.id, AccountDocument.role == role
    ).order_by(AccountDocument.id))).all()
    return [_meta(row) for row in rows]


@router.post("/account/documents/{role}/{kind}")
async def put_document(role: str, kind: str, file: UploadFile = File(...),
                       user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    query = _slot(user, role, kind)
    data = await file.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise HTTPException(413, "Document exceeds 25 MB")
    if not data:
        raise HTTPException(400, "Empty file")
    if data.startswith(b"%PDF-"):
        mime = "application/pdf"
    else:
        # Certificates and identity documents are evidence, not avatars. Validate the
        # actual raster format but retain the original bytes, dimensions and filename.
        try:
            from pillow_heif import register_heif_opener
            register_heif_opener()
        except ImportError:
            pass
        try:
            with Image.open(io.BytesIO(data)) as img:
                mime = img.get_format_mimetype() or ""
                if mime not in {"image/jpeg", "image/png", "image/gif", "image/webp", "image/tiff",
                                "image/bmp", "image/heif", "image/heic", "image/avif"}:
                    raise ValueError("unsupported raster format")
                img.verify()
        except (ValueError, SyntaxError, OSError, Image.DecompressionBombError):
            raise HTTPException(415, "Choose a PDF or a supported photo") from None
    name = display_filename(file.filename or "Document")
    directory = ROOT / str(user.id)
    # Serialize replacements, including simultaneous first inserts, on MariaDB.
    await db.execute(select(User.id).where(User.id == user.id).with_for_update())
    row = (await db.scalars(query.with_for_update())).one_or_none()
    old_key = row.storage_key if row else None
    new = write_private(data, directory)
    try:
        if not row:
            row = AccountDocument(user_id=user.id, role=role, kind=kind)
            db.add(row)
        row.name, row.storage_key, row.media_type = name, new.name, mime
        await db.commit()
    except Exception:
        await db.rollback()
        remove_private(new)
        raise
    if old_key:
        remove_private(directory / old_key)
    return _meta(row)


@router.get("/account/documents/{role}/{kind}/file")
async def get_document(role: str, kind: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    row = (await db.scalars(_slot(user, role, kind))).one_or_none()
    path = ROOT / str(user.id) / row.storage_key if row else None
    if not path or not path.is_file():
        raise HTTPException(404, "Document not found")
    return private_response(path, row.name, row.media_type)


def private_response(path: Path, name: str, mime: str = "application/octet-stream"):
    return FileResponse(path, filename=name, media_type=mime, headers={
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    })
