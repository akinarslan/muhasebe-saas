import { z } from "zod";
import Decimal from "decimal.js";
export const peopleScope = z.object({
  legalEntityId: z.uuid(),
  activityId: z.uuid().nullable().default(null),
});
const name = z.string().trim().min(1).max(200);
const day = z.iso.date();
export const employeeInput = peopleScope
  .extend({
    requestKey: z.uuid(),
    name,
    phone: z.string().trim().max(40).default(""),
    email: z.union([z.email().max(320), z.literal("")]).default(""),
    departmentId: z.uuid().nullable().default(null),
    jobTitle: z.string().trim().max(160).default(""),
    startedOn: day,
    endedOn: day.nullable().default(null),
    active: z.boolean().default(true),
  })
  .strict()
  .refine((v) => !v.endedOn || v.endedOn >= v.startedOn, "INVALID_DATES");
export const departmentInput = peopleScope
  .extend({
    requestKey: z.uuid(),
    name,
    active: z.boolean().default(true),
    position: z.number().int().min(0).max(10000).default(0),
  })
  .strict();
export const privateInput = peopleScope
  .extend({
    iban: z
      .string()
      .trim()
      .max(34)
      .regex(/^(?:[A-Z]{2}[0-9A-Z]{13,32})?$/),
    notes: z.string().trim().max(2000).default(""),
  })
  .strict();
export const salaryInput = peopleScope
  .extend({
    requestKey: z.uuid(),
    amount: z
      .string()
      .regex(/^\d{1,12}(?:\.\d{1,2})?$/)
      .refine((v) => Number(v) > 0),
    currency: z.enum(["TRY", "USD", "EUR"]).default("TRY"),
    validFrom: day,
    validTo: day.nullable().default(null),
    paymentDay: z.number().int().min(1).max(31),
    reason: z.string().trim().min(3).max(500),
  })
  .strict()
  .refine((v) => !v.validTo || v.validTo >= v.validFrom, "INVALID_DATES");
export const categoryInput = peopleScope
  .extend({
    requestKey: z.uuid(),
    name,
    parentId: z.uuid().nullable().default(null),
    active: z.boolean().default(true),
    sensitive: z.boolean().default(false),
    position: z.number().int().min(0).max(10000).default(0),
  })
  .strict();
const money = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/);
export const invoiceInput = peopleScope
  .extend({
    requestKey: z.uuid(),
    categoryId: z.uuid(),
    provider: name,
    subscriberNo: z.string().trim().max(100).default(""),
    installationNo: z.string().trim().max(100).default(""),
    invoiceNumber: z.string().trim().min(1).max(100).nullable().default(null),
    serviceYear: z.number().int().min(2000).max(2200),
    serviceMonth: z.number().int().min(1).max(12),
    issuedOn: day,
    bookedOn: day,
    dueOn: day,
    net: money,
    vat: money,
    gross: money,
    currency: z.enum(["TRY", "USD", "EUR"]).default("TRY"),
    documentRef: z.string().trim().max(200).default(""),
    description: z.string().trim().max(500).default(""),
    sourceExpenseId: z.null().default(null),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      money.safeParse(v.net).success &&
      money.safeParse(v.vat).success &&
      money.safeParse(v.gross).success &&
      !new Decimal(v.net).plus(v.vat).eq(v.gross)
    )
      ctx.addIssue({ code: "custom", message: "INVOICE_GROSS_MISMATCH" });
    if (v.dueOn < v.bookedOn)
      ctx.addIssue({ code: "custom", message: "INVALID_INVOICE_DATES" });
  });
export const invoiceUpdate = z
  .object({
    id: z.uuid(),
    version: z.number().int().positive(),
    data: invoiceInput,
  })
  .strict();
export const invoiceApproval = peopleScope
  .extend({
    id: z.uuid(),
    version: z.number().int().positive(),
    payment: z.enum(["CASH", "BANK", "CREDIT"]),
    supplierId: z.uuid().nullable().default(null),
    fundAccountId: z.uuid().nullable().default(null),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      v.payment === "CREDIT"
        ? !v.supplierId || v.fundAccountId
        : !v.fundAccountId
    )
      ctx.addIssue({ code: "custom", message: "INVALID_INVOICE_PAYMENT" });
  });
export const employeeWithDetails = z
  .object({
    employee: employeeInput,
    privateData: z
      .object({
        iban: z
          .string()
          .trim()
          .max(34)
          .regex(/^(?:[A-Z]{2}[0-9A-Z]{13,32})?$/),
        notes: z.string().trim().max(2000).default(""),
      })
      .strict()
      .optional(),
    salary: z
      .object({
        amount: z.string(),
        currency: z.enum(["TRY", "USD", "EUR"]).default("TRY"),
        validFrom: z.iso.date(),
        validTo: z.iso.date().nullable().default(null),
        paymentDay: z.number().int().min(1).max(31),
        reason: z.string().trim().min(3).max(500),
      })
      .strict()
      .optional(),
  })
  .strict();
