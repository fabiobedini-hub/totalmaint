"""Phone notifications (web push): subscribe, the user setting, the daily "due today" run."""
import base64
from datetime import date

import pytest

from app import push
from app.db import SessionLocal

SUB = {"endpoint": "https://fcm.googleapis.com/fcm/send/abc123",
       "keys": {"p256dh": "BOr" + "x" * 60, "auth": "authsecret12"}}


class FakeResp:
    def __init__(self, code):
        self.status_code = code


@pytest.fixture
def sent(monkeypatch):
    calls = []

    def fake_webpush(subscription_info, data, **kw):
        calls.append((subscription_info["endpoint"], data))
        if "gone" in subscription_info["endpoint"]:
            raise push.WebPushException("gone", response=FakeResp(410))

    monkeypatch.setattr(push, "webpush", fake_webpush)
    return calls


def test_public_key_is_a_p256_point(api):
    r = api.get("/api/push/key")
    raw = base64.urlsafe_b64decode(r["key"] + "==")
    assert r["enabled"] and len(raw) == 65 and raw[0] == 4
    assert api.get("/api/push/key")["key"] == r["key"]  # same key every time


def test_subscribe_test_and_unsubscribe(api, sent):
    assert api.post("/api/push/subscribe", SUB)["devices"] == 1
    assert api.post("/api/push/subscribe", SUB)["devices"] == 1  # same phone again: no duplicate
    r = api.post("/api/push/test")
    assert r["sent"] == 1 and sent[0][0] == SUB["endpoint"]
    assert api.post("/api/push/unsubscribe", {"endpoint": SUB["endpoint"]})["devices"] == 0


def test_due_today_notification_once_a_day(api, sent):
    a = api.asset()
    api.task(a["id"], "Change filter", next_due=date.today().isoformat())
    api.task(a["id"], "Later", next_due="2099-01-01")
    api.post("/api/push/subscribe", SUB)
    with SessionLocal() as db:
        r = push.run_once(db)
    assert len(r) == 1 and r[0]["tasks"] == ["Change filter"] and r[0]["sent"] == 1
    assert "Change filter" in sent[0][1]
    with SessionLocal() as db:  # second run the same day: nothing new
        assert push.run_once(db) == []


def test_user_can_switch_notifications_off(api, sent):
    a = api.asset()
    api.task(a["id"], "Change filter", next_due=date.today().isoformat())
    api.post("/api/push/subscribe", SUB)
    me = api.patch("/api/me", {"push_notifications": False})
    assert me["push_notifications"] is False
    with SessionLocal() as db:
        assert push.run_once(db) == []
    # the group admin can switch it for a member too
    uid = api.get("/api/me")["id"]
    assert api.patch(f"/api/users/{uid}", {"push_notifications": True})["push_notifications"] is True
    with SessionLocal() as db:
        assert len(push.run_once(db)) == 1


def test_device_that_is_gone_is_removed(api, sent):
    api.post("/api/push/subscribe", {**SUB, "endpoint": "https://push.example/gone"})
    r = api.post("/api/push/test")
    assert r["sent"] == 0 and api.get("/api/push/devices")["devices"] == 0


def test_paused_task_gets_no_notification(api, sent):
    a = api.asset()
    today = date.today()
    t = api.task(a["id"], "Summer job", next_due=today.isoformat())
    api.post("/api/push/subscribe", SUB)
    with SessionLocal() as db:  # pause added straight in the database (the API would move the date)
        from app import models as m
        db.get(m.Task, t["id"]).skip_months = str(today.month)
        db.commit()
        assert push.run_once(db) == []
