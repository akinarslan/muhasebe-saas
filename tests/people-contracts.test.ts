import { describe, it, expect } from "vitest";
import {
  employeeInput,
  salaryInput,
  categoryInput,
  invoiceInput,
} from "@/lib/people-contracts";
import { permissionModules, roleTemplates } from "@/lib/auth/catalog";
const scope = {
  legalEntityId: "00000000-0000-4000-8000-000000000001",
  activityId: null,
};
const key = "00000000-0000-4000-8000-000000000002";
describe("DB02 strict server contracts", () => {
  it("does not accept a client employee number, salary or tenant", () => {
    for (const field of ["number", "salary", "tenantId"]) {
      expect(
        employeeInput.safeParse({
          ...scope,
          requestKey: key,
          name: "Synthetic",
          startedOn: "2026-11-01",
          [field]: field === "number" ? 100 : key,
        }).success,
      ).toBe(false);
    }
  });
  it("validates employee dates", () => {
    expect(
      employeeInput.safeParse({
        ...scope,
        requestKey: key,
        name: "Synthetic",
        startedOn: "2026-11-02",
        endedOn: "2026-11-01",
      }).success,
    ).toBe(false);
  });
  it("requires exact decimal salary strings and ordered periods", () => {
    const p = {
      ...scope,
      requestKey: key,
      amount: "40000.00",
      validFrom: "2026-11-01",
      paymentDay: 5,
      reason: "Synthetic",
    };
    expect(salaryInput.safeParse(p).success).toBe(true);
    for (const amount of [40000, "NaN", "-1", "1.001", "0"]) {
      expect(salaryInput.safeParse({ ...p, amount }).success).toBe(false);
    }
    expect(salaryInput.safeParse({ ...p, validTo: "2026-10-31" }).success).toBe(
      false,
    );
  });
  it("does not accept a mutable paid flag on invoices", () => {
    expect(invoiceInput.safeParse({ ...scope, paid: true }).success).toBe(
      false,
    );
  });
  it("does not permit client system seed identity", () => {
    expect(
      categoryInput.safeParse({
        ...scope,
        name: "Synthetic",
        requestKey: key,
        systemKey: "root:3",
      }).success,
    ).toBe(false);
  });
  it("keeps sensitive permissions separate and general templates unprivileged", () => {
    expect(permissionModules.employees["salary.view"]).toBeTruthy();
    expect(permissionModules.employees["sensitive.view"]).toBeTruthy();
    for (const role of roleTemplates.filter((r) => r.id !== "MASTER")) {
      expect(role.permissions).not.toContain("employees.salary.view");
      expect(role.permissions).not.toContain("employees.sensitive.view");
    }
  });
});
