import "server-only";
import Decimal from "decimal.js";
import type { Tx } from "../catalog";
import {
  hrLedgerEnabled,
  requireCompleteEmployeeFinanceScope,
} from "../employee-finance";

export async function employeeSummary(
  tx: Tx,
  base: unknown,
  from: string,
  through: string,
) {
  if (!hrLedgerEnabled()) return base;
  await requireCompleteEmployeeFinanceScope(tx);
  const [x] = await tx.$queryRaw<
    { net: string; monthly: string; payments: string }[]
  >`
 SELECT coalesce((SELECT sum(p.debit-p.credit) FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE a.kind IN ('HR_PAYROLL_EXPENSE','HR_EXPENSE') AND j."bookedOn" BETWEEN ${from}::date AND ${through}::date),0)::text net,
 coalesce((SELECT sum(p.debit-p.credit) FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE a.kind IN ('HR_PAYROLL_EXPENSE','HR_EXPENSE') AND j."bookedOn" BETWEEN date_trunc('month',${through}::date)::date AND ${through}::date),0)::text monthly,
 coalesce((SELECT sum((CASE WHEN x.kind='REVERSE' THEN -1 ELSE 1 END)*o.amount) FROM "EmployeeFinanceEvent" x JOIN "FinanceOperation" o ON o.id=x."operationId" LEFT JOIN "EmployeeFinanceEvent" orig ON x.kind='REVERSE' AND orig.id=x."targetId" WHERE coalesce(orig.kind,x.kind) IN ('PAY','ADVANCE','WORK','REIMBURSE_PAY') AND o."bookedOn" BETWEEN ${from}::date AND ${through}::date),0)::text payments`;
  const result = { ...(base as Record<string, unknown>) };
  for (const key of ["expensesNet", "expensesGross"])
    result[key] = new Decimal(String(result[key])).plus(x.net).toFixed(2);
  result.monthlyExpensesNet = new Decimal(String(result.monthlyExpensesNet))
    .plus(x.monthly)
    .toFixed(2);
  result.payments = new Decimal(String(result.payments))
    .plus(x.payments)
    .toFixed(2);
  return result;
}
export async function employeeExpenseEntries(
  tx: Tx,
  from: string,
  through: string,
) {
  if (!hrLedgerEnabled()) return [];
  await requireCompleteEmployeeFinanceScope(tx);
  return tx.$queryRaw<unknown[]>`
 SELECT x.id,coalesce(x."categorySnapshot"->>'name',orig."categorySnapshot"->>'name','Personel maaş / ek kazanç') category,o.reason description,x."documentRef",null::uuid "supplierId",o."bookedOn"::text "bookedOn",o."dueOn"::text "dueOn",(CASE WHEN x.kind='ADJUST_DOWN' THEN -o.amount ELSE o.amount END)::text net,'0' vat,(CASE WHEN x.kind='ADJUST_DOWN' THEN -o.amount ELSE o.amount END)::text gross,'PERSONNEL' payment,x."journalId",o."accountId",
 CASE WHEN x.kind='REVERSE' OR r.id IS NOT NULL THEN 'REVERSED' WHEN coalesce(orig.kind,x.kind) IN ('ACCRUE','BONUS','OVERTIME','EXTRA','REIMBURSE') THEN 'UNPAID' ELSE 'PAID' END status,
 null::text outstanding
 FROM "EmployeeFinanceEvent" x JOIN "FinanceOperation" o ON o.id=x."operationId" LEFT JOIN "EmployeeFinanceEvent" orig ON x.kind='REVERSE' AND orig.id=x."targetId" LEFT JOIN "EmployeeFinanceEvent" r ON r.kind='REVERSE' AND r."targetId"=x.id
 WHERE x.kind IN ('ACCRUE','BONUS','OVERTIME','EXTRA','ADJUST_DOWN','SPEND','REIMBURSE') AND o."bookedOn" BETWEEN ${from}::date AND ${through}::date
 ORDER BY o."bookedOn" DESC,x.id LIMIT 201`;
}
export async function employeeCashHistory(
  tx: Tx,
  from: string,
  through: string,
  direction: "PAY" | "COLLECT",
) {
  if (!hrLedgerEnabled()) return [];
  await requireCompleteEmployeeFinanceScope(tx);
  return tx.$queryRaw<{ id: string; bookedOn: string }[]>`
 SELECT o.id,o."journalId",o."bookedOn"::text "bookedOn",'HR_'||x.kind kind,abs(m.amount)::text amount,o.method,o.reason,x."documentRef" reference,e.name party,o."accountId",o."sourceJournalId",f.label fund,o."reversesId",r.id "reversalId"
 FROM "EmployeeFinanceEvent" x JOIN "Employee" e ON e.id=x."employeeId" JOIN "FinanceOperation" o ON o.id=x."operationId" JOIN "FinanceFundMovement" m ON m."operationId"=o.id JOIN "FinanceAccount" f ON f.id=m."accountId" LEFT JOIN "FinanceOperation" r ON r."reversesId"=o.id
 WHERE o."bookedOn" BETWEEN ${from}::date AND ${through}::date AND ((${direction}='PAY' AND m.amount<0) OR (${direction}='COLLECT' AND m.amount>0)) ORDER BY o."bookedOn" DESC,o.id DESC LIMIT 201`;
}
