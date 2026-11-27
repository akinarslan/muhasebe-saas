import { describe, expect, it } from "vitest";
import { employeeFinanceCommand } from "@/lib/employee-finance-contracts";
const id = "00000000-0000-4000-8000-000000000001";
const base = {
  legalEntityId: id,
  activityId: null,
  employeeId: id,
  action: "ADVANCE",
  idempotencyKey: id,
  intentKey: id,
  bookedOn: "2026-11-27",
  currency: "TRY",
  amount: "10000.25",
  reason: "Sentetik test",
  confirmed: true,
};
describe("personnel economic boundary", () => {
  it("retains exact decimal strings and stable intent", () => {
    const parsed = employeeFinanceCommand.parse(base);
    expect(parsed.amount).toBe("10000.25");
    expect(parsed.intentKey).toBe(id);
  });
  it.each(["USD", "EUR", ""])(
    "never silently converts currency %s",
    (currency) =>
      expect(
        employeeFinanceCommand.safeParse({ ...base, currency }).success,
      ).toBe(false),
  );
  it.each(["1e4", "1.001", "-1", "NaN", "1,25"])(
    "rejects ambiguous economic amount %s",
    (amount) =>
      expect(
        employeeFinanceCommand.safeParse({ ...base, amount }).success,
      ).toBe(false),
  );
  it("requires explicit approval and rejects supplied authority", () => {
    expect(
      employeeFinanceCommand.safeParse({ ...base, confirmed: false }).success,
    ).toBe(false);
    expect(
      employeeFinanceCommand.safeParse({ ...base, tenantId: id }).success,
    ).toBe(false);
    expect(
      employeeFinanceCommand.safeParse({ ...base, userId: id }).success,
    ).toBe(false);
  });
  it("does not accept stock/asset as disguised operating expense", () => {
    expect(
      employeeFinanceCommand.safeParse({ ...base, nature: "STOCK" }).success,
    ).toBe(false);
    expect(
      employeeFinanceCommand.safeParse({ ...base, nature: "ASSET" }).success,
    ).toBe(false);
  });
  it("validates actual calendar dates", () =>
    expect(
      employeeFinanceCommand.safeParse({ ...base, bookedOn: "2026-02-30" })
        .success,
    ).toBe(false));
});
