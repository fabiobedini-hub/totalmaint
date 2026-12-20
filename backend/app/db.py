from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import DATABASE_URL

_is_sqlite = DATABASE_URL.startswith("sqlite")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if _is_sqlite else {},
    pool_pre_ping=True,
)

if _is_sqlite:
    @event.listens_for(engine, "connect")
    def _sqlite_pragmas(dbapi_conn, _):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Columns added after the first release. create_all() makes new tables but never changes
# existing ones, so these are added by hand when missing. Existing rows get NULL.
NEW_COLUMNS = {
    "users": {
        "current_group_id": "INTEGER REFERENCES groups(id) ON DELETE SET NULL",
        "session_version": "INTEGER NOT NULL DEFAULT 0",
        "blocked": "BOOLEAN NOT NULL DEFAULT FALSE",
        "push_notifications": "BOOLEAN NOT NULL DEFAULT TRUE",
    },
    "vendors": {
        "group_id": "INTEGER REFERENCES groups(id) ON DELETE CASCADE",
    },
    "tasks": {
        "vendor_id": "INTEGER REFERENCES vendors(id) ON DELETE SET NULL",
        "created_by_id": "INTEGER REFERENCES users(id) ON DELETE SET NULL",
        "counter_interval": "FLOAT",
        "counter_next_due": "FLOAT",
        "counter_remind_before": "FLOAT",
        "vendor_status": "VARCHAR(12)",
        "vendor_requested_on": "DATE",
        "vendor_booked_for": "DATE",
        "last_pushed_on": "DATE",
        "skip_months": "VARCHAR(40)",
        "pause_from": "VARCHAR(5)",
        "pause_to": "VARCHAR(5)",
        "title_i18n": "TEXT",
        "description_i18n": "TEXT",
    },
    "components": {
        "name_i18n": "TEXT",
    },
    "assets": {
        "group_id": "INTEGER REFERENCES groups(id) ON DELETE CASCADE",
        "counter_unit": "VARCHAR(10) NOT NULL DEFAULT 'none'",
        "counter_value": "FLOAT",
        "counter_on": "DATE",
    },
    "spare_parts": {
        "vendor_id": "INTEGER REFERENCES vendors(id) ON DELETE SET NULL",
    },
    "completions": {
        "counter_value": "FLOAT",
        "vendor_id": "INTEGER REFERENCES vendors(id) ON DELETE SET NULL",
    },
}


def add_missing_columns() -> list[str]:
    added = []
    insp = inspect(engine)
    with engine.begin() as conn:
        for table, cols in NEW_COLUMNS.items():
            if not insp.has_table(table):
                continue
            have = {c["name"] for c in insp.get_columns(table)}
            for name, ddl in cols.items():
                if name not in have:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
                    added.append(f"{table}.{name}")
    return added


def link_part_suppliers() -> int:
    """Spare parts used to have a free-text supplier. Link each one to the vendor list:
    same name (ignoring case) -> that vendor, otherwise a new vendor is created. Runs once, when the vendor_id column is added."""
    from sqlalchemy import select
    from . import models as m
    n = 0
    with SessionLocal() as db:
        parts = db.scalars(select(m.SparePart).where(m.SparePart.vendor_id.is_(None), m.SparePart.supplier.is_not(None))).all()
        if not parts:
            return 0
        # vendors belong to a group: match and create inside the group of the part's thing
        by_name = {(v.group_id, v.company.strip().lower()): v for v in db.scalars(select(m.Vendor))}
        for p in parts:
            name = (p.supplier or "").strip()
            if not name:
                continue
            gid = p.asset.group_id if p.asset else None
            v = by_name.get((gid, name.lower()))
            if v is None:
                v = m.Vendor(company=name, active=True, group_id=gid)
                db.add(v)
                db.flush()
                by_name[(gid, name.lower())] = v
            p.vendor_id = v.id
            n += 1
        db.commit()
    return n


def link_template_texts() -> int:
    """Tasks and components made from a template before their texts were kept in every language
    only have the text in the language of the person who added them. Find that text in the
    templates (any language) and store all three, so they follow the reader's language too.
    Runs at start-up for rows without translations (quick). Text that matches no template stays as it is."""
    import json
    from sqlalchemy import select
    from . import models as m
    from .lang import LANGS, as_json

    def key(x: str | None) -> str:
        return (x or "").strip().lower()

    tasks: dict[str, dict] = {}   # any-language title -> template task
    comps: dict[str, dict] = {}   # any-language component name -> names
    n = 0
    with SessionLocal() as db:
        for t in db.scalars(select(m.TemplateDef).order_by(m.TemplateDef.builtin.desc(), m.TemplateDef.id)):
            try:
                data = json.loads(t.data)
            except ValueError:
                continue
            for task in data.get("tasks", []):
                for lang in LANGS:
                    tasks.setdefault(key((task.get("title") or {}).get(lang)), task)
            for c in data.get("components", []):
                for lang in LANGS:
                    comps.setdefault(key((c.get("name") or {}).get(lang)), c["name"])
        tasks.pop("", None)
        comps.pop("", None)
        for task in db.scalars(select(m.Task).where(m.Task.title_i18n.is_(None))):
            tpl = tasks.get(key(task.title))
            if tpl is None:
                continue
            task.title_i18n = as_json(tpl["title"])
            desc = tpl.get("description") or {}
            # only if the description was not changed (same text as the template in some language, or none at all)
            if key(task.description) in {key(desc.get(x)) for x in LANGS} | ({""} if not any(desc.values()) else set()):
                task.description_i18n = as_json(desc) if desc else None
            n += 1
        for c in db.scalars(select(m.Component).where(m.Component.name_i18n.is_(None))):
            names = comps.get(key(c.name))
            if names:
                c.name_i18n = as_json(names)
                n += 1
        db.commit()
    return n
