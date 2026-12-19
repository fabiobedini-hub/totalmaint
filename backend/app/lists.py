"""The default lists: types of thing and predefined templates.

They live in the database so TotalMant Admin can change them without a code update.
templates_data.py (and BUILTIN_KINDS below) stay the source of the built-in ones:

  * on every start `seed()` adds built-in entries that are missing, and refreshes the ones the
    admin has not touched (customized = False), so improvements in the code still arrive;
  * once the admin edits a built-in entry it is customized and left alone, until "Reset to original";
  * built-in entries can be hidden but not deleted (otherwise the next start would bring them back);
    entries made in the console can be deleted.

Template data (JSON in TemplateDef.data):
  {"name": {"en", "no", "it"},
   "components": [{"key": "roof", "name": {"en", "no", "it"}}],
   "tasks": [{"title": {...}, "description": {...} or null, "every": 6, "unit": "months",
              "component": "roof" or null, "season": "MM-DD" or null,
              "skip_months": [11, 12, 1] (optional), "pause_from": "MM-DD" or null, "pause_to": "MM-DD" or null}]}
  season = fixed first due date; skip_months / pause_from-pause_to = seasonal pause copied to the task.
"""
import json
import re
from datetime import date, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import models as m
from .lang import LANGS, norm
from .recurrence import valid_md
from .templates_data import TASK_DESCRIPTIONS, TASK_TITLES_IT, TEMPLATES

UNITS = ("days", "weeks", "months", "years")
# icons the app can draw for a type of thing (frontend/app.js ICON)
ICONS = ("home", "car", "boat", "cabin", "bicycle", "motorcycle", "scooter", "other")
KEY_RE = re.compile(r"^[a-z0-9_]{1,30}$")

BUILTIN_KINDS = [
    ("home", "Home", "Hus", "Casa"),
    ("car", "Car", "Bil", "Auto"),
    ("boat", "Boat", "Båt", "Barca"),
    ("cabin", "Cabin", "Hytte", "Baita"),
    ("bicycle", "Bicycle", "Sykkel", "Bicicletta"),
    ("motorcycle", "Motorcycle", "Motorsykkel", "Moto"),
    ("scooter", "E-scooter", "Elsparkesykkel", "Monopattino elettrico"),
    ("other", "Other", "Annet", "Altro"),
]


# ---------------------------------------------------------------- built-in data, in the database format
def _builtin_kind(key: str) -> dict | None:
    for i, (k, en, no, it) in enumerate(BUILTIN_KINDS):
        if k == key:
            return {"key": k, "name_en": en, "name_no": no, "name_it": it, "icon": k, "position": i}
    return None


def _convert(tpl: dict) -> dict:
    """templates_data.py tuple format -> database format."""
    tasks = []
    for t in tpl["tasks"]:
        en, no, every, unit, comp, *season = t
        tasks.append({
            "title": {"en": en, "no": no, "it": TASK_TITLES_IT.get(en, en)},
            "description": TASK_DESCRIPTIONS.get(en),
            "every": every, "unit": unit, "component": comp, "season": season[0] if season else None,
        })
    return {
        "name": dict(tpl["name"]),
        "components": [{"key": k, "name": dict(v)} for k, v in tpl["components"].items()],
        "tasks": tasks,
    }


def builtin_templates() -> list[tuple[str, int, dict]]:
    """(kind, position, template) for every template in templates_data.py; template has key + data."""
    out = []
    for kind, bundles in TEMPLATES.items():
        for i, tpl in enumerate(bundles):
            out.append((kind, i, {"key": tpl["key"], "data": clean_template(_convert(tpl))}))
    return out


def builtin_template(key: str) -> tuple[str, int, dict] | None:
    return next((b for b in builtin_templates() if b[2]["key"] == key), None)


# ---------------------------------------------------------------- seeding
def seed(db: Session) -> list[str]:
    """Add missing built-in entries; refresh the untouched ones. Returns what changed (for the log).
    The app and the console can start at the same moment: if the other one wins the race, nothing to do."""
    try:
        return _seed(db)
    except IntegrityError:
        db.rollback()
        return []


def _seed(db: Session) -> list[str]:
    changed = []
    for key, *_ in BUILTIN_KINDS:
        b = _builtin_kind(key)
        row = db.get(m.ThingKind, key)
        if row is None:
            db.add(m.ThingKind(**b, active=True, builtin=True, customized=False))
            changed.append(f"kind {key}")
        elif not row.customized:
            for k, v in b.items():
                setattr(row, k, v)
            row.builtin = True
    rows = {t.key: t for t in db.scalars(select(m.TemplateDef))}
    for kind, pos, tpl in builtin_templates():
        data = json.dumps(tpl["data"], ensure_ascii=False)
        row = rows.get(tpl["key"])
        if row is None:
            db.add(m.TemplateDef(key=tpl["key"], kind=kind, data=data, position=pos,
                                 active=True, builtin=True, customized=False))
            changed.append(f"template {tpl['key']}")
        elif not row.customized and (row.data != data or row.kind != kind or row.position != pos):
            row.data, row.kind, row.position, row.builtin = data, kind, pos, True
            changed.append(f"template {tpl['key']} updated")
    db.commit()
    return changed


# ---------------------------------------------------------------- reading (main app)
def _txt(d: dict | None, lang: str) -> str | None:
    if not d:
        return None
    return d.get(lang) or d.get("en") or None


def kind_name(k: m.ThingKind, lang: str) -> str:
    return getattr(k, f"name_{norm(lang)}") or k.name_en


def kinds(db: Session, lang: str) -> list[dict]:
    """All types, in order. Hidden ones (active = False) are only for showing things that already have them."""
    q = select(m.ThingKind).order_by(m.ThingKind.position, m.ThingKind.key)
    return [{"key": k.key, "name": kind_name(k, lang), "icon": k.icon, "active": k.active} for k in db.scalars(q)]


def all_kind_names(db: Session, lang: str) -> dict[str, str]:
    return {k.key: kind_name(k, lang) for k in db.scalars(select(m.ThingKind))}


def kind_allowed(db: Session, key: str, current: str | None = None) -> bool:
    k = db.get(m.ThingKind, key)
    return k is not None and (k.active or key == current)


def template_data(t: m.TemplateDef) -> dict:
    return json.loads(t.data)


def list_templates(db: Session, kind: str, lang: str) -> list[dict]:
    lang = norm(lang)
    q = select(m.TemplateDef).where(m.TemplateDef.kind == kind, m.TemplateDef.active.is_(True)) \
        .order_by(m.TemplateDef.position, m.TemplateDef.id)
    out = []
    for t in db.scalars(q):
        d = template_data(t)
        out.append({"key": t.key, "name": _txt(d["name"], lang),
                    "task_titles": [_txt(x["title"], lang) for x in d["tasks"]]})
    return out


def find_template(db: Session, key: str) -> dict | None:
    t = db.scalar(select(m.TemplateDef).where(m.TemplateDef.key == key, m.TemplateDef.active.is_(True)))
    return template_data(t) if t else None


def task_text(task: dict, field: str, lang: str) -> str | None:
    return _txt(task.get(field), norm(lang))


# ---------------------------------------------------------------- checking what the console sends
def _names(d: dict | None, what: str, required: bool = True) -> dict:
    d = d or {}
    out = {lang: (d.get(lang) or "").strip() for lang in LANGS}
    if required and not out["en"]:
        raise ValueError(f"{what}: the English text is required")
    return out


def clean_template(raw: dict) -> dict:
    """Validate and normalise a template from the console. Raises ValueError with a readable message."""
    name = _names(raw.get("name"), "Name")
    comps, keys = [], set()
    for i, c in enumerate(raw.get("components") or [], 1):
        cname = _names(c.get("name"), f"Component {i}")
        key = (c.get("key") or "").strip() or re.sub(r"[^a-z0-9]+", "_", cname["en"].lower()).strip("_")[:30] or f"c{i}"
        base, n = key, 2
        while key in keys:
            key, n = f"{base}_{n}", n + 1
        keys.add(key)
        comps.append({"key": key, "name": cname})
    tasks = []
    for i, t in enumerate(raw.get("tasks") or [], 1):
        title = _names(t.get("title"), f"Task {i}")
        desc = _names(t.get("description"), f"Task {i} description", required=False)
        try:
            every = int(t.get("every") or 0)
        except (TypeError, ValueError):
            every = 0
        if every < 1 or every > 1000:
            raise ValueError(f"Task {i}: 'every' must be a whole number from 1 to 1000")
        unit = t.get("unit")
        if unit not in UNITS:
            raise ValueError(f"Task {i}: unknown interval unit")
        comp = t.get("component") or None
        if comp is not None and comp not in keys:
            raise ValueError(f"Task {i}: unknown component")
        season = (t.get("season") or "").strip() or None
        if season is not None:
            if not re.fullmatch(r"\d{2}-\d{2}", season):
                raise ValueError(f"Task {i}: the fixed date must look like MM-DD")
            try:
                date(2024, int(season[:2]), int(season[3:]))  # a leap year, so 02-29 is accepted
            except ValueError:
                raise ValueError(f"Task {i}: the fixed date is not a real day")
        try:
            months = sorted({int(x) for x in t.get("skip_months") or []})
        except (TypeError, ValueError):
            months = [0]
        if any(x < 1 or x > 12 for x in months):
            raise ValueError(f"Task {i}: the pause months are not valid")
        if len(months) == 12:
            raise ValueError(f"Task {i}: the pause cannot cover every month")
        p_from = (t.get("pause_from") or "").strip() or None
        p_to = (t.get("pause_to") or "").strip() or None
        if bool(p_from) != bool(p_to):
            raise ValueError(f"Task {i}: the pause period needs both a start and an end day")
        for d in (p_from, p_to):
            if d and not valid_md(d):
                raise ValueError(f"Task {i}: the pause period is not a real day")
        if p_from and p_from == p_to:
            raise ValueError(f"Task {i}: the pause period must start and end on different days")
        item = {"title": title, "description": desc if any(desc.values()) else None,
                "every": every, "unit": unit, "component": comp, "season": season}
        if months:
            item["skip_months"] = months
        if p_from:
            item["pause_from"], item["pause_to"] = p_from, p_to
        tasks.append(item)
    if not tasks:
        raise ValueError("A template needs at least one task")
    return {"name": name, "components": comps, "tasks": tasks}


def new_template_key(db: Session, kind: str, name_en: str) -> str:
    base = (re.sub(r"[^a-z0-9]+", "_", f"{kind}_{name_en}".lower()).strip("_") or kind)[:50]
    key, n = base, 2
    while db.scalar(select(func.count(m.TemplateDef.id)).where(m.TemplateDef.key == key)):
        key, n = f"{base}_{n}", n + 1
    return key


def touch(t: m.TemplateDef) -> None:
    t.updated_at = datetime.utcnow()
    if t.builtin:
        t.customized = True
