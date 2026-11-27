import Decimal from "decimal.js";

export type FinanceView =
  | "invoices"
  | "planning"
  | "calendar"
  | "instruments"
  | "cashflow"
  | "overview"
  | "receivables"
  | "payables"
  | "collect"
  | "pay"
  | "expenses"
  | "kitchen"
  | "personnel"
  | "other"
  | "funds"
  | "daily"
  | "statement";
export type FinanceEntry = {
  view: FinanceView;
  partyId?: string;
  compose?: boolean;
};
export const financeToday = (now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(now);
export const financeMoney = (value: string) => {
  const n = new Decimal(value);
  return `${n
    .toFixed(2)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".")
    .replace(/\.(\d{2})$/, ",$1")} TL`;
};
export function remainingPreview(outstanding: string, input: string) {
  if (!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(input.trim()))
    return null;
  const amount = new Decimal(input.replaceAll(".", "").replace(",", "."));
  return amount.gt(0) && amount.lte(outstanding)
    ? new Decimal(outstanding).minus(amount).toFixed(2)
    : null;
}
export function financeDates(period: string, today = financeToday()) {
  const d = new Date(`${today}T12:00:00Z`);
  let from = today,
    through = today;
  if (period === "Dün") {
    d.setUTCDate(d.getUTCDate() - 1);
    from = through = d.toISOString().slice(0, 10);
  }
  if (period === "Bu hafta") {
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    from = d.toISOString().slice(0, 10);
  }
  if (period === "Bu ay") from = `${today.slice(0, 7)}-01`;
  if (period === "Bu yıl") from = `${today.slice(0, 4)}-01-01`;
  return { from, through };
}
export function expenseStatus(
  x: {
    status: string;
    outstanding: string;
    gross: string;
    dueOn?: string | null;
  },
  through: string,
) {
  if (x.status === "REVERSED") return "İptal edildi / ters kayıt";
  if (new Decimal(x.outstanding).isZero()) return "Ödendi";
  const partial = new Decimal(x.outstanding).lt(x.gross);
  return `${partial ? "Kısmen ödendi" : "Ödenecek"}${x.dueOn && x.dueOn < through ? " · Vadesi geçti" : ""}`;
}
