import { describe, expect, it } from "vitest";
import { alertKindLabel, auditActionLabel } from "./domain";
import { addDays, daysBetween, formatDate, formatLongDate, formatMoney, relativeDays } from "./format";
import { toCsv } from "./csv";

describe("dates", () => {
  it("formats ISO dates without time-zone drift", () => {
    expect(formatDate("2026-09-01")).toBe("1 Sep 2026");
    expect(formatLongDate("2026-10-31")).toBe("Sat, 31 Oct 2026");
    expect(formatDate(null)).toBe("—");
  });

  it("does date arithmetic on calendar days", () => {
    expect(addDays("2026-10-31", -60)).toBe("2026-09-01"); // the NS-IT-0001 notice deadline
    expect(daysBetween("2026-05-01", "2026-06-03")).toBe(33);
    expect(relativeDays(0)).toBe("today");
    expect(relativeDays(12)).toBe("in 12 days");
    expect(relativeDays(-3)).toBe("3 days ago");
  });
});

describe("money", () => {
  it("formats decimal strings", () => {
    expect(formatMoney("480000.00")).toBe("£480,000");
    expect(formatMoney("")).toBe("—");
  });
});

describe("labels", () => {
  it("parses configurable alert offsets", () => {
    expect(alertKindLabel("EXPIRY_120")).toBe("120 days to expiry");
    expect(alertKindLabel("NOTICE_14")).toBe("14 days to notice deadline");
    expect(alertKindLabel("ESCALATION")).toBe("Escalation to manager");
  });

  it("falls back to a readable audit action", () => {
    expect(auditActionLabel("decision.recorded")).toBe("Decision recorded");
    expect(auditActionLabel("foo.bar_baz")).toBe("foo bar baz");
  });
});

describe("csv", () => {
  it("quotes special characters and neutralises formulas", () => {
    const csv = toCsv([{ a: 'He said "hi", ok', b: "=SUM(A1)" }], [
      { header: "A", value: (r) => r.a },
      { header: "B", value: (r) => r.b },
    ]);
    expect(csv).toBe('A,B\r\n"He said ""hi"", ok",\'=SUM(A1)');
  });
});
