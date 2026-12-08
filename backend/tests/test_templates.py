"""Templates: every bundle for every type of thing must apply cleanly."""
from datetime import date

import pytest

from app.lists import BUILTIN_KINDS
from app.templates_data import TEMPLATES, TASK_DESCRIPTIONS, TASK_TITLES_IT

KINDS = [k[0] for k in BUILTIN_KINDS]


def test_every_kind_has_an_entry():
    assert set(KINDS) == set(TEMPLATES)


@pytest.mark.parametrize("kind", [k for k in KINDS if TEMPLATES[k]])
def test_all_templates_apply(api, kind):
    a = api.asset(f"My {kind}", kind)
    listed = api.get(f"/api/templates?kind={kind}")
    assert len(listed) == len(TEMPLATES[kind])
    total = 0
    for tpl in listed:
        res = api.post(f"/api/assets/{a['id']}/apply-template?key={tpl['key']}", {})
        assert res["tasks_created"] > 0
        total += res["tasks_created"]
    tasks = api.get(f"/api/assets/{a['id']}")["tasks"]
    assert len(tasks) == total
    assert all(t["next_due"] for t in tasks)


def test_template_tasks_are_well_formed():
    units = {"days", "weeks", "months", "years"}
    for kind, bundles in TEMPLATES.items():
        for b in bundles:
            assert b["name"]["en"] and b["name"]["no"] and b["name"]["it"]
            assert all(c["it"] for c in b["components"].values()), kind
            for task in b["tasks"]:
                en, no, value, unit, comp, *season = task
                assert en and no and value > 0 and unit in units, (kind, task)
                assert en in TASK_TITLES_IT, ("missing Italian title", en)
                assert comp is None or comp in b["components"], (kind, task)
                if season:
                    month, day = map(int, season[0].split("-"))
                    date(2026, month, day)  # a real date


def test_descriptions_are_complete():
    all_titles = {task[0] for bundles in TEMPLATES.values() for b in bundles for task in b["tasks"]}
    keys = [b["key"] for bundles in TEMPLATES.values() for b in bundles]
    assert len(keys) == len(set(keys)), "template keys must be unique"
    for title, d in TASK_DESCRIPTIONS.items():
        assert title in all_titles, ("description for an unknown task", title)
        assert d["en"] and d["no"] and d["it"], title


def test_description_saved_in_users_language(api):
    api.patch("/api/me", {"lang": "no"})
    a = api.asset("Huset", "home")
    api.post(f"/api/assets/{a['id']}/apply-template?key=radon&start=2026-06-01", {})
    task = api.get(f"/api/assets/{a['id']}")["tasks"][0]
    assert task["title"] == "Mål radon (langtidsmåling, vinter)"
    assert "oktober og april" in task["description"]
    assert task["next_due"] == "2026-10-15"


def test_crawl_space_also_for_cabins(api):
    a = api.asset("Hytta", "cabin")
    res = api.post(f"/api/assets/{a['id']}/apply-template?key=cabin_crawl_space", {})
    assert res["tasks_created"] == 4


def test_applying_twice_does_not_duplicate(api):
    a = api.asset("Bike", "bicycle")
    first = api.post(f"/api/assets/{a['id']}/apply-template?key=bike_basic", {})
    second = api.post(f"/api/assets/{a['id']}/apply-template?key=bike_basic", {})
    assert first["tasks_created"] == 5 and second["tasks_created"] == 0


def test_seasonal_task_gets_its_own_date(api):
    a = api.asset("Bike", "bicycle")
    api.post(f"/api/assets/{a['id']}/apply-template?key=bike_winter&start=2026-06-01", {})
    by_title = {t["title"]: t for t in api.get(f"/api/assets/{a['id']}")["tasks"]}
    assert by_title["Fit studded tyres"]["next_due"] == "2026-11-01"
    assert by_title["Take off studded tyres"]["next_due"] == "2027-04-15"
    assert by_title["Rinse off road salt"]["next_due"] == "2026-06-01"


def test_templates_in_norwegian(api, client):
    me = api.get("/api/me")
    api.patch("/api/me", {"lang": "no"})
    a = api.asset("Sparkesykkel", "scooter")
    api.post(f"/api/assets/{a['id']}/apply-template?key=scooter_basic", {})
    titles = {t["title"] for t in api.get(f"/api/assets/{a['id']}")["tasks"]}
    assert "Sjekk dekktrykk" in titles
    assert me["lang"] == "en"


def test_templates_in_italian(api):
    api.patch("/api/me", {"lang": "it"})
    names = {t["name"] for t in api.get("/api/templates?kind=car")}
    assert "Auto elettrica" in names
    a = api.asset("Panda", "car")
    api.post(f"/api/assets/{a['id']}/apply-template?key=car_ev", {})
    detail = api.get(f"/api/assets/{a['id']}")
    titles = {t["title"] for t in detail["tasks"]}
    assert "Monta le gomme invernali" in titles and "Tagliando annuale" in titles
    assert "Pneumatici" in {c["name"] for c in detail["components"]}


def test_unknown_template(api):
    a = api.asset()
    api.post(f"/api/assets/{a['id']}/apply-template?key=nope", {}, expect=404)
