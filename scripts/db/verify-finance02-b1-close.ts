// FINANCE02-B1-CLOSE real-service acceptance: dynamic categories, cash/credit
// expenses, mandatory 6100 invoice lifecycle and historical reconciliation.
// Runs inside verify-people-app against the real HTTP handlers and PostgreSQL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Client } from "pg";

type Call = (path: string, body?: unknown, user?: number) => Promise<Response>;

export async function verifyFinance02B1Close(ctx: {
  admin: Client;
  call: Call;
  accountingCall: Call;
  authCall: (path: string, body: object) => Promise<Response>;
  totpCode: () => string | Promise<string>;
  password: string;
  scope: { company: string; activity: string; otherCompany: string };
  userId: string;
  checks: string[];
}) {
  const { admin, call, accountingCall, scope, checks } = ctx;
  const s = { legalEntityId: scope.company, activityId: scope.activity };
  const stepUp = async () => {
    const response = await ctx.authCall("/step-up", {
      password: ctx.password,
      code: await ctx.totpCode(),
    });
    assert.equal(response.status, 200, `B1_CLOSE_STEP_UP_${response.status}`);
  };
  const expenseCount = async () =>
    (await admin.query('SELECT count(*)::int n FROM "FinanceExpense"'))
      .rows[0].n as number;
  const postingCount = async () =>
    (await admin.query('SELECT count(*)::int n FROM "FinancePosting"'))
      .rows[0].n as number;

  // CLOSE.02 — dynamic category lifecycle through the real service.
  const parentDraft = {
    ...s,
    requestKey: randomUUID(),
    name: `B1 close parent ${randomUUID().slice(0, 8)}`,
    parentId: null,
    sensitive: false,
    active: true,
    position: 900,
  };
  let response = await call("categories", parentDraft);
  assert.equal(response.status, 200);
  const parentId = (await response.json()).id as string;
  const childDraft = {
    ...parentDraft,
    requestKey: randomUUID(),
    name: `B1 close child ${randomUUID().slice(0, 8)}`,
    parentId,
    position: 901,
  };
  response = await call("categories", childDraft);
  assert.equal(response.status, 200);
  const childId = (await response.json()).id as string;
  response = await call(`categories/${parentId}`, {
    version: 1,
    data: { ...parentDraft, requestKey: randomUUID(), parentId: childId },
  });
  assert.ok(response.status >= 400, "category cycle must be rejected");
  checks.push("close-category-create-subcategory-and-cycle-rejected");

  const intentId = async (kind: "EXPENSE" | "PAY" | "OPEN") => {
    const intent = await accountingCall("intents", {
      ...s,
      kind,
      clientKey: randomUUID(),
    });
    assert.equal(intent.status, 200);
    return (await intent.json()).id as string;
  };
  const cashFund = await accountingCall("funds", {
    ...s,
    kind: "CASH",
    label: "B1 close cash fund",
  });
  assert.equal(cashFund.status, 200);
  const cashFundId = (await cashFund.json()).id as string;
  const bankFund = await accountingCall("funds", {
    ...s,
    kind: "BANK",
    label: "B1 close bank fund",
  });
  assert.equal(bankFund.status, 200);
  const bankFundId = (await bankFund.json()).id as string;
  for (const fundAccountId of [cashFundId, bankFundId]) {
    const access = await accountingCall("access", {
      ...s,
      fundAccountId,
      userId: ctx.userId,
      grant: true,
    });
    assert.equal(access.status, 200);
  }
  {
    const opening = await accountingCall("fund-opening", {
      ...s,
      intentId: await intentId("OPEN"),
      idempotencyKey: randomUUID(),
      currency: "TRY",
      amount: "50000.00",
      fee: "0",
      bookedOn: "2026-11-01",
      reason: "B1 close bank opening",
      fundAccountId: bankFundId,
    });
    assert.equal(opening.status, 200);
  }
  const suppliersResponse = await call("invoices/suppliers");
  assert.equal(suppliersResponse.status, 200);
  const supplierId = ((await suppliersResponse.json()).rows as { id: string }[])[0]
    .id;
  assert.ok(supplierId);

  // Dynamic category feeds a real expense; rename keeps history; deactivate rejects new use.
  const categorized = await accountingCall("other-expenses", {
    ...s,
    intentId: await intentId("EXPENSE"),
    idempotencyKey: randomUUID(),
    currency: "TRY",
    categoryId: childId,
    description: "B1 close categorized cash expense",
    documentRef: "B1CLOSE-CAT",
    bookedOn: "2026-11-15",
    dueOn: null,
    net: "100.00",
    vat: "0.00",
    payment: "CASH",
    fundAccountId: cashFundId,
    supplierId: null,
  });
  assert.equal(categorized.status, 200);
  const categorizedOp = (await categorized.json()).id as string;
  const snapshotName = () =>
    admin
      .query(
        'SELECT "categoryName" FROM "FinanceExpenseCategorySnapshot" WHERE "expenseId"=(SELECT id FROM "FinanceExpense" WHERE "operationId"=$1)',
        [categorizedOp],
      )
      .then((r) => r.rows[0].categoryName as string);
  const originalName = await snapshotName();
  assert.ok(originalName);
  response = await call(`categories/${childId}`, {
    version: 1,
    data: {
      ...childDraft,
      requestKey: randomUUID(),
      name: `${childDraft.name} renamed`,
      active: false,
    },
  });
  assert.equal(response.status, 200);
  assert.equal(await snapshotName(), originalName);
  const inactiveUse = await accountingCall("other-expenses", {
    ...s,
    intentId: await intentId("EXPENSE"),
    idempotencyKey: randomUUID(),
    currency: "TRY",
    categoryId: childId,
    description: "B1 close inactive category use",
    documentRef: "B1CLOSE-INACTIVE",
    bookedOn: "2026-11-15",
    dueOn: null,
    net: "50.00",
    vat: "0.00",
    payment: "CASH",
    fundAccountId: cashFundId,
    supplierId: null,
  });
  assert.ok(
    inactiveUse.status >= 400,
    `inactive category must be rejected, got ${inactiveUse.status}`,
  );
  checks.push("close-category-expense-rename-history-deactivate-rejects");

  // CLOSE.03 — 3.000 TL cash expense: one expense source, fund outflow, no debt.
  const cashExpense = await accountingCall("other-expenses", {
    ...s,
    intentId: await intentId("EXPENSE"),
    idempotencyKey: randomUUID(),
    currency: "TRY",
    categoryId: parentId,
    description: "B1 close 3000 cash expense",
    documentRef: "B1CLOSE-CASH-3000",
    bookedOn: "2026-11-20",
    dueOn: null,
    net: "3000.00",
    vat: "0.00",
    payment: "CASH",
    fundAccountId: cashFundId,
    supplierId: null,
  });
  assert.equal(cashExpense.status, 200);
  const cashExpenseOp = (await cashExpense.json()).id as string;
  const cashExpenseRow = (
    await admin.query(
      'SELECT x.id,x."journalId",o."accountId",o."createdById" FROM "FinanceExpense" x JOIN "FinanceOperation" o ON o.id=x."operationId" WHERE o.id=$1',
      [cashExpenseOp],
    )
  ).rows[0];
  assert.ok(cashExpenseRow);
  const cashFundMove = (
    await admin.query(
      'SELECT coalesce(sum(m.amount),0)::text moved FROM "FinanceFundMovement" m WHERE m."accountId"=$1 AND m."operationId"=$2',
      [cashFundId, cashExpenseOp],
    )
  ).rows[0];
  assert.equal(Number(cashFundMove.moved), -3000);
  const cashJournal = (
    await admin.query(
      'SELECT count(*)::int count,coalesce(sum(debit-credit),0)::text delta FROM "FinancePosting" WHERE "journalId"=$1',
      [cashExpenseRow.journalId],
    )
  ).rows[0];
  assert.ok(cashJournal.count >= 2);
  assert.equal(Number(cashJournal.delta), 0);
  assert.equal(cashExpenseRow.createdById, ctx.userId);
  const cashList = await accountingCall(
    "other-expenses?from=2026-11-01&through=2026-11-30",
  );
  assert.equal(cashList.status, 200);
  const cashListRow = ((await cashList.json()) as {
    documentRef: string;
    outstanding: string;
    status: string;
  }[]).find((x) => x.documentRef === "B1CLOSE-CASH-3000");
  assert.ok(cashListRow);
  assert.equal(Number(cashListRow.outstanding), 0);
  assert.equal(cashListRow.status, "PAID");
  checks.push("close-cash-3000-single-expense-fund-outflow-zero-debt-persisted");

  // CLOSE.04 — 6.000 TL credit expense (net 5.000 + KDV 1.000): debt only.
  const beforeCredit = await expenseCount();
  const creditExpense = await accountingCall("other-expenses", {
    ...s,
    intentId: await intentId("EXPENSE"),
    idempotencyKey: randomUUID(),
    currency: "TRY",
    categoryId: parentId,
    description: "B1 close 6000 credit expense",
    documentRef: "B1CLOSE-CREDIT-6000",
    bookedOn: "2026-11-25",
    dueOn: "2026-12-25",
    net: "5000.00",
    vat: "1000.00",
    payment: "CREDIT",
    fundAccountId: null,
    supplierId,
  });
  assert.equal(creditExpense.status, 200);
  const creditExpenseOp = (await creditExpense.json()).id as string;
  const creditRow = (
    await admin.query(
      'SELECT x.id,x."journalId",o."accountId" FROM "FinanceExpense" x JOIN "FinanceOperation" o ON o.id=x."operationId" WHERE o.id=$1',
      [creditExpenseOp],
    )
  ).rows[0];
  const creditDue = (
    await admin.query("SELECT k3_due($1)::text due", [creditRow.journalId])
  ).rows[0];
  assert.equal(Number(creditDue.due), 6000);
  const creditCash = (
    await admin.query(
      'SELECT count(*)::int n FROM "FinanceFundMovement" WHERE "operationId"=$1',
      [creditExpenseOp],
    )
  ).rows[0];
  assert.equal(creditCash.n, 0);
  const vatPosting = (
    await admin.query(
      `SELECT coalesce(sum(p.debit-p.credit),0)::text vat
       FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId"
       WHERE p."journalId"=$1 AND a.kind='INPUT_VAT'`,
      [creditRow.journalId],
    )
  ).rows[0];
  assert.equal(Number(vatPosting.vat), 1000);
  checks.push("close-credit-6000-net5000-vat1000-debt-only-no-cash");

  const pay = async (body: object) =>
    accountingCall("pay", {
      ...s,
      intentId: await intentId("PAY"),
      idempotencyKey: randomUUID(),
      currency: "TRY",
      fee: "0",
      method: "BANK",
      externalRef: `B1CLOSE-${randomUUID().slice(0, 8)}`,
      terminalApproved: false,
      ...body,
    });
  // Paying the credit expense later must not create a second expense.
  const creditPay = await pay({
    amount: "6000.00",
    bookedOn: "2026-12-25",
    dueOn: null,
    reason: "B1 close credit settlement",
    accountId: creditRow.accountId,
    fundAccountId: bankFundId,
    sourceJournalId: creditRow.journalId,
    externalRef: "B1CLOSE-CREDITPAY",
  });
  assert.equal(creditPay.status, 200);
  const creditAfter = (
    await admin.query("SELECT k3_due($1)::text due", [creditRow.journalId])
  ).rows[0];
  assert.equal(Number(creditAfter.due), 0);
  assert.equal(await expenseCount(), beforeCredit + 1);
  checks.push("close-credit-settlement-no-second-expense");

  // CLOSE.05–07 — mandatory 6.100 TL November electricity invoice lifecycle.
  const baselines = {
    expenses: await expenseCount(),
    postings: await postingCount(),
  };
  const invoiceDraft = {
    ...s,
    requestKey: randomUUID(),
    categoryId: parentId,
    provider: "B1 close electricity provider",
    subscriberNo: "B1CLOSE-SUB",
    installationNo: "",
    invoiceNumber: `B1CLOSE-6100-${randomUUID().slice(0, 8).toUpperCase()}`,
    serviceYear: 2026,
    serviceMonth: 11,
    issuedOn: "2026-11-01",
    bookedOn: "2026-11-01",
    dueOn: "2026-11-30",
    net: "6100.00",
    vat: "0.00",
    gross: "6100.00",
    currency: "TRY",
    documentRef: "B1CLOSE-INV",
    description: "B1 close November electricity",
    sourceExpenseId: null,
  };
  response = await call("invoices", invoiceDraft);
  assert.equal(response.status, 200);
  const invoiceId = (await response.json()).id as string;
  assert.equal(await expenseCount(), baselines.expenses);
  assert.equal(await postingCount(), baselines.postings);
  response = await call("invoices?year=2026&month=11");
  const draftRow = (await response.json()).rows.find(
    (x: { id: string }) => x.id === invoiceId,
  ) as { paid: string | null; outstanding: string | null; status: string };
  assert.equal(draftRow.paid, null);
  assert.equal(draftRow.status, "DRAFT");
  checks.push("close-invoice-draft-creates-no-economics");

  response = await call(`invoices/${invoiceId}`, {
    version: 1,
    data: {
      ...invoiceDraft,
      requestKey: randomUUID(),
      description: "B1 close November electricity edited",
    },
  });
  assert.equal(response.status, 200);
  response = await call(`invoices/${invoiceId}`, {
    version: 1,
    data: { ...invoiceDraft, requestKey: randomUUID() },
  });
  assert.equal(response.status, 409);
  checks.push("close-invoice-draft-editable-stale-version-denied");

  await stepUp();
  const approval = {
    ...s,
    id: invoiceId,
    version: 2,
    payment: "CREDIT",
    supplierId,
    fundAccountId: null,
  };
  const concurrentApprovals = await Promise.all([
    call(`invoices/${invoiceId}/approve`, approval),
    call(`invoices/${invoiceId}/approve`, approval),
  ]);
  const approvalStatuses = await Promise.all(
    concurrentApprovals.map((r) => r.status),
  );
  assert.ok(
    approvalStatuses.every((status) => status === 200),
    JSON.stringify(approvalStatuses),
  );
  assert.equal(await expenseCount(), baselines.expenses + 1);
  const approvedRow = (
    await admin.query(
      `SELECT i.status,i."sourceExpenseId",x."journalId",o."accountId"
       FROM "ExpenseInvoice" i JOIN "FinanceExpense" x ON x.id=i."sourceExpenseId"
       JOIN "FinanceOperation" o ON o.id=x."operationId" WHERE i.id=$1`,
      [invoiceId],
    )
  ).rows[0];
  assert.equal(approvedRow.status, "APPROVED");
  const approvedDue = (
    await admin.query("SELECT k3_due($1)::text due", [approvedRow.journalId])
  ).rows[0];
  assert.equal(Number(approvedDue.due), 6100);
  response = await call(`invoices/${invoiceId}`, {
    version: 3,
    data: { ...invoiceDraft, requestKey: randomUUID(), gross: "1.00" },
  });
  assert.ok(
    response.status >= 400,
    "approved invoice finance fields must be immutable",
  );
  checks.push(
    "close-invoice-approval-single-expense-6100-debt-immutable-finance-fields",
  );

  // Invalid payments must be rejected before any allocation exists.
  for (const [label, amount] of [
    ["zero", "0.00"],
    ["negative", "-100.00"],
    ["over", "99999.00"],
  ] as const) {
    const rejected = await pay({
      amount,
      bookedOn: "2026-12-01",
      dueOn: null,
      reason: `B1 close ${label} payment rejection`,
      accountId: approvedRow.accountId,
      fundAccountId: bankFundId,
      sourceJournalId: approvedRow.journalId,
      externalRef: `B1CLOSE-${label}`,
    });
    assert.ok(
      rejected.status >= 400,
      `${label} payment must be rejected, got ${rejected.status}`,
    );
  }
  const wrongFund = await pay({
    amount: "100.00",
    bookedOn: "2026-12-01",
    dueOn: null,
    reason: "B1 close wrong fund rejection",
    accountId: approvedRow.accountId,
    fundAccountId: randomUUID(),
    sourceJournalId: approvedRow.journalId,
    externalRef: "B1CLOSE-WRONGFUND",
  });
  assert.ok(wrongFund.status >= 400);
  const wrongCurrency = await accountingCall("pay", {
    ...s,
    intentId: await intentId("PAY"),
    idempotencyKey: randomUUID(),
    currency: "USD",
    amount: "100.00",
    fee: "0",
    bookedOn: "2026-12-01",
    dueOn: null,
    reason: "B1 close wrong currency rejection",
    accountId: approvedRow.accountId,
    fundAccountId: cashFundId,
    sourceJournalId: approvedRow.journalId,
    method: "CASH",
    externalRef: "",
    terminalApproved: false,
  });
  assert.ok(wrongCurrency.status >= 400);
  checks.push(
    "close-payment-zero-negative-over-wrongfund-wrongcurrency-rejected",
  );

  // Stage 3 — partial payment 4.000 in December.
  await stepUp();
  const partial = await pay({
    amount: "4000.00",
    bookedOn: "2026-12-05",
    dueOn: null,
    reason: "B1 close partial payment",
    accountId: approvedRow.accountId,
    fundAccountId: bankFundId,
    sourceJournalId: approvedRow.journalId,
    externalRef: "B1CLOSE-PARTIAL",
  });
  assert.equal(partial.status, 200);
  const partialDue = (
    await admin.query("SELECT k3_due($1)::text due", [approvedRow.journalId])
  ).rows[0];
  assert.equal(Number(partialDue.due), 2100);
  const payablesDisplay = async (through: string) => {
    const result = await accountingCall(
      `other-expenses?from=2026-11-01&through=${through}`,
    );
    assert.equal(result.status, 200);
    return (await result.json()) as {
      documentRef: string;
      outstanding: string;
      status: string;
    }[];
  };
  const partialDisplay = (await payablesDisplay("2026-12-31")).find(
    (x) => x.documentRef === "B1CLOSE-INV",
  );
  assert.ok(partialDisplay);
  assert.equal(Number(partialDisplay.outstanding), 2100);
  response = await call("invoices?year=2026&month=11");
  const partialRow = (await response.json()).rows.find(
    (x: { id: string }) => x.id === invoiceId,
  ) as { paid: string; outstanding: string; status: string };
  // Canonical as-of rule: the invoice list at 2026-11-30 must not fold the
  // future-dated December payment into the November closing balance.
  assert.equal(partialRow.paid, "0.00");
  assert.equal(Number(partialRow.outstanding), 6100);
  checks.push("close-invoice-partial-4000-remaining-2100");

  // Stage 4 — final 2.100 payment closes the obligation.
  const finalIntent = await intentId("PAY");
  const finalKey = randomUUID();
  const finalPayment = {
    intentId: finalIntent,
    amount: "2100.00",
    bookedOn: "2026-12-20",
    dueOn: null,
    reason: "B1 close final payment",
    accountId: approvedRow.accountId,
    fundAccountId: bankFundId,
    sourceJournalId: approvedRow.journalId,
    externalRef: "B1CLOSE-FINAL",
    idempotencyKey: finalKey,
  };
  const final = await pay(finalPayment);
  assert.equal(final.status, 200);
  const finalId = (await final.json()).id as string;
  const closedDue = (
    await admin.query("SELECT k3_due($1)::text due", [approvedRow.journalId])
  ).rows[0];
  assert.equal(Number(closedDue.due), 0);
  const closedDisplay = (await payablesDisplay("2026-12-31")).find(
    (x) => x.documentRef === "B1CLOSE-INV",
  );
  assert.ok(closedDisplay);
  assert.equal(Number(closedDisplay.outstanding), 0);
  assert.equal(closedDisplay.status, "PAID");
  assert.equal(await expenseCount(), baselines.expenses + 1);
  checks.push("close-invoice-full-payment-6100-single-expense-source");

  // Idempotent replay of the final payment keeps one allocation; a fresh
  // payment after closure is rejected as overpayment.
  const replay = await pay(finalPayment);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).id, finalId);
  const afterClosure = await pay({
    amount: "100.00",
    bookedOn: "2026-12-21",
    dueOn: null,
    reason: "B1 close after closure rejection",
    accountId: approvedRow.accountId,
    fundAccountId: bankFundId,
    sourceJournalId: approvedRow.journalId,
    externalRef: "B1CLOSE-AFTERCLOSE",
  });
  assert.ok(
    afterClosure.status >= 400,
    "payment after full settlement must be rejected",
  );
  checks.push("close-payment-idempotent-replay-and-after-closure-rejected");

  // Stage 5 — final reconciliation: allocations, fund outflows, balanced journal.
  const allocation = (
    await admin.query(
      'SELECT coalesce(sum(amount),0)::text paid FROM "FinanceAllocation" WHERE "sourceJournalId"=$1',
      [approvedRow.journalId],
    )
  ).rows[0];
  assert.equal(Number(allocation.paid), 6100);
  const fundOut = (
    await admin.query(
      `SELECT coalesce(sum(m.amount),0)::text moved FROM "FinanceFundMovement" m
       JOIN "FinanceOperation" o ON o.id=m."operationId"
       WHERE o.kind='PAY' AND o."sourceJournalId"=$1`,
      [approvedRow.journalId],
    )
  ).rows[0];
  assert.equal(Number(fundOut.moved), -6100);
  const invoiceJournal = (
    await admin.query(
      'SELECT coalesce(sum(debit-credit),0)::text delta FROM "FinancePosting" WHERE "journalId"=$1',
      [approvedRow.journalId],
    )
  ).rows[0];
  assert.equal(Number(invoiceJournal.delta), 0);
  const history = (
    await admin.query(
      `SELECT a.amount::text amount FROM "FinanceAllocation" a
       JOIN "FinanceOperation" o ON o.id=a."operationId"
       WHERE a."sourceJournalId"=$1 ORDER BY o."bookedOn"`,
      [approvedRow.journalId],
    )
  ).rows;
  assert.deepEqual(
    history.map((r) => r.amount),
    ["4000.00", "2100.00"],
  );
  checks.push("close-reconciliation-allocation-6100-fund-outflow-6100-history");

  // CLOSE.08 — period reconciliation: November closes 6.100 debt, December settles.
  const periods = (
    await admin.query(`SELECT
      (SELECT coalesce(sum(p.debit-p.credit),0)::text FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE a.kind='EXPENSE' AND j."bookedOn" BETWEEN '2026-12-01' AND '2026-12-31') "decemberExpense",
      (SELECT coalesce(sum(m.amount),0)::text FROM "FinanceFundMovement" m JOIN "FinanceOperation" o ON o.id=m."operationId" WHERE o.kind='PAY' AND o."bookedOn" BETWEEN '2026-12-01' AND '2026-12-31' AND o."sourceJournalId"='${approvedRow.journalId}') "decemberCash",
      (SELECT coalesce(k3_due(j.id),'0')::text FROM "FinanceJournal" j WHERE j.id='${approvedRow.journalId}') "invoiceDue"`)
  ).rows[0];
  assert.equal(Number(periods.decemberExpense), 0);
  assert.equal(Number(periods.decemberCash), -6100);
  assert.equal(Number(periods.invoiceDue), 0);
  const novemberClose = (await payablesDisplay("2026-11-30")).find(
    (x) => x.documentRef === "B1CLOSE-INV",
  );
  assert.ok(novemberClose);
  assert.equal(Number(novemberClose.outstanding), 6100);
  const decemberOpen = (await payablesDisplay("2026-12-04")).find(
    (x) => x.documentRef === "B1CLOSE-INV",
  );
  assert.ok(decemberOpen);
  assert.equal(Number(decemberOpen.outstanding), 6100);
  const asOfNovember = (
    await admin.query(
      `SELECT coalesce(sum(a.amount),0)::text paid FROM "FinanceAllocation" a
       JOIN "FinanceOperation" o ON o.id=a."operationId"
       WHERE a."sourceJournalId"=$1 AND o."bookedOn" <= '2026-11-30'`,
      [approvedRow.journalId],
    )
  ).rows[0];
  assert.equal(Number(asOfNovember.paid), 0);
  checks.push("close-period-november-debt-december-settlement-asof-untouched");

  // CLOSE.09 — close-scoped security: re-approval and replay keep one source.
  const reApproval = await call(`invoices/${invoiceId}/approve`, approval);
  assert.equal(reApproval.status, 200);
  assert.equal(await expenseCount(), baselines.expenses + 1);
  const crossTenant = await call("invoices", invoiceDraft, 2);
  assert.ok(
    crossTenant.status >= 400,
    `cross-tenant invoice must be rejected, got ${crossTenant.status}`,
  );
  checks.push("close-security-reapproval-cross-tenant-single-source");
}
