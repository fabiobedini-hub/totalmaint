"""Default lists (types of thing, templates) edited in TotalMant Admin."""
from test_admin_console import admin  # noqa: F401  (fixture)

from app import lists
from app.db import SessionLocal


def _home_tpl(admin, key):
    return next(t for t in admin.get("/api/lists").json()["templates"] if t["key"] == key)


def test_seeded_from_code(api, admin):
    d = admin.get("/api/lists").json()
    assert [k["key"] for k in d["kinds"]][:3] == ["home", "car", "boat"]
    assert all(k["builtin"] and not k["customized"] for k in d["kinds"])
    assert {t["key"] for t in d["templates"]} >= {"house_basic", "radon", "car_ev"}
    assert [k["key"] for k in api.get("/api/kinds")] == [k["key"] for k in d["kinds"]]


def test_new_kind_with_template_used_in_app(api, admin):
    r = admin.post("/api/kinds", json={"key": "caravan", "name": {"en": "Caravan", "no": "Campingvogn", "it": "Roulotte"}, "icon": "cabin"})
    assert r.status_code == 200, r.text
    assert admin.post("/api/kinds", json={"key": "caravan", "name": {"en": "x"}}).status_code == 400
    assert admin.post("/api/kinds", json={"key": "Bad Key", "name": {"en": "x"}}).status_code == 400
    body = {"kind": "caravan", "data": {
        "name": {"en": "Caravan – season", "no": "Campingvogn – sesong", "it": ""},
        "components": [{"key": "", "name": {"en": "Gas system", "no": "Gassanlegg"}}],
        "tasks": [
            {"title": {"en": "Gas leak test", "no": "Lekkasjetest gass"}, "every": 1, "unit": "years", "component": "gas_system"},
            {"title": {"en": "Winterise water"}, "description": {"en": "Empty tanks and pipes."}, "every": 1, "unit": "years", "season": "10-01"},
        ]}}
    r = admin.post("/api/templates", json=body)
    assert r.status_code == 200, r.text
    api.patch("/api/me", {"lang": "it"})
    kinds = {k["key"]: k for k in api.get("/api/kinds")}
    assert kinds["caravan"]["name"] == "Roulotte" and kinds["caravan"]["icon"] == "cabin"
    a = api.asset("Hobby", "caravan")
    listed = api.get("/api/templates?kind=caravan")
    assert listed[0]["name"] == "Caravan – season"  # no Italian name: English
    api.post(f"/api/assets/{a['id']}/apply-template?key={listed[0]['key']}&start=2026-06-01", {})
    detail = api.get(f"/api/assets/{a['id']}")
    by = {t["title"]: t for t in detail["tasks"]}
    assert by["Winterise water"]["next_due"] == "2026-10-01" and by["Winterise water"]["description"] == "Empty tanks and pipes."
    assert detail["components"][0]["name"] == "Gas system"
    # a type in use can be hidden, not deleted; a hidden type stays valid for its things
    assert admin.delete("/api/kinds/caravan").status_code == 400
    assert admin.put("/api/kinds/caravan", json={"name": {"en": "Caravan"}, "icon": "cabin", "active": False}).status_code == 200
    assert {k["key"]: k["active"] for k in api.get("/api/kinds")}["caravan"] is False
    api.post("/api/assets", {"name": "New", "kind": "caravan"}, expect=400)
    api.put(f"/api/assets/{a['id']}", {"name": "Hobby 2", "kind": "caravan"})


def test_invalid_template_rejected(api, admin):
    base = {"kind": "home", "data": {"name": {"en": "X"}, "components": [], "tasks": [
        {"title": {"en": "T"}, "every": 1, "unit": "years"}]}}
    assert admin.post("/api/templates", json=base).status_code == 200
    for bad in ({"every": 0}, {"unit": "decades"}, {"component": "nope"}, {"season": "13-01"}, {"title": {"no": "bare norsk"}}):
        b = {**base, "data": {**base["data"], "tasks": [{**base["data"]["tasks"][0], **bad}]}}
        assert admin.post("/api/templates", json=b).status_code == 400, bad
    assert admin.post("/api/templates", json={**base, "data": {**base["data"], "tasks": []}}).status_code == 400
    assert admin.post("/api/templates", json={**base, "kind": "spaceship"}).status_code == 400


def test_edit_builtin_reset_and_hide(api, admin):
    t = _home_tpl(admin, "radon")
    full = admin.get(f"/api/templates/{t['id']}").json()
    # saving without changes doesn't mark it as changed
    assert admin.put(f"/api/templates/{t['id']}", json={"kind": "home", "data": full["data"]}).status_code == 200
    assert not _home_tpl(admin, "radon")["customized"]
    data = full["data"]
    data["tasks"][0]["every"] = 3
    assert admin.put(f"/api/templates/{t['id']}", json={"kind": "home", "data": data}).status_code == 200
    assert _home_tpl(admin, "radon")["customized"]
    # the next start keeps the admin's version
    with SessionLocal() as db:
        lists.seed(db)
    assert admin.get(f"/api/templates/{t['id']}").json()["data"]["tasks"][0]["every"] == 3
    a = api.asset()
    api.post(f"/api/assets/{a['id']}/apply-template?key=radon", {})
    assert api.get(f"/api/assets/{a['id']}")["tasks"][0]["interval_value"] == 3
    # built-ins: hide yes, delete no; reset brings the original back
    assert admin.delete(f"/api/templates/{t['id']}").status_code == 400
    admin.put(f"/api/templates/{t['id']}", json={"kind": "home", "data": data, "active": False})
    assert "radon" not in {x["key"] for x in api.get("/api/templates?kind=home")}
    api.post(f"/api/assets/{a['id']}/apply-template?key=radon", {}, expect=404)
    assert admin.post(f"/api/templates/{t['id']}/reset").status_code == 200
    back = _home_tpl(admin, "radon")
    assert back["active"] and not back["customized"]
    assert admin.get(f"/api/templates/{t['id']}").json()["data"]["tasks"][0]["every"] == 5


def test_copy_move_delete(api, admin):
    t = _home_tpl(admin, "house_basic")
    c = admin.post(f"/api/templates/{t['id']}/copy").json()
    copy = admin.get(f"/api/templates/{c['id']}").json()
    assert not copy["builtin"] and not copy["active"] and copy["name"]["en"] == "House – basics (2)"
    first = [x["key"] for x in api.get("/api/templates?kind=home")][0]
    assert first == "house_basic"
    admin.post(f"/api/templates/{t['id']}/move", json={"up": False})
    assert [x["key"] for x in api.get("/api/templates?kind=home")][1] == "house_basic"
    assert admin.delete(f"/api/templates/{c['id']}").status_code == 200
    admin.post("/api/kinds/car/move", json={"up": True})
    assert [k["key"] for k in api.get("/api/kinds")][:2] == ["car", "home"]


def test_kind_rename_and_reset(api, admin):
    admin.put("/api/kinds/boat", json={"name": {"en": "Sailboat", "no": "Seilbåt", "it": "Barca a vela"}, "icon": "boat"})
    api.patch("/api/me", {"lang": "no"})
    assert {k["key"]: k["name"] for k in api.get("/api/kinds")}["boat"] == "Seilbåt"
    admin.post("/api/kinds/boat/reset")
    assert {k["key"]: k["name"] for k in api.get("/api/kinds")}["boat"] == "Båt"


def test_template_with_seasonal_pause(api, admin):
    """Pause set in the console's template editor is copied to the tasks the template creates."""
    body = {"kind": "home", "data": {
        "name": {"en": "Garden – summer"}, "components": [],
        "tasks": [
            {"title": {"en": "Mow the lawn"}, "every": 2, "unit": "weeks", "skip_months": [11, 12, 1, 2, 3]},
            {"title": {"en": "Clean the deck"}, "every": 1, "unit": "months", "pause_from": "10-15", "pause_to": "04-15"},
        ]}}
    r = admin.post("/api/templates", json=body)
    assert r.status_code == 200, r.text
    saved = admin.get(f"/api/templates/{r.json()['id']}").json()["data"]["tasks"]
    assert saved[0]["skip_months"] == [1, 2, 3, 11, 12] and saved[1]["pause_from"] == "10-15"
    key = next(t["key"] for t in api.get("/api/templates?kind=home") if t["name"] == "Garden – summer")
    a = api.asset("House")
    api.post(f"/api/assets/{a['id']}/apply-template?key={key}&start=2026-12-19", {})
    by = {t["title"]: t for t in api.get(f"/api/assets/{a['id']}")["tasks"]}
    assert by["Mow the lawn"]["next_due"] == "2027-04-01" and by["Mow the lawn"]["skip_months"] == [1, 2, 3, 11, 12]
    assert by["Clean the deck"]["next_due"] == "2027-04-16" and by["Clean the deck"]["pause_to"] == "04-15"


def test_template_pause_errors(admin):
    def post(task):
        return admin.post("/api/templates", json={"kind": "home", "data": {"name": {"en": "X"}, "components": [],
                                                   "tasks": [{"title": {"en": "T"}, "every": 1, "unit": "years", **task}]}})
    assert "every month" in post({"skip_months": list(range(1, 13))}).json()["detail"]
    assert "start and an end" in post({"pause_from": "10-15"}).json()["detail"]
    assert "real day" in post({"pause_from": "02-30", "pause_to": "03-01"}).json()["detail"]
    assert "pause months" in post({"skip_months": [13]}).json()["detail"]
