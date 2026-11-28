import { z } from "zod";
import Decimal from "decimal.js";

export const planningQuery = z
  .object({
    asOf: z.iso.date(),
    from: z.iso.date(),
    through: z.iso.date(),
    direction: z.enum(["ALL", "IN", "OUT"]).default("ALL"),
    status: z.enum(["ALL", "OVERDUE", "UNDATED", "DATED"]).default("ALL"),
    after: z.uuid().nullable().default(null),
  })
  .refine((v) => v.from <= v.through && v.asOf <= v.through, {
    message: "INVALID_DATE_RANGE",
  });
export type PlanningQuery = z.infer<typeof planningQuery>;
export type PlanningItem = {
  id: string;
  party: string;
  direction: "IN" | "OUT";
  currency: string;
  bookedOn: string;
  dueOn: string | null;
  gross: string;
  settled: string;
  outstanding: string;
  reference: string;
};
export type PlanningReport = {
  asOf: string;
  from: string;
  through: string;
  items: PlanningItem[];
  next: string | null;
  totals: {
    currency: string;
    incoming: string;
    outgoing: string;
    overdueIn: string;
    overdueOut: string;
    undatedIn: string;
    undatedOut: string;
  }[];
  funds: {
    id: string;
    label: string;
    currency: string;
    opening: string;
    cashIn: string;
    cashOut: string;
    closing: string;
  }[];
};
export function planningRange(day: string, mode: "DAY" | "WEEK" | "MONTH") {
  z.iso.date().parse(day);
  const date = new Date(`${day}T12:00:00Z`);
  let from = day;
  if (mode === "WEEK") {
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    from = date.toISOString().slice(0, 10);
    date.setUTCDate(date.getUTCDate() + 6);
  } else if (mode === "MONTH") {
    from = `${day.slice(0, 7)}-01`;
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
  }
  return { from, through: date.toISOString().slice(0, 10) };
}
export function projection(cash: string, incoming: string, outgoing: string) {
  return new Decimal(cash).plus(incoming).minus(outgoing).toFixed(2);
}
