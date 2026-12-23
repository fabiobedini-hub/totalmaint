"""Bug reports and ideas from the app, and their page in TotalMant Admin."""
from test_admin_console import admin, register  # noqa: F401 – the admin fixture

from app import feedback
from app.config import UPLOAD_DIR

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 50


def send(api, expect=200, files=(), **kw):
    r = api.c.post("/api/feedback", headers=api.h, data={"kind": "bug", "text": "It broke", **kw},
                   files=[("files", f) for f in files] or None)
    assert r.status_code == expect, r.text
    return r.json()


def test_report_reaches_the_console(api, admin):  # noqa: F811
    fid = send(api, files=[("a.png", PNG, "image/png")], page="#/task/3", device="Pixel", last_error="GET /x → 500")["id"]
    assert admin.get("/api/dashboard").json()["totals"]["new_feedback"] == 1
    r = admin.get("/api/feedback").json()["reports"][0]
    assert (r["id"], r["text"], r["page"], r["last_error"], r["status"]) == (fid, "It broke", "#/task/3", "GET /x → 500", "new")
    assert r["user"]["email"] == "admin@test.no" and r["app_version"]
    shot = admin.get(f"/api/feedback/shots/{r['shots'][0]}")
    assert shot.content == PNG and shot.headers["content-type"] == "image/png"
    assert admin.put(f"/api/feedback/{fid}", json={"status": "solved", "note": "0.8.1"}).status_code == 200
    r = admin.get("/api/feedback").json()["reports"][0]
    assert r["status"] == "solved" and r["note"] == "0.8.1"
    assert admin.put(f"/api/feedback/{fid}", json={"status": "bogus"}).status_code == 400
    assert admin.delete(f"/api/feedback/{fid}/shots").json()["deleted"] == 1
    assert admin.get("/api/feedback").json()["reports"][0]["shots"] == []
    admin.delete(f"/api/feedback/{fid}")
    assert admin.get("/api/feedback").json()["reports"] == []


def test_bad_reports_are_refused(api, client):
    send(api, 400, text="   ")
    send(api, 400, kind="other")
    # the content decides, not the name: a web page called .png could run in the console
    send(api, 400, files=[("a.png", b"<html><script>1</script>", "image/png")])
    send(api, 400, files=[("a.png", PNG, "image/png")] * 4)
    assert client.post("/api/feedback", data={"kind": "bug", "text": "x"}).status_code == 401


def test_daily_limit(api, monkeypatch):
    monkeypatch.setattr(feedback, "MAX_PER_DAY", 2)
    send(api), send(api)
    send(api, 429)


def test_screenshots_and_family_files_stay_apart(api, admin):  # noqa: F811
    send(api, files=[("a.png", PNG, "image/png")])
    shot = admin.get("/api/feedback").json()["reports"][0]["shots"][0]
    assert api.c.get(f"/api/attachments/{shot}/file", headers=api.h).status_code == 400
    a = api.asset()
    own = api.c.post("/api/attachments", headers=api.h, data={"entity_type": "asset", "entity_id": a["id"]},
                     files={"file": ("p.png", PNG, "image/png")}).json()
    assert admin.get(f"/api/feedback/shots/{own['id']}").status_code == 404


def test_console_login_needed(api, client):
    from fastapi.testclient import TestClient
    from app.admin_main import app as admin_app
    with TestClient(admin_app, client=("192.168.1.20", 1)) as c:
        assert c.get("/api/feedback").status_code == 401
        assert c.get("/api/feedback/shots/1").status_code == 401


def test_email_to_the_administrator(api, client, admin, monkeypatch):  # noqa: F811
    mails = []
    monkeypatch.setattr(feedback, "SMTP_HOST", "smtp.test")
    monkeypatch.setattr(feedback, "send_mail", mails.append)
    ola = register(client, "ola@test.no", "Nordmann")
    send(ola, text="First line\nsecond line")
    assert mails[0]["To"] == "admin@test.no" and mails[0]["Reply-To"] == "ola@test.no"
    assert "First line second line" in mails[0]["Subject"]
    assert admin.post("/api/feedback/email", json={"email": "a@b.no, c@d.no"}).status_code == 400
    admin.post("/api/feedback/email", json={"email": "bugs@test.no"})
    send(ola)
    assert mails[1]["To"] == "bugs@test.no"
    admin.post("/api/feedback/email", json={"email": ""})
    send(ola)
    assert len(mails) == 2

    def broken(_):
        raise OSError("no route")
    monkeypatch.setattr(feedback, "send_mail", broken)
    admin.post("/api/feedback/email", json={"email": "bugs@test.no"})
    send(ola)  # saved even when the mail fails
    assert len(admin.get("/api/feedback").json()["reports"]) == 4


def test_deleted_account_takes_its_reports_along(api, client, admin):  # noqa: F811
    before = set(UPLOAD_DIR.iterdir())
    ola = register(client, "ola@test.no", "Nordmann")
    send(ola, files=[("a.png", PNG, "image/png")])
    assert admin.delete(f"/api/users/{ola.get('/api/me')['id']}").status_code == 200
    assert admin.get("/api/feedback").json()["reports"] == []
    assert set(UPLOAD_DIR.iterdir()) == before
    kari = register(client, "kari@test.no", "Hansen")
    send(kari)
    admin.delete(f"/api/families/{kari.get('/api/me')['group']['id']}")
    assert admin.get("/api/feedback").json()["reports"] == []
