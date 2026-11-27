import { z } from "zod";
import type {
  CustomerDocument,
  InternalDocument,
  InternalCost,
} from "@/lib/document-types";
const text = z.string().max(2000),
  short = z.string().max(250),
  amount = z.string().regex(/^-?\d{1,15}(?:\.\d{1,6})?$/);
const party = z.object({
  name: short,
  contact: short.optional(),
  address: text.optional(),
  phone: short.optional(),
  email: short.optional(),
  taxOffice: short.optional(),
  taxId: short.optional(),
  website: short.optional(),
  activity: short.optional(),
});
export const publicDocumentSchema = z.object({
  reference: short,
  number: short,
  date: short,
  revision: z.number().int().min(0).max(100000),
  demo: z.boolean(),
  draft: z.boolean(),
  company: party,
  customer: party,
  lines: z
    .array(
      z.object({
        description: text,
        quantity: amount,
        unit: short,
        width: amount,
        height: amount,
        unitPrice: amount,
        discount: amount,
        net: amount,
        vat: amount,
        total: amount,
      }),
    )
    .min(1)
    .max(200),
  totals: z.object({
    net: amount,
    discount: amount.nullable(),
    vat: amount,
    total: amount,
    paid: amount.nullable(),
    remaining: amount.nullable(),
    currency: z.enum(["TRY", "USD", "EUR"]),
  }),
  notes: text,
  paymentTerms: text,
  validUntil: short,
  deliveryOn: short,
  status: short,
  warnings: z.array(text).max(20),
});
const costSchema = z.object({
  rows: z
    .array(
      z.object({
        description: text,
        quantity: amount,
        unitPrice: amount,
        cost: amount,
        currency: z.enum(["USD", "TRY", "EUR"]),
      }),
    )
    .max(400),
  totalCost: amount,
  salesNet: amount,
  estimatedProfit: amount,
  rate: amount,
  calculatedAt: short,
  targetPercent: amount,
});
// This is a positive field selection: no spreads of ORM rows, snapshots or internal fields.
export function customerDocument(input: unknown): CustomerDocument {
  const p = publicDocumentSchema.parse(input);
  return {
    audience: "customer",
    reference: p.reference,
    number: p.number,
    date: p.date,
    revision: p.revision,
    demo: p.demo,
    draft: p.draft,
    company: p.company,
    customer: p.customer,
    lines: p.lines,
    totals: p.totals,
    notes: p.notes,
    paymentTerms: p.paymentTerms,
    validUntil: p.validUntil,
    deliveryOn: p.deliveryOn,
    status: p.status,
    warnings: p.warnings,
  };
}
export function internalDocument(
  input: unknown,
  cost: unknown,
): InternalDocument {
  const p = customerDocument(input),
    internal: InternalCost = costSchema.parse(cost);
  return { ...p, audience: "internal", internal };
}
