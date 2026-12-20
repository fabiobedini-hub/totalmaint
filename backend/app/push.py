"""Notifications on the phone (web push), the day a task is due.

How it works: the app (PWA) asks the phone's browser for a "push subscription" and sends it here.
Once a day, at REMINDER_HOUR, the server sends one notification to every device of every user who
has a task due that day. Tapping it opens the app.

The server signs the messages with its own key pair (VAPID). It is created once, by itself, in the
data folder (vapid_private.pem), like secret.key. Keep that file: with a new key every phone has to
switch notifications on again.

Web push only works over https (or on localhost). On iPhone the app must be added to the Home Screen
first (iOS 16.4 or newer).
"""
from __future__ import annotations

import base64
import json
import logging
from datetime import date, datetime

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import events
from . import models as m
from . import schemas as s
from .auth import admin_user, current_user
from .config import DATA_DIR, PUBLIC_URL, SMTP_FROM, VAPID_PRIVATE_KEY_FILE, VAPID_SUBJECT
from .db import get_db
from .lang import pick
from .recurrence import in_pause, task_pause

log = logging.getLogger("totalmaint.push")
router = APIRouter(prefix="/api/push")

try:  # the libraries are in requirements.txt; without them the app still runs, only push is off
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from pywebpush import WebPushException, webpush
except ImportError as _exc:  # pragma: no cover
    log.warning("Phone notifications are off: %s (run: pip install -r backend/requirements.txt)", _exc)
    webpush = None
    WebPushException = Exception


# ---------------------------------------------------------------- keys
def _key_file():
    return VAPID_PRIVATE_KEY_FILE or (DATA_DIR / "vapid_private.pem")


def _private_key() -> ec.EllipticCurvePrivateKey:
    path = _key_file()
    if not path.exists():
        key = ec.generate_private_key(ec.SECP256R1())
        path.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                           serialization.NoEncryption()))
        log.info("Push: created a new VAPID key in %s", path)
    return serialization.load_pem_private_key(path.read_bytes(), password=None)


def public_key() -> str:
    """The key the browser needs to subscribe (base64url, uncompressed P-256 point)."""
    raw = _private_key().public_key().public_bytes(serialization.Encoding.X962,
                                                    serialization.PublicFormat.UncompressedPoint)
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _subject() -> str:
    """Contact address the push services (Google, Apple, Mozilla) see. Apple wants mailto: or https:."""
    if VAPID_SUBJECT:
        return VAPID_SUBJECT
    if SMTP_FROM and "@" in SMTP_FROM:
        return f"mailto:{SMTP_FROM.split('<')[-1].strip('> ')}"
    if PUBLIC_URL.startswith("https://") and "localhost" not in PUBLIC_URL:
        return PUBLIC_URL
    return "mailto:noreply@totalmaint.app"


def enabled() -> bool:
    return webpush is not None


# ---------------------------------------------------------------- sending
def send(db: Session, user: m.User, payload: dict) -> dict:
    """Send one notification to every device of the user. Devices that are gone are removed.
    Returns {"devices", "sent", "errors"}."""
    subs = db.scalars(select(m.PushSubscription).where(m.PushSubscription.user_id == user.id)).all()
    out = {"devices": len(subs), "sent": 0, "errors": []}
    if not subs or not enabled():
        if not enabled():
            out["errors"].append("pywebpush is not installed")
        return out
    key_path = str(_key_file())
    _private_key()  # make sure the file exists
    data = json.dumps(payload)
    for sub in subs:
        try:
            webpush(
                subscription_info={"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
                data=data, vapid_private_key=key_path, vapid_claims={"sub": _subject()},
                ttl=12 * 3600, timeout=15,
            )
            sub.last_ok_at = datetime.utcnow()
            out["sent"] += 1
        except WebPushException as exc:
            code = getattr(getattr(exc, "response", None), "status_code", None)
            if code in (404, 410):  # the phone unsubscribed or the app was removed: forget the device
                db.delete(sub)
                out["errors"].append(f"device removed ({code})")
            else:
                out["errors"].append(f"{code or ''} {exc}".strip()[:200])
                log.warning("Push to %s failed: %s", user.email, exc)
        except Exception as exc:  # network trouble etc.: keep going with the other devices
            out["errors"].append(f"{type(exc).__name__}: {exc}"[:200])
            log.warning("Push to %s failed: %s", user.email, exc)
    return out


def due_today(db: Session, today: date, group_id: int | None = None) -> dict[int, list[m.Task]]:
    """Tasks due today, per user id, for users with notifications on and at least one device.
    Same rules as the e-mails: tasks of the user's groups, unassigned ones go to everybody."""
    with_device = set(db.scalars(select(m.PushSubscription.user_id)))
    users = [u for u in db.scalars(select(m.User).where(m.User.push_notifications.is_(True),
                                                        m.User.blocked.is_(False)))
             if u.id in with_device]
    if not users:
        return {}
    tasks = [t for t in db.scalars(select(m.Task).where(m.Task.active.is_(True), m.Task.next_due == today))
             if not in_pause(today, *task_pause(t))]
    groups_of: dict[int, set[int]] = {}
    for mem in db.scalars(select(m.Membership)):
        groups_of.setdefault(mem.user_id, set()).add(mem.group_id)
    out: dict[int, list[m.Task]] = {}
    for u in users:
        gids = groups_of.get(u.id, set())
        if group_id is not None:
            gids &= {group_id}
        mine = [t for t in tasks if t.asset.group_id in gids and t.assigned_to_id in (None, u.id)]
        if mine:
            out[u.id] = sorted(mine, key=lambda t: (t.asset.name, t.title_in(u.lang)))
    return out


def _payload(user: m.User, tasks: list[m.Task], today: date) -> dict:
    lang = user.lang
    if len(tasks) == 1:
        t = tasks[0]
        return {"title": pick(lang, "Today: ", "I dag: ", "Oggi: ") + t.title_in(lang),
                "body": t.asset.name + (f" – {t.component.name_in(lang)}" if t.component else ""),
                "url": f"/#/task/{t.id}", "tag": f"tm-due-{today.isoformat()}"}
    n = len(tasks)
    lines = [f"• {t.title_in(lang)} ({t.asset.name})" for t in tasks[:6]]
    if n > 6:
        lines.append(pick(lang, f"… and {n - 6} more", f"… og {n - 6} til", f"… e altre {n - 6}"))
    return {"title": pick(lang, f"{n} maintenance tasks today", f"{n} vedlikeholdsoppgaver i dag",
                          f"{n} attività di manutenzione oggi"),
            "body": "\n".join(lines), "url": "/#/", "tag": f"tm-due-{today.isoformat()}"}


def run_once(db: Session, force: bool = False) -> list[dict]:
    """Send today's "due today" notifications. Each task is notified once a day (force = again)."""
    today = date.today()
    summary = []
    per_user = due_today(db, today)
    notified: set[int] = set()
    for user_id, tasks in per_user.items():
        if not force and all(t.last_pushed_on == today for t in tasks):
            continue
        user = db.get(m.User, user_id)
        res = send(db, user, _payload(user, tasks, today))
        summary.append({"user": user.email, "tasks": [t.title_in(user.lang) for t in tasks], **res})
        if res["sent"]:
            notified.update(t.id for t in tasks)
    for tasks in per_user.values():
        for t in tasks:
            if t.id in notified:
                t.last_pushed_on = today
    if summary:
        events.log(db, "push", f"{sum(1 for x in summary if x['sent'])} of {len(summary)} user(s) notified on the phone")
    db.commit()
    return summary


# ---------------------------------------------------------------- API for the app
@router.get("/key")
def get_key(_: m.User = Depends(current_user)):
    """enabled=False when the push libraries are missing on the server."""
    return {"enabled": enabled(), "key": public_key() if enabled() else None}


@router.post("/subscribe")
def subscribe(body: s.PushSubscriptionIn, request: Request, user: m.User = Depends(current_user),
              db: Session = Depends(get_db)):
    """This device wants notifications for the logged-in user (a shared phone moves to whoever logs in)."""
    sub = db.scalar(select(m.PushSubscription).where(m.PushSubscription.endpoint == body.endpoint))
    if sub is None:
        sub = m.PushSubscription(endpoint=body.endpoint)
        db.add(sub)
    sub.user_id = user.id
    sub.p256dh, sub.auth = body.keys.p256dh, body.keys.auth
    sub.user_agent = (request.headers.get("user-agent") or "")[:300] or None
    db.commit()
    return {"ok": True, "devices": _count(db, user.id)}


@router.post("/unsubscribe")
def unsubscribe(body: s.PushEndpointIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    sub = db.scalar(select(m.PushSubscription).where(m.PushSubscription.endpoint == body.endpoint,
                                                     m.PushSubscription.user_id == user.id))
    if sub:
        db.delete(sub)
        db.commit()
    return {"ok": True, "devices": _count(db, user.id)}


@router.get("/devices")
def devices(user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    return {"devices": _count(db, user.id), "enabled": enabled()}


@router.post("/test")
def test(user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """One notification to all of your own devices, to check that it works."""
    res = send(db, user, {
        "title": "TotalMaint",
        "body": pick(user.lang, "Notifications work on this device.", "Varslene virker på denne enheten.",
                     "Le notifiche funzionano su questo dispositivo."),
        "url": "/#/settings", "tag": "tm-test",
    })
    db.commit()
    return res


@router.post("/run")
def run_now(_: m.User = Depends(admin_user), db: Session = Depends(get_db)):
    return {"enabled": enabled(), "result": run_once(db, force=True)}


def _count(db: Session, user_id: int) -> int:
    return len(db.scalars(select(m.PushSubscription.id).where(m.PushSubscription.user_id == user_id)).all())
