import { describe, expect, it } from "vitest";
import { contract } from "@/test/fixtures";
import { EMPTY_FORM, formFromContract, serverFieldErrors, toCreateBody, toUpdateBody, validateContractForm } from "./contractForm";

const valid = {
  ...EMPTY_FORM,
  contract_ref: "NS-IT-0100",
  title: "Managed WAN",
  erp_supplier_id: "SUP-10002",
  supplier_name: "Brightwave Networks",
  division: "IT",
  owner_id: "9",
  start_date: "2025-01-01",
  end_date: "2027-12-31",
  notice_days: "60",
  value: "48000",
};

describe("validateContractForm (REG-01)", () => {
  it("requires every field needed to track a renewal", () => {
    const errors = validateContractForm(EMPTY_FORM, "create");
    expect(Object.keys(errors).sort()).toEqual(
      ["contract_ref", "division", "end_date", "erp_supplier_id", "owner_id", "start_date", "title", "value"].sort(),
    );
  });

  it("accepts a complete standard contract", () => {
    expect(validateContractForm(valid, "create")).toEqual({});
  });

  it("enforces the date order, notice range and high-tier review window", () => {
    const errors = validateContractForm(
      { ...valid, end_date: "2024-12-31", notice_days: "400", tier: "high", review_lead_days: "90" },
      "create",
    );
    expect(errors.end_date).toMatch(/after the start date/);
    expect(errors.notice_days).toMatch(/0-365/);
    expect(errors.review_lead_days).toMatch(/120-180/);
  });
});

describe("request bodies", () => {
  it("builds a typed create body", () => {
    expect(toCreateBody(valid)).toMatchObject({ owner_id: 9, notice_days: 60, value: "48000.00", review_lead_days: null });
  });

  it("sends only changed fields on update (REG-05)", () => {
    const original = formFromContract(contract);
    const edited = { ...original, end_date: "2026-11-30", value: "480000" };
    expect(toUpdateBody(edited, original)).toEqual({ end_date: "2026-11-30" });
  });

  it("splits server field errors into known fields and the rest", () => {
    expect(serverFieldErrors({ owner_id: "Unknown user", body: "Bad JSON" })).toEqual({
      known: { owner_id: "Unknown user" },
      other: ["Bad JSON"],
    });
  });
});
