import "server-only";
import { z } from "zod";
import Decimal from "decimal.js";
import { database } from "@/server/db/client";
import { identity } from "@/server/auth/core";
import {
  contextFor,
  scoped,
  authorize,
  AccessError,
} from "@/server/authorization/context";
import { resource, validateScope } from "@/server/cloud/business/catalog";
import { scopeSchema } from "@/lib/cloud/contracts";
import { customerDocument, internalDocument } from "./dto";
import { snapshotCost } from "@/lib/document-adapters";
import type { CostSnapshot } from "@/lib/pricing-types";
import type { InternalCost } from "@/lib/document-types";
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const string = (v: unknown, fallback = "") =>
  typeof v === "string" ||
  typeof v === "number" ||
  (v && typeof v === "object" && "toFixed" in v)
    ? String(v)
    : fallback;
export async function readPrintable(
  headers: Headers,
  kind: string,
  id: string,
  query: URLSearchParams,
  db = database(),
  source = identity(),
) {
  if (!["quotes", "sales"].includes(kind))
    throw new AccessError(404, "NOT_FOUND");
  z.uuid().parse(id);
  const scope = scopeSchema.parse({
    legalEntityId: query.get("company"),
    activityId: query.get("activity") || null,
  });
  const c = await contextFor(headers, db, source);
  authorize(c, `${kind}.view`, resource(c, scope));
  return scoped(
    c,
    async (tx) => {
      await validateScope(tx, c, scope);
      const where = {
        id,
        tenantId: c.tenantId,
        legalEntityId: scope.legalEntityId,
        ...(scope.activityId ? { activityId: scope.activityId } : {}),
      };
      const row =
        kind === "quotes"
          ? await tx.cloudQuote.findFirst({ where })
          : await tx.cloudSale.findFirst({ where, include: { lines: true } });
      if (!row) throw new AccessError(404, "DOCUMENT_NOT_FOUND");
      authorize(c, `${kind}.view`, row);
      const internal = query.get("audience") === "internal";
      if (internal) authorize(c, "materials.costView", row);
      const snap = "snapshot" in row ? object(row.snapshot) : {};
      const rawLines =
        "lines" in row
          ? row.lines
          : Array.isArray(snap.lines)
            ? snap.lines
            : [];
      const snapshots = rawLines.map((l) => object(object(l).snapshot));
      if (internal)
        for (const s of snapshots) {
          for (const costScope of Array.isArray(s.costScopes)
            ? s.costScopes
            : [row]) {
            const p = object(costScope);
            authorize(c, "materials.costView", {
              tenantId: string(p.tenantId),
              legalEntityId: string(p.legalEntityId),
              activityId: p.activityId === null ? null : string(p.activityId),
              createdById: string(p.createdById),
            });
          }
        }
      const publicLines = rawLines.map((raw) => {
        const l = object(raw),
          s = object(l.snapshot),
          product = object(s.product);
        return {
          description:
            string(l.description) || string(product.name, "Ürün / hizmet"),
          quantity: string(l.quantity, "1"),
          unit: "adet",
          width: string(l.widthCm, "0"),
          height: string(l.heightCm, "0"),
          unitPrice: new Decimal(string(l.netTry, "0"))
            .div(string(l.quantity, "1"))
            .toFixed(6),
          discount: string(l.discount, "0"),
          net: string(l.netTry, "0"),
          vat: string(l.vatTry, "0"),
          total: string(l.totalTry, "0"),
        };
      });
      const issuer = object(snap.issuer),
        customer = object(snap.customer);
      // Old documents never silently hydrate from today's mutable customer or company profile.
      const base = customerDocument({
        reference: row.id,
        number: "Numara atanmadı",
        date: row.createdAt.toISOString().slice(0, 10),
        revision: "revision" in row ? row.revision : 0,
        demo: false,
        draft: false,
        company: {
          name: string(issuer.name, "Firma bilgisi mevcut kayıtta yok"),
          address: string(issuer.address),
          phone: string(issuer.phone),
          email: string(issuer.email),
          website: string(issuer.website),
        },
        customer: {
          name: string(customer.name, "Müşteri bilgisi mevcut kayıtta yok"),
          contact: string(customer.contact),
          address: string(customer.address),
          phone: string(customer.phone),
          email: string(customer.email),
          taxOffice: string(customer.taxOffice),
          taxId: string(customer.taxId),
        },
        lines: publicLines,
        totals: {
          net: row.netTry.toString(),
          discount: publicLines.some((l) => new Decimal(l.discount).gt(0))
            ? null
            : "0.00",
          vat: row.vatTry.toString(),
          total: row.totalTry.toString(),
          paid: null,
          remaining: null,
          currency: "TRY",
        },
        notes: "notes" in row ? row.notes : "",
        paymentTerms: "",
        validUntil: "",
        deliveryOn: "",
        status: "revision" in row ? "Kayıtlı teklif" : "Kayıtlı satış",
        warnings: [
          "Yasal fatura değildir. Ödeme bilgisi doğrulanamadı; planlanan ödeme tahsilat değildir.",
          "Belge numarası veya bazı iletişim bilgileri mevcut kayıtta bulunmuyor.",
        ],
      });
      if (!internal) return base;
      if (
        !snapshots.length ||
        snapshots.some(
          (s) =>
            s.version !== 2 ||
            !Array.isArray(s.materials) ||
            !Array.isArray(s.expenses) ||
            !s.input ||
            !s.rate,
        )
      )
        throw new AccessError(422, "COST_SNAPSHOT_UNAVAILABLE");
      const costs = snapshots.map((s, i) => {
        const result = snapshotCost(s as unknown as CostSnapshot),
          line = object(rawLines[i]);
        if (line.netUsd != null) {
          result.salesNet = string(line.netUsd);
          result.estimatedProfit = new Decimal(result.salesNet)
            .minus(result.totalCost)
            .toFixed(6);
        }
        return result;
      });
      const sum = (key: "totalCost" | "salesNet" | "estimatedProfit") =>
        costs.reduce((s, a) => s.plus(a[key]), new Decimal(0)).toFixed(6);
      const cost: InternalCost = {
        ...costs[0],
        rows: costs.flatMap((s) => s.rows),
        totalCost: sum("totalCost"),
        salesNet: sum("salesNet"),
        estimatedProfit: sum("estimatedProfit"),
      };
      return internalDocument(base, cost);
    },
    db,
    scope.legalEntityId,
  );
}
