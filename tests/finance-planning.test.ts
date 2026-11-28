import { expect, it } from "vitest";
import {
  planningQuery,
  planningRange,
  projection,
} from "../src/lib/finance-planning";
it.each([
  ["2026-11-28", "DAY", "2026-11-28", "2026-11-28"],
  ["2026-11-29", "WEEK", "2026-11-23", "2026-11-29"],
  ["2026-12-01", "WEEK", "2026-11-30", "2026-12-06"],
  ["2028-02-29", "MONTH", "2028-02-01", "2028-02-29"],
  ["2026-12-31", "MONTH", "2026-12-01", "2026-12-31"],
] as const)("uses calendar boundaries: %s %s", (day, mode, from, through) => {
  expect(planningRange(day, mode)).toEqual({ from, through });
});
it("preserves cents and large Decimal amounts", () => {
  expect(projection("100000", "80000", "140000")).toBe("40000.00");
  expect(projection("99999999999999.99", "0.02", "0.01")).toBe(
    "100000000000000.00",
  );
  expect(projection("0.10", "0.20", "0.30")).toBe("0.00");
});
it("rejects impossible dates, reversed ranges and cursor injection", () => {
  const valid = {
    asOf: "2026-11-28",
    from: "2026-11-01",
    through: "2026-11-30",
  };
  expect(planningQuery.safeParse(valid).success).toBe(true);
  for (const change of [
    { from: "2026-12-01" },
    { asOf: "2026-12-01" },
    { through: "2026-02-30" },
    { after: "'); DELETE" },
    { direction: "PAYROLL" },
  ])
    expect(planningQuery.safeParse({ ...valid, ...change }).success).toBe(
      false,
    );
});
