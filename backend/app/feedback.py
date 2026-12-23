"""Bug reports and ideas sent from the app (Settings → Report a problem).

The app adds the technical details (page, device, last error) so nobody has to ask for them.
Reports are read in TotalMant Admin → Feedback; each new one is also e-mailed to whoever runs the server.
"""
import logging
import uuid
from datetime import datetime, timedelta
from email.message import EmailMessage
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import events
from . import models as m
from .config import APP_VERSION, MAX_UPLOAD_MB, SMTP_FROM, SMTP_HOST, SMTP_USER, UPLOAD_DIR
from .db import SessionLocal, get_db
from .lang import pick
from .permissions import Ctx, group_ctx
from .reminders import send_mail

log = logging.getLogger("totalmaint.feedback")
router = APIRouter(prefix="/api/feedback")

KINDS = ("bug", "idea")
STATUSES = ("new", "in_progress", "solved")
MAX_SHOTS = 3
MAX_PER_DAY = 20  # per person
EMAIL_KEY = "feedback_email"  # settings table; "" = no e-mail


def image_type(data: bytes) -> Optional[tuple[str, str]]:
    """(content type, extension) from the file's own first bytes, not from what the sender claims.
    Only plain pictures: the console shows them in the browser, so no SVG or HTML."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", ".webp"
    return None


def shots_of(db: Session, feedback_id: int) -> list[m.Attachment]:
    return list(db.scalars(select(m.Attachment).where(
        m.Attachment.entity_type == "feedback", m.Attachment.entity_id == feedback_id).order_by(m.Attachment.id)))


def delete_shots(db: Session, feedback_id: int) -> int:
    shots = shots_of(db, feedback_id)
    for a in shots:
        (UPLOAD_DIR / a.stored_name).unlink(missing_ok=True)
        db.delete(a)
    return len(shots)


def purge_user_feedback(db: Session, user_id: int) -> None:
    """An account that is deleted takes its reports and screenshots with it (no commit)."""
    for f in db.scalars(select(m.Feedback).where(m.Feedback.user_id == user_id)):
        delete_shots(db, f.id)
        db.delete(f)
    db.flush()


def _first_admin(db: Session) -> Optional[m.User]:
    return db.scalars(select(m.User).where(m.User.is_admin.is_(True)).order_by(m.User.id).limit(1)).first()


def recipient(db: Session) -> tuple[str, bool]:
    """(address, chosen): the address set in TotalMant Admin, otherwise the server's first account."""
    row = db.get(m.Setting, EMAIL_KEY)
    if row is not None:
        return row.value, True
    admin = _first_admin(db)
    return (admin.email if admin else ""), False


def notify(feedback_id: int) -> None:
    """E-mail a new report. Runs after the answer has gone out, so a slow mail server delays nobody."""
    if not SMTP_HOST:
        return
    with SessionLocal() as db:
        f = db.get(m.Feedback, feedback_id)
        to, _ = recipient(db)
        if f is None or not to:
            return
        user = db.get(m.User, f.user_id) if f.user_id else None
        group = db.get(m.Group, f.group_id) if f.group_id else None
        admin = _first_admin(db)
        lang = admin.lang if admin else "en"
        shots = len(shots_of(db, f.id))
        kind = pick(lang, "Problem", "Feil", "Problema") if f.kind == "bug" else pick(lang, "Idea", "Idé", "Idea")
        short = " ".join(f.text.split())
        msg = EmailMessage()
        msg["Subject"] = f"TotalMaint – {kind} #{f.id}: {short[:60]}{'…' if len(short) > 60 else ''}"
        msg["From"] = SMTP_FROM or SMTP_USER
        msg["To"] = to
        if user:
            msg["Reply-To"] = user.email  # answering the e-mail answers the person
        facts = [
            (pick(lang, "From", "Fra", "Da"), f"{user.name} <{user.email}>" if user else "–"),
            (pick(lang, "Family", "Familie", "Famiglia"), group.name if group else "–"),
            (pick(lang, "Page", "Side", "Pagina"), f.page or "–"),
            (pick(lang, "Version", "Versjon", "Versione"), f.app_version),
            (pick(lang, "Device", "Enhet", "Dispositivo"), f.device or "–"),
            (pick(lang, "Last error", "Siste feil", "Ultimo errore"), f.last_error or "–"),
            (pick(lang, "Screenshots", "Skjermbilder", "Schermate"), str(shots)),
        ]
        msg.set_content(f"{f.text}\n\n" + "\n".join(f"{k}: {v}" for k, v in facts)
                        + "\n\n" + pick(lang, "Screenshots and status: TotalMant Admin → Feedback",
                                        "Skjermbilder og status: TotalMant Admin → Tilbakemeldinger",
                                        "Schermate e stato: TotalMant Admin → Segnalazioni") + "\n")
        try:
            send_mail(msg)
            events.log(db, "mail_sent", f"Feedback #{f.id} to {to}")
        except Exception as exc:  # the report itself is already saved
            log.error("Feedback e-mail to %s failed: %s", to, exc)
            events.log(db, "mail_failed", f"Feedback #{f.id} to {to} – {type(exc).__name__}: {exc}")
        db.commit()


@router.post("")
def send_feedback(
    tasks: BackgroundTasks,
    kind: str = Form(...),
    text: str = Form(...),
    page: str = Form(""),
    device: str = Form(""),
    last_error: str = Form(""),
    files: list[UploadFile] = File(default=[]),
    ctx: Ctx = Depends(group_ctx),
    db: Session = Depends(get_db),
):
    """Every member may send one, whatever their role."""
    if kind not in KINDS:
        raise HTTPException(400, "Unknown kind of report")
    text = text.strip()
    if not text:
        raise HTTPException(400, "Write what happened")
    since = datetime.utcnow() - timedelta(days=1)
    if db.scalar(select(func.count(m.Feedback.id)).where(
            m.Feedback.user_id == ctx.user.id, m.Feedback.created_at >= since)) >= MAX_PER_DAY:
        raise HTTPException(429, "That's a lot of reports today – try again tomorrow")
    if len(files) > MAX_SHOTS:
        raise HTTPException(400, f"At most {MAX_SHOTS} screenshots")
    limit = MAX_UPLOAD_MB * 1024 * 1024
    pictures = []
    for up in files:  # check them all before anything is saved
        data = up.file.read(limit + 1)
        if len(data) > limit:
            raise HTTPException(413, f"File larger than {MAX_UPLOAD_MB} MB")
        typ = image_type(data)
        if typ is None:
            raise HTTPException(400, "Screenshots must be PNG, JPEG or WebP pictures")
        pictures.append((data, *typ))
    f = m.Feedback(user_id=ctx.user.id, group_id=ctx.group.id, kind=kind, text=text[:5000], page=page[:200],
                   device=device[:500], last_error=last_error[:500], lang=ctx.user.lang, app_version=APP_VERSION)
    db.add(f)
    db.flush()
    for i, (data, content_type, ext) in enumerate(pictures, 1):
        stored = f"{uuid.uuid4().hex}{ext}"
        (UPLOAD_DIR / stored).write_bytes(data)
        db.add(m.Attachment(entity_type="feedback", entity_id=f.id, filename=f"feedback-{f.id}-{i}{ext}",
                            stored_name=stored, content_type=content_type, size=len(data), uploaded_by_id=ctx.user.id))
    events.log(db, "feedback", f"{'Bug' if kind == 'bug' else 'Idea'} #{f.id} from {ctx.user.email}", ctx.user, ctx.group.id)
    db.commit()
    tasks.add_task(notify, f.id)
    return {"ok": True, "id": f.id}
