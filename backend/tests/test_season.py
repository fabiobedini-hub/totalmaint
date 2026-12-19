"""Seasonal pause: months to skip and/or a period of the year when a task is not done."""
from datetime import date, timedelta

from app.recurrence import in_pause, skip_pause


def test_skip_months_moves_to_first_day_after():
    winter = [11, 12, 1, 2, 3]
    assert skip_pause(date(2026, 12, 15), winter, None, None) == date(2027, 4, 1)
    assert skip_pause(date(2026, 10, 31), winter, None, None) == date(2026, 10, 31)
    assert skip_pause(date(2027, 3, 31), winter, None, None) == date(2027, 4, 1)


def test_period_over_new_year():
    assert in_pause(date(2026, 12, 24), [], "10-15", "04-15")
    assert not in_pause(date(2026, 4, 16), [], "10-15", "04-15")
    assert skip_pause(date(2026, 11, 1), [], "10-15", "04-15") == date(2027, 4, 16)
    assert skip_pause(date(2027, 2, 1), [], "10-15", "04-15") == date(2027, 4, 16)
    assert skip_pause(date(2027, 4, 15), [], "10-15", "04-15") == date(2027, 4, 16)


def test_period_inside_one_year_and_both_kinds():
    # summer holiday period + skip January
    assert skip_pause(date(2026, 7, 10), [1], "07-01", "07-31") == date(2026, 8, 1)
    assert skip_pause(date(2026, 12, 31) + timedelta(days=1), [1], "07-01", "07-31") == date(2027, 2, 1)


def test_task_completion_and_creation_skip_the_pause(api):
    a = api.asset()
    # every month, not in winter: created with a date in winter -> moved to 1 April
    t = api.task(a["id"], "Clean gutters", interval_value=1, interval_unit="months",
                 next_due="2026-12-10", skip_months=[11, 12, 1, 2, 3])
    assert t["next_due"] == "2027-04-01"
    assert t["skip_months"] == [1, 2, 3, 11, 12]
    # done on 15 October: next month is November -> paused -> 1 April
    d = api.post(f"/api/tasks/{t['id']}/complete", {"done_on": "2026-10-15"})
    assert d["next_due"] == "2027-04-01"


def test_edit_adds_period_and_calendar_projection(api):
    a = api.asset()
    t = api.task(a["id"], "Wash the deck", interval_value=2, interval_unit="weeks", next_due="2027-03-01")
    t2 = api.put(f"/api/tasks/{t['id']}", {**{k: t[k] for k in ("title", "interval_value", "interval_unit", "next_due")},
                                           "pause_from": "10-01", "pause_to": "04-30"})
    assert t2["next_due"] == "2027-05-01"
    assert (t2["pause_from"], t2["pause_to"]) == ("10-01", "04-30")
    ev = api.get("/api/calendar?start=2027-05-01&end=2028-05-31")
    days = [e["date"] for e in ev if e["type"] == "task" and e["id"] == t["id"]]
    assert days and not any("2027-10-01" <= d <= "2028-04-30" for d in days)
    assert "2028-05-01" in days


def test_overdue_in_pause_is_paused_not_overdue(api):
    a = api.asset()
    today = date.today()
    t = api.task(a["id"], "Old job", interval_value=1, interval_unit="years",
                 next_due=(today - timedelta(days=20)).isoformat())
    assert t["status"] == "overdue"
    # the pause covers today (whole month) but not the old due date when that was last month
    body = {k: t[k] for k in ("title", "interval_value", "interval_unit", "next_due")}
    body["skip_months"] = [today.month]
    t2 = api.put(f"/api/tasks/{t['id']}", body)
    due = date.fromisoformat(t2["next_due"])
    if due.month != today.month:  # due date was before this month: stays, shown as paused
        assert t2["status"] == "paused"
        dash = api.get("/api/dashboard")
        assert all(x["id"] != t["id"] for x in dash["overdue"])


def test_bad_pauses_are_refused(api):
    a = api.asset()
    base = {"title": "X", "interval_value": 1, "interval_unit": "years"}
    api.post(f"/api/assets/{a['id']}/tasks", {**base, "skip_months": list(range(1, 13))}, expect=422)
    api.post(f"/api/assets/{a['id']}/tasks", {**base, "pause_from": "10-01"}, expect=422)
    api.post(f"/api/assets/{a['id']}/tasks", {**base, "pause_from": "02-30", "pause_to": "04-01"}, expect=422)
    api.post(f"/api/assets/{a['id']}/tasks", {**base, "pause_from": "02-29", "pause_to": "03-01"})


def test_interval_preview_respects_pause(api):
    r = api.get("/api/interval-preview?start=2026-10-01&value=1&unit=months&skip_months=11,12,1,2,3")
    assert r == ["2026-10-01", "2027-04-01", "2027-05-01"]
