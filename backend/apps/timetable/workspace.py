import re

from apps.timetable.models import PlannerBook
from education_erp.api import check, has, is_admin, permit

CLOCK = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")
DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def canonical(value):
    return " ".join(str(value or "").lower().split())


def scope(row):
    return set(row.get("cohorts") or [row.get("cohort")])


def overlaps(left, right):
    return left["start"] < right["end"] and right["start"] < left["end"]


def valid_bounds(item):
    return bool(CLOCK.fullmatch(item.get("start", "")) and CLOCK.fullmatch(item.get("end", "")) and item["start"] < item["end"])


def validate_plan(boards, lessons, before):
    by_id = {b["id"]: b for b in boards}
    check(len(by_id) == len(boards), "Timetable names must have unique IDs.")
    check(len({row["id"] for row in lessons}) == len(lessons), "Lesson IDs must be unique.")
    old = {row["id"]: row for row in before}
    for board in boards:
        days, groups, periods = board.get("days"), board.get("divisions"), board.get("periods")
        check(days and all(day in DAYS for day in days) and groups and len(set(groups)) == len(groups)
              and periods and all(valid_bounds(period) for period in periods), "Invalid timetable settings.")
    for lesson in lessons:
        board = by_id.get(lesson.get("boardId"))
        check(board and valid_bounds(lesson) and lesson["day"] in board["days"]
              and lesson["department"] == board["department"] and lesson["term"] == board["term"]
              and scope(lesson) <= set(board["divisions"]) and all(canonical(lesson.get(k)) for k in ("course", "room", "instructor")),
              "Each lesson requires a valid timetable, faculty member, room, division, day and time.")
        periods = board["periods"]
        check(periods[0]["start"] <= lesson["start"] < lesson["end"] <= periods[-1]["end"]
              and not any(p.get("label") and overlaps(p, lesson) for p in periods), "A lesson falls outside teaching time or across a break.")
        if old.get(lesson["id"]) == lesson:
            continue
        for other in lessons:
            if other["id"] == lesson["id"] or other["term"] != lesson["term"] or other["day"] != lesson["day"] or not overlaps(lesson, other):
                continue
            reasons = [label for key,label in (("instructor","Faculty"),("room","Room"))
                       if canonical(lesson[key]) == canonical(other[key])]
            if lesson["department"] == other["department"] and scope(lesson) & scope(other):
                reasons.append("Division")
            check(not reasons, " / ".join(reasons) + " conflict with another scheduled session.", 409)


def save_plan(profile, changes):
    permit(is_admin(profile) or has(profile, "hod"))
    book, _ = PlannerBook.objects.select_for_update().get_or_create(name="campus")
    boards = changes.get("timetables", book.boards)
    lessons = changes.get("schedule", book.lessons)
    if not is_admin(profile):
        own = lambda row: row.get("department") == profile.workspace_department
        permit(not any(not own(row) for row in changes.get("timetables", [])))
        if "schedule" in changes:
            outside = {row["id"]: row for row in book.lessons if not own(row)}
            permit(all(own(row) or outside.get(row["id"]) == row for row in lessons))
        boards = [row for row in book.boards if not own(row)] + [row for row in boards if own(row)]
        lessons = [row for row in book.lessons if not own(row)] + [row for row in lessons if own(row)]
    validate_plan(boards, lessons, book.lessons)
    book.boards, book.lessons = boards, lessons
    book.revision += 1
    book.save()
