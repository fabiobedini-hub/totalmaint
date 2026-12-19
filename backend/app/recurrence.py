from datetime import date
from typing import Optional

from dateutil.relativedelta import relativedelta

UNITS = ("none", "days", "weeks", "months", "years")


def add_interval(start: date, value: int, unit: str) -> Optional[date]:
    """Return start + interval, or None for one-off tasks."""
    if unit == "none" or not value:
        return None
    return start + relativedelta(**{unit: value})


def next_due_after_completion(done_on: date, value: int, unit: str) -> Optional[date]:
    """Next due date is counted from the day the job was actually done.

    (Counting from the old due date would let an overdue task pile up;
    counting from the completion date matches how maintenance really works.)
    """
    return add_interval(done_on, value, unit)


# ---------------------------------------------------------------- counters (km / engine hours)
_RANK = {"ok": 0, "due_soon": 1, "overdue": 2}


def worst_status(*states: Optional[str]) -> Optional[str]:
    """Combine a date status and a counter status: whichever comes first wins."""
    found = [x for x in states if x in _RANK]
    return max(found, key=_RANK.get) if found else None


def counter_status(current: Optional[float], next_at: Optional[float], interval: Optional[float],
                   remind_before: Optional[float] = None) -> Optional[str]:
    """overdue / due_soon / ok for a counter-based task, None when it can't be judged.

    Without an explicit margin the task is "due soon" in the last 10 % of the interval
    (10 h before a 100 h service, 1 500 km before a 15 000 km service).
    """
    if current is None or next_at is None:
        return None
    margin = remind_before if remind_before is not None else (interval or 0) * 0.1
    if current >= next_at:
        return "overdue"
    if current >= next_at - margin:
        return "due_soon"
    return "ok"


def next_counter_after_completion(reading: Optional[float], interval: Optional[float],
                                  previous_next: Optional[float]) -> Optional[float]:
    """Next counter value at which the task is due, counted from the reading when it was done."""
    if not interval:
        return None
    if reading is not None:
        return reading + interval
    if previous_next is not None:  # nobody wrote the reading: move the target one interval on
        return previous_next + interval
    return None


# ---------------------------------------------------------------- seasonal pause
# A task can have a pause: months when it is never done ("skip November–March") and/or
# a period of the year ("15.10 – 15.04", may run over New Year). Both repeat every year.
# A due date that lands inside the pause moves to the first day after it.

def parse_months(text: Optional[str]) -> list[int]:
    """'11,12,1' -> [1, 11, 12]; rubbish is ignored."""
    out = set()
    for part in (text or "").split(","):
        part = part.strip()
        if part.isdigit() and 1 <= int(part) <= 12:
            out.add(int(part))
    return sorted(out)


def months_text(months) -> Optional[str]:
    """[11, 12, 1] -> '1,11,12' (None when empty), for the database."""
    clean = sorted({int(x) for x in months or [] if 1 <= int(x) <= 12})
    return ",".join(map(str, clean)) or None


def _md(text: Optional[str]) -> Optional[tuple[int, int]]:
    if not text:
        return None
    month, day = map(int, text.split("-"))
    return month, day


def valid_md(text: str) -> bool:
    """'MM-DD' that exists in a leap year (29 February is allowed)."""
    try:
        month, day = map(int, text.split("-"))
        date(2024, month, day)
        return True
    except (ValueError, AttributeError):
        return False


def _in_range(d: date, start: tuple[int, int], end: tuple[int, int]) -> bool:
    md = (d.month, d.day)
    if start <= end:
        return start <= md <= end
    return md >= start or md <= end  # over New Year: 15.10 – 15.04


def _day(year: int, month: int, day: int) -> date:
    try:
        return date(year, month, day)
    except ValueError:  # 29 February in a normal year
        return date(year, month, day - 1)


def in_pause(d: date, skip_months: list[int], pause_from: Optional[str], pause_to: Optional[str]) -> bool:
    if d.month in skip_months:
        return True
    start, end = _md(pause_from), _md(pause_to)
    return bool(start and end and _in_range(d, start, end))


def skip_pause(d: Optional[date], skip_months: list[int], pause_from: Optional[str],
               pause_to: Optional[str]) -> Optional[date]:
    """The first day on or after d that is outside the pause."""
    if d is None:
        return None
    start, end = _md(pause_from), _md(pause_to)
    for _ in range(40):  # a few jumps at most; the guard only protects against a pause covering the whole year
        if d.month in skip_months:
            d = (d.replace(day=1) + relativedelta(months=1))
            continue
        if start and end and _in_range(d, start, end):
            stop = _day(d.year, *end)
            if stop < d:  # the period runs over New Year and ends next year
                stop = _day(d.year + 1, *end)
            d = stop + relativedelta(days=1)
            continue
        return d
    return d


def task_pause(task) -> tuple[list[int], Optional[str], Optional[str]]:
    """The pause of a Task row, ready for in_pause / skip_pause."""
    return parse_months(getattr(task, "skip_months", None)), getattr(task, "pause_from", None), getattr(task, "pause_to", None)


def has_pause(task) -> bool:
    months, start, end = task_pause(task)
    return bool(months or (start and end))
