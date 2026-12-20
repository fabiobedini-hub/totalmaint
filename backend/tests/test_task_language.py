"""Tasks and components copied from a template follow the reader's language (bug: they stayed
in the language of whoever added them). Text the user types stays as written."""
from sqlalchemy import select

from app import models as m
from app.db import SessionLocal, link_template_texts


def _hp_task(api, asset_id):
    tasks = api.get(f"/api/assets/{asset_id}")["tasks"]
    return next(t for t in tasks if t["interval_unit"] == "months" and t["interval_value"] == 1)


def test_template_task_follows_language(api):
    api.patch("/api/me", {"lang": "it"})
    a = api.asset("Casa", "home")
    api.post(f"/api/assets/{a['id']}/apply-template?key=heat_pump", {})
    t = _hp_task(api, a["id"])
    assert t["title"] == "Pulisci i filtri dell'unità interna"
    assert t["component_name"] == "Pompa di calore"

    api.patch("/api/me", {"lang": "no"})
    t = _hp_task(api, a["id"])
    assert t["title"] == "Rens filtre i innedel"
    assert t["component_name"] == "Varmepumpe"
    assert api.get(f"/api/assets/{a['id']}")["components"][0]["name"] == "Varmepumpe"
    cal = api.get("/api/calendar?start=2026-12-01&end=2027-02-28")
    assert any(e["title"] == "Rens filtre i innedel" for e in cal)
    assert not any(e["title"] == "Pulisci i filtri dell'unità interna" for e in cal)

    api.patch("/api/me", {"lang": "en"})
    assert api.get(f"/api/tasks/{t['id']}")["title"] == "Clean heat pump indoor filters"


def test_saving_unchanged_keeps_translation_and_own_text_sticks(api):
    api.patch("/api/me", {"lang": "it"})
    a = api.asset("Casa", "home")
    api.post(f"/api/assets/{a['id']}/apply-template?key=heat_pump", {})
    t = api.get(f"/api/tasks/{_hp_task(api, a['id'])['id']}")
    keys = ("title", "description", "component_id", "interval_value", "interval_unit", "next_due",
            "remind_days_before", "active", "skip_months", "pause_from", "pause_to")
    body = {k: t[k] for k in keys}

    api.put(f"/api/tasks/{t['id']}", {**body, "interval_value": 2})  # other field changed, text as shown
    api.patch("/api/me", {"lang": "no"})
    assert api.get(f"/api/tasks/{t['id']}")["title"] == "Rens filtre i innedel"

    api.put(f"/api/tasks/{t['id']}", {**body, "title": "Filtri soggiorno"})  # the user's own name
    api.patch("/api/me", {"lang": "en"})
    assert api.get(f"/api/tasks/{t['id']}")["title"] == "Filtri soggiorno"


def test_template_not_applied_twice_in_another_language(api):
    api.patch("/api/me", {"lang": "it"})
    a = api.asset("Casa", "home")
    first = api.post(f"/api/assets/{a['id']}/apply-template?key=heat_pump", {})
    api.patch("/api/me", {"lang": "no"})
    again = api.post(f"/api/assets/{a['id']}/apply-template?key=heat_pump", {})
    assert first["tasks_created"] == 4 and again["tasks_created"] == 0
    assert len(api.get(f"/api/assets/{a['id']}")["components"]) == 1


def test_old_tasks_are_linked_to_their_template(api):
    """Tasks made before this fix only have the Italian text: the start-up step finds them."""
    api.patch("/api/me", {"lang": "it"})
    a = api.asset("Casa", "home")
    api.post(f"/api/assets/{a['id']}/apply-template?key=heat_pump", {})
    own = api.task(a["id"], "Pulire doccia smontando le porte")
    with SessionLocal() as db:  # make them look like before the fix
        for t in db.scalars(select(m.Task)):
            t.title_i18n = t.description_i18n = None
        for c in db.scalars(select(m.Component)):
            c.name_i18n = None
        db.commit()
    api.patch("/api/me", {"lang": "no"})
    assert _hp_task(api, a["id"])["title"] == "Pulisci i filtri dell'unità interna"

    assert link_template_texts() == 5  # 4 tasks + 1 component; the user's own task is left alone
    t = _hp_task(api, a["id"])
    assert t["title"] == "Rens filtre i innedel"
    assert t["component_name"] == "Varmepumpe"
    assert api.get(f"/api/tasks/{own['id']}")["title"] == "Pulire doccia smontando le porte"
