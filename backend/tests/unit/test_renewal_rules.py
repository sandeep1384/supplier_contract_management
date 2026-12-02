from datetime import date, timedelta

from app.domain import renewal_rules as rr

RULES = rr.RenewalRules()
END = date(2026, 10, 31)


def kinds(milestones):
    return [m.kind for m in milestones]


def test_notice_deadline_is_end_minus_notice_period():
    assert rr.notice_deadline(END, 60) == date(2026, 9, 1)


def test_schedule_has_expiry_and_notice_series_sorted_by_date():
    schedule = rr.reminder_schedule(END, 60, None, RULES)
    assert kinds(schedule) == ["EXPIRY_90", "NOTICE_30", "NOTICE_14", "EXPIRY_60", "EXPIRY_30"]
    assert schedule[0].date == date(2026, 8, 2)
    assert {m.anchor for m in schedule if m.series == rr.NOTICE_SERIES} == {date(2026, 9, 1)}


def test_high_tier_adds_early_review():
    schedule = rr.reminder_schedule(END, 60, 150, RULES)
    assert schedule[0].kind == rr.EARLY_REVIEW
    assert schedule[0].date == date(2026, 6, 3)


def test_no_notice_series_without_notice_period():
    assert all(m.series == rr.EXPIRY_SERIES for m in rr.reminder_schedule(END, 0, None, RULES))


def test_escalation_is_earlier_of_final_alert_plus_7_or_notice_minus_14():
    assert rr.escalation_date(END, 60, RULES) == date(2026, 8, 18)  # notice - 14
    assert rr.escalation_date(END, 0, RULES) == END - timedelta(days=23)  # 30-day alert + 7


def test_plan_sends_nothing_before_first_milestone():
    schedule = rr.reminder_schedule(END, 60, None, RULES)
    assert rr.plan_reminders(schedule, date(2026, 7, 1), set()) == ([], [])


def test_catch_up_sends_only_latest_due_reminder_per_series():
    # Registered 20 days before expiry: one EXPIRY_30, the rest skipped; notice already passed.
    schedule = rr.reminder_schedule(END, 60, None, RULES)
    send, skip = rr.plan_reminders(schedule, END - timedelta(days=20), set())
    assert kinds(send) == ["EXPIRY_30"]
    assert sorted(kinds(skip)) == ["EXPIRY_60", "EXPIRY_90", "NOTICE_14", "NOTICE_30"]


def test_recorded_reminders_are_not_resent():
    schedule = rr.reminder_schedule(END, 60, None, RULES)
    today = date(2026, 8, 2)
    send, _ = rr.plan_reminders(schedule, today, set())
    recorded = {m.key for m in send}
    assert rr.plan_reminders(schedule, today, recorded) == ([], [])


def test_older_unrecorded_milestone_is_skipped_not_sent_after_a_later_one():
    schedule = rr.reminder_schedule(END, 0, None, RULES)
    recorded = {("EXPIRY_60", END - timedelta(days=60))}
    send, skip = rr.plan_reminders(schedule, END - timedelta(days=40), recorded)
    assert send == []
    assert kinds(skip) == ["EXPIRY_90"]


def test_reminder_never_sent_after_its_deadline():
    schedule = rr.reminder_schedule(END, 0, None, RULES)
    send, skip = rr.plan_reminders(schedule, END + timedelta(days=1), set())
    assert send == []
    assert len(skip) == 3


def test_next_deadline_switches_to_end_date_after_notice():
    assert rr.next_deadline(date(2026, 8, 1), END, 60) == date(2026, 9, 1)
    assert rr.next_deadline(date(2026, 9, 2), END, 60) == END


def test_severity():
    assert rr.severity(rr.RenewalStatus.decision_due, 88) == "medium"
    assert rr.severity(rr.RenewalStatus.decision_due, 10) == "high"
    assert rr.severity(rr.RenewalStatus.notice_missed, -3) == "critical"


def test_rules_round_trip_through_settings_dict():
    custom = rr.RenewalRules.from_dict({"expiry_offsets": [30, 120, 60], "notice_offsets": [7]})
    assert custom.expiry_offsets == (120, 60, 30)
    assert rr.RenewalRules.from_dict(custom.to_dict()) == custom
