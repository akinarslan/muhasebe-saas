import { z } from "zod";
import { peopleScope } from "./people-contracts";

export const employeeFinanceActions = [
  "ACCRUE",
  "BONUS",
  "OVERTIME",
  "EXTRA",
  "ADJUST_DOWN",
  "PAY",
  "ADVANCE",
  "OFFSET",
  "ADVANCE_RETURN",
  "WORK",
  "SPEND",
  "WORK_RETURN",
  "REIMBURSE",
  "REIMBURSE_PAY",
  "REVERSE",
] as const;
export const employeeFinancePermissions = {
  ACCRUE: "payroll.accrue",
  BONUS: "payroll.adjust",
  OVERTIME: "payroll.adjust",
  EXTRA: "payroll.adjust",
  ADJUST_DOWN: "payroll.adjust",
  PAY: "payroll.pay",
  ADVANCE: "employeeAdvance.issue",
  OFFSET: "employeeAdvance.offset",
  ADVANCE_RETURN: "employeeAdvance.return",
  WORK: "employeeWorkFund.issue",
  SPEND: "employeeWorkFund.expense",
  WORK_RETURN: "employeeWorkFund.return",
  REIMBURSE: "employeeReimbursement.create",
  REIMBURSE_PAY: "employeeReimbursement.pay",
  REVERSE: "payroll.reverse",
} as const;
export const employeeFinanceView = (kind: string) =>
  ["ADVANCE", "ADVANCE_RETURN"].includes(kind)
    ? "employeeAdvance.view"
    : ["WORK", "SPEND", "WORK_RETURN"].includes(kind)
      ? "employeeWorkFund.view"
      : ["REIMBURSE", "REIMBURSE_PAY"].includes(kind)
        ? "employeeReimbursement.view"
        : "payroll.view";
const date = z.iso.date();
export const employeeFinanceCommand = peopleScope
  .extend({
    action: z.enum(employeeFinanceActions),
    earningClass: z.enum(["GRATUITY", "OTHER", "ADJUST_UP"]).optional(),
    employeeId: z.uuid(),
    idempotencyKey: z.uuid(),
    intentKey: z.uuid(),
    bookedOn: date,
    dueOn: date.nullable().default(null),
    currency: z.literal("TRY"),
    amount: z.string().regex(/^(0|[1-9][0-9]{0,13})(\.[0-9]{1,2})?$/),
    reason: z.string().trim().min(3).max(500),
    confirmed: z.literal(true),
    targetId: z.uuid().nullable().default(null),
    secondaryId: z.uuid().nullable().default(null),
    fundAccountId: z.uuid().nullable().default(null),
    categoryId: z.uuid().nullable().default(null),
    year: z.number().int().min(2000).max(2200).nullable().default(null),
    month: z.number().int().min(1).max(12).nullable().default(null),
    allowReimbursement: z.boolean().default(false),
    documentRef: z.string().trim().max(200).default(""),
    purpose: z.string().trim().max(200).default(""),
    expectedCloseOn: date.nullable().default(null),
    saleId: z.uuid().nullable().default(null),
    quantity: z
      .string()
      .regex(/^\d{1,8}(\.\d{1,4})?$/)
      .nullable()
      .default(null),
    unitRate: z
      .string()
      .regex(/^\d{1,12}(\.\d{1,4})?$/)
      .nullable()
      .default(null),
    nature: z.literal("OPERATING_EXPENSE").default("OPERATING_EXPENSE"),
  })
  .strict();
export type EmployeeFinanceCommand = z.infer<typeof employeeFinanceCommand>;
