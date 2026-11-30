import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { writeFileSync } from "node:fs";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import type { Client } from "pg";
import { localR2Workspace,type LocalR2Target } from "./local-r2-setup";
import { permissions } from "../../src/lib/auth/catalog";
import { verifyPeopleBrowser } from "./verify-people-browser";
import { verifyFinance02B1Close } from "./verify-finance02-b1-close";

export async function verifyPeopleApp(
  admin: Client,
  target: LocalR2Target,
  scope: {
    tenant: string;
    company: string;
    activity: string;
    otherCompany: string;
  },
  browser = false,
  finance02B1 = false,
) {
  const checks: string[] = [];
  assert.notEqual(process.env.NODE_ENV, "production");
  process.env.PUSULA_DB02_FIXTURE = basename(target.directory);
  process.env.PUSULA_DB02_WORKSPACE=localR2Workspace();
  process.env.PUSULA_AUTH_E2E = "1";
  const password = randomBytes(32).toString("base64url"),
    secret = randomBytes(48).toString("base64url");
  const connection = (role: string) =>
    `postgresql://${role}:${password}@127.0.0.1:${target.port}/${target.database}?sslmode=disable`;
  process.env.DATABASE_URL = connection("pusula_test_runtime");
  process.env.TEST_DATABASE_URL = process.env.DATABASE_URL;
  process.env.AUTH_DATABASE_URL = connection("pusula_test_auth");
  process.env.AUTH_SECRET = secret;
  process.env.BETTER_AUTH_URL = "http://127.0.0.1:3000";
  // These are exclusively roles in this disposable cluster. No provider setup tool.
  await admin.query(
    'ALTER ROLE pusula_test_auth LOGIN; GRANT USAGE ON SCHEMA public TO pusula_test_auth; GRANT SELECT,INSERT,UPDATE,DELETE ON "AuthUser","AuthSession","AuthAccount","AuthVerification","AuthRateLimit","AuthTwoFactor","AuthInvitation" TO pusula_test_auth; GRANT SELECT ON "AuthBootstrap" TO pusula_test_auth; GRANT SELECT,INSERT ON "AuthSecurityEvent" TO pusula_test_auth; GRANT SELECT,INSERT,UPDATE ON "AuthMailDelivery" TO pusula_test_auth;',
  );
  await admin.query('GRANT SELECT ON "Customer" TO pusula_test_runtime');
  const { authRequest, createAuth, provisionIdentity } =
    await import("../../src/server/auth/core");
  const { createDatabase } = await import("../../src/server/db/client");
  const { cloudRequest } = await import("../../src/server/cloud/handler");
  const auth = createAuth(connection("pusula_test_auth"), secret, true);
  const db = createDatabase(connection("pusula_test_runtime"), true);
  const users: { id: string; email: string; headers: Headers }[] = [];
  const extraCompany = randomUUID(),
    extraActivity = randomUUID();
  await admin
    .query(
      'INSERT INTO "LegalEntity"(id,"tenantId",name) SELECT $1,id,\'DB02 other tenant company\' FROM "Tenant" WHERE id<>$2 LIMIT 1 RETURNING "tenantId"',
      [extraCompany, scope.tenant],
    )
    .then((r) => {
      assert.ok(r.rows[0]);
    });
  const actualOther = (
    await admin.query('SELECT "tenantId" FROM "LegalEntity" WHERE id=$1', [
      extraCompany,
    ])
  ).rows[0].tenantId as string;
  await admin.query(
    'INSERT INTO "Activity"(id,"tenantId","legalEntityId",name) VALUES($1,$2,$3,\'Other synthetic activity\')',
    [extraActivity, actualOther, extraCompany],
  );
  try {
    for (const [i, role] of [
      "DB02_LOCAL_EDITOR",
      "DB02_LOCAL_READER",
      "DB02_OTHER_TENANT",
    ].entries()) {
      const email = `db02-${i}-${randomUUID()}@example.invalid`;
      const created = await provisionIdentity(() =>
        auth.auth.api.signUpEmail({
          body: { name: `Synthetic operator ${i}`, email, password },
        }),
      );
      const tenant = i === 2 ? actualOther : scope.tenant,
        entity = i === 2 ? extraCompany : scope.company;
      const mid = randomUUID(),
        sid = randomUUID(),
        roleId = `${role}_${randomUUID()}`;
      await admin.query('INSERT INTO "Role"(id,name) VALUES($1,$1)', [roleId]);
      const allowed =
        i === 0
          ? permissions
              .filter((p) =>
                ["employees", "expenseCategories", "expenseInvoices"].includes(
                  p.module,
                ),
              )
              .map((p) => p.id)
          : [
              "employees.view",
              "expenseCategories.view",
              "expenseInvoices.view",
            ];
      for (const action of [
        ...allowed,
        ...(finance02B1 && i === 0
          ? [
              "finance.approve",
              "finance.pay",
              "finance.cash",
              "finance.bank",
              "suppliers.view",
            ]
          : []),
        "customers.view",
        "finance.accounts",
        "finance.payables",
      ])
        await admin.query(
          'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,$2)',
          [roleId, action],
        );
      await admin.query(
        'INSERT INTO "Membership"(id,"tenantId","userId") VALUES($1,$2,$3)',
        [mid, tenant, created.user.id],
      );
      await admin.query(
        'INSERT INTO "PermissionScope"(id,"tenantId",kind) VALUES($1,$2,\'TENANT\')',
        [sid, tenant],
      );
      await admin.query(
        'INSERT INTO "RoleAssignment"(id,"tenantId","membershipId","roleId","scopeId") VALUES($1,$2,$3,$4,$5)',
        [randomUUID(), tenant, mid, roleId, sid],
      );
      const response = await auth.auth.api.signInEmail({
        body: { email, password },
        asResponse: true,
      });
      assert.equal(response.status, 200);
      const cookie = response.headers
        .getSetCookie()
        .map((x) => x.split(";")[0])
        .join("; ");
      assert.ok(cookie);
      users.push({
        id: created.user.id,
        email,
        headers: new Headers({ cookie, origin: process.env.BETTER_AUTH_URL }),
      });
      void entity;
    }
    checks.push("real-better-auth-provision-signin-three-synthetic-users");
    const s = { legalEntityId: scope.company, activityId: scope.activity };
    const call = async (
      path: string,
      body?: unknown,
      user = 0,
      company = scope.company,
      activity = scope.activity,
    ) => {
      const params = new URLSearchParams({ company, activity });
      return cloudRequest(
        new Request(
          `http://127.0.0.1:3000/api/cloud/workspace/people/${path}${path.includes("?") ? "&" : "?"}${params}`,
          {
            method: body ? "POST" : "GET",
            headers: users[user].headers,
            ...(body ? { body: JSON.stringify(body) } : {}),
          },
        ),
        db,
        auth,
      );
    };
    const accountingCall = async (path: string, body?: unknown) =>
      cloudRequest(
        new Request(
          `http://127.0.0.1:3000/api/cloud/workspace/finance/${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams({ company: scope.company, activity: scope.activity })}`,
          {
            method: body ? "POST" : "GET",
            headers: users[0].headers,
            ...(body ? { body: JSON.stringify(body) } : {}),
          },
        ),
        db,
        auth,
      );
    if (finance02B1) {
      const authCall = async (path: string, body: object) => {
        const response = await authRequest(
          new Request(`http://127.0.0.1:3000/api/auth${path}`, {
            method: "POST",
            headers: {
              cookie: users[0].headers.get("cookie") ?? "",
              origin: users[0].headers.get("origin") ?? "http://127.0.0.1:3000",
              "content-type": "application/json",
            },
            body: JSON.stringify(body),
          }),
          auth,
        );
        const cookies = new Map(
          (users[0].headers.get("cookie") ?? "")
            .split("; ")
            .filter(Boolean)
            .map((cookie) => {
              const separator = cookie.indexOf("=");
              return [cookie.slice(0, separator), cookie.slice(separator + 1)];
            }),
        );
        for (const cookie of response.headers.getSetCookie()) {
          const pair = cookie.split(";")[0];
          const separator = pair.indexOf("=");
          cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
        }
        users[0].headers = new Headers({
          cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join("; "),
          origin: process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:3000",
        });
        return response;
      };
      const enabledResponse = await authCall("/two-factor/enable", { password });
      assert.equal(enabledResponse.status, 200);
      const enabled = await enabledResponse.json();
      const encodedSecret = new URL(enabled.totpURI).searchParams.get("secret");
      assert.ok(encodedSecret);
      const otpSecret = new TextDecoder().decode(base32.decode(encodedSecret));
      const code = () => createOTP(otpSecret).totp();
      assert.equal(
        (await authCall("/two-factor/verify-totp", { code: await code() })).status,
        200,
      );
      assert.equal(
        (await authCall("/step-up", { password, code: await code() })).status,
        200,
      );
      checks.push("b1-real-totp-step-up-for-invoice-approval-and-payment");
      await verifyFinance02B1Close({
        admin,
        call,
        accountingCall,
        authCall,
        totpCode: code,
        password,
        scope,
        userId: users[0].id,
        checks,
      });
    }
    const departmentName = `API synthetic department ${randomUUID()}`;
    const departmentDraft = {
      legalEntityId: scope.company,
      activityId: null,
      requestKey: randomUUID(),
      name: departmentName,
      active: true,
      position: 0,
    };
    let deptResponse = await call("departments", departmentDraft);
    assert.equal(deptResponse.status, 200);
    const apiDepartmentId = (await deptResponse.json()).id as string;
    deptResponse = await call(`departments/${apiDepartmentId}`, {
      version: 1,
      data: {
        ...departmentDraft,
        name: `${departmentName} edited`,
        active: false,
      },
    });
    assert.equal(deptResponse.status, 200);
    deptResponse = await call(`departments/${apiDepartmentId}`, {
      version: 2,
      data: { ...departmentDraft, name: `${departmentName} edited`, active: true },
    });
    assert.equal(deptResponse.status, 200);
    checks.push("actual-department-service-create-edit-reactivate");
    const input = {
      ...s,
      requestKey: randomUUID(),
      name: "Persistent app synthetic employee",
      phone: "",
      email: "",
      departmentId: apiDepartmentId,
      jobTitle: "Synthetic",
      startedOn: "2026-11-01",
      endedOn: null,
      active: true,
    };
    let response = await call("employees", input);
    assert.equal(response.status, 200);
    const { id } = await response.json();
    assert.ok(id);
    response = await call("employees", input);
    assert.equal((await response.json()).id, id);
    checks.push("real-http-handler-create-and-idempotent-replay");
    response = await call(`employees/${id}`);
    let detail = await response.json();
    assert.equal(detail.employee.name, input.name);
    response = await call(`employees/${id}`, {
      version: 1,
      data: { ...input, name: "Persistent app updated" },
    });
    assert.equal(response.status, 200);
    response = await call(`employees/${id}/private`, {
      ...s,
      iban: "TR000000000000000000000002",
      notes: "Synthetic private note",
    });
    assert.equal(response.status, 200);
    response = await call(`employees/${id}/salary`, {
      ...s,
      requestKey: randomUUID(),
      amount: "40000.00",
      currency: "TRY",
      validFrom: "2026-11-01",
      validTo: null,
      paymentDay: 5,
      reason: "Synthetic salary",
    });
    assert.equal(response.status, 200);
    checks.push("real-service-edit-iban-salary-save");
    response = await call(`employees/${id}/status`, {
      ...s,
      version: 2,
      active: false,
    });
    assert.equal(response.status, 200);
    response = await call(`employees/${id}`);
    const inactiveDetail = await response.json();
    assert.equal(inactiveDetail.employee.active, false);
    assert.equal(inactiveDetail.salaries.length, 1);
    response = await call(`employees/${id}/status`, {
      ...s,
      version: 3,
      active: true,
    });
    assert.equal(response.status, 200);
    checks.push("actual-employee-service-deactivate-history-reactivate");
    const atomic = {
      employee: {
        ...input,
        requestKey: randomUUID(),
        name: "Atomic initial details",
      },
      privateData: {
        iban: "TR000000000000000000000004",
        notes: "Synthetic initial",
      },
      salary: {
        amount: "40000.00",
        currency: "TRY",
        validFrom: "2026-11-01",
        validTo: null,
        paymentDay: 5,
        reason: "Synthetic initial salary",
      },
    };
    response = await call("employees", atomic);
    assert.equal(response.status, 200);
    const atomicId = (await response.json()).id;
    response = await call("employees", atomic);
    assert.equal((await response.json()).id, atomicId);
    response = await call(`employees/${atomicId}`);
    const initialDetails = await response.json();
    assert.equal(initialDetails.salaries.length, 1);
    assert.equal(initialDetails.privateData.iban, atomic.privateData.iban);
    checks.push("atomic-employee-private-salary-create-and-replay");
    const beforeFailed = (
      await admin.query('SELECT count(*)::int n FROM "Employee"')
    ).rows[0].n;
    response = await call("employees", {
      ...atomic,
      employee: { ...atomic.employee, requestKey: randomUUID() },
      salary: { ...atomic.salary, amount: "1.001" },
    });
    assert.equal(response.status, 400);
    assert.equal(
      (await admin.query('SELECT count(*)::int n FROM "Employee"')).rows[0].n,
      beforeFailed,
    );
    checks.push("invalid-initial-salary-rolls-back-whole-employee");
    response = await call(`employees/${id}`, undefined, 1);
    detail = await response.json();
    assert.equal(response.status, 200);
    assert.ok(!("privateData" in detail) && !("salaries" in detail));
    checks.push("reader-detail-dto-no-iban-no-salary");
    response = await call("employees", undefined, 0);
    const list = await response.text();
    assert.ok(
      !list.includes("Synthetic private note") &&
        !list.includes("40000") &&
        !list.includes("iban"),
    );
    checks.push("list-no-sensitive-data-even-authorized-editor");
    response = await call(
      `employees/${id}/private`,
      { ...s, iban: "", notes: "" },
      1,
    );
    assert.equal(response.status, 403);
    checks.push("reader-sensitive-write-rejected-before-command");
    response = await call("employees", undefined, 2);
    assert.ok([403, 404].includes(response.status));
    checks.push("other-tenant-request-forbidden");
    response = await call("categories/seed", s);
    assert.equal(response.status, 200);
    response = await call("categories");
    const cats = await response.json();
    assert.ok(cats.rows.length >= 50);
    response = await call("categories/seed", s);
    assert.equal(response.status, 200);
    response = await call("categories");
    assert.equal((await response.json()).rows.length, cats.rows.length);
    checks.push("actual-category-service-seed-idempotent");
    type CategoryFixture = {
      id: string;
      name: string;
      systemKey: string;
      parentId: string | null;
      sensitive: boolean;
      active: boolean;
      position: number;
      version: number;
    };
    const categoryRows = cats.rows as CategoryFixture[];
    assert.equal(
      categoryRows.filter((c) => /^root:[0-7]$/.test(c.systemKey ?? "")).length,
      8,
    );
    const water = categoryRows.find((c) => c.systemKey === "child:0:1"),
      gas = categoryRows.find((c) => c.systemKey === "child:0:2"),
      postingCategory = categoryRows.find(
        (c) =>
          c.systemKey === "child:0:0" && c.active && !c.sensitive,
      ),
      staff = categoryRows.find((c) => c.systemKey === "root:3");
    assert.ok(water && gas && postingCategory && staff);
    const invoiceFixtureKey = randomUUID().slice(0, 8).toUpperCase();
    const waterDraft = {
      ...s,
      requestKey: randomUUID(),
      categoryId: water.id,
      provider: "API synthetic water",
      subscriberNo: "synthetic",
      installationNo: "",
      invoiceNumber: `API-WATER-${invoiceFixtureKey}-202612`,
      serviceYear: 2026,
      serviceMonth: 12,
      issuedOn: "2026-12-01",
      bookedOn: "2026-12-01",
      dueOn: "2026-12-31",
      net: "123.45",
      vat: "24.69",
      gross: "148.14",
      currency: "TRY",
      documentRef: "synthetic water",
      description: "Synthetic utility",
      sourceExpenseId: null,
    };
    response = await call("invoices", waterDraft);
    assert.equal(response.status, 200);
    const waterId = (await response.json()).id;
    response = await call("invoices", {
      ...waterDraft,
      requestKey: randomUUID(),
      categoryId: gas.id,
      provider: "API synthetic gas",
      invoiceNumber: `API-GAS-${invoiceFixtureKey}-202701`,
      serviceYear: 2027,
      serviceMonth: 1,
      issuedOn: "2027-01-01",
      bookedOn: "2027-01-01",
      dueOn: "2027-01-31",
      net: "900.00",
      vat: "180.00",
      gross: "1080.00",
    });
    assert.equal(response.status, 200);
    response = await call("invoices", {
      ...waterDraft,
      requestKey: randomUUID(),
    });
    assert.equal(response.status, 409);
    response = await call("invoices?year=2026&month=12");
    const waterList = (await response.json()).rows as {
      id: string;
      categoryName: string;
      gross: string;
      paid: string | null;
      outstanding: string | null;
    }[];
    assert.equal(waterList.find((x) => x.id === waterId)?.gross, "148.14");
    assert.equal(waterList.find((x) => x.id === waterId)?.paid, null);
    checks.push("actual-water-gas-month-year-decimal-and-duplicate-metadata");
    const categoryData = {
      ...s,
      requestKey: randomUUID(),
      name: "Edited water category",
      parentId: water.parentId,
      sensitive: false,
      position: water.position,
      active: false,
    };
    response = await call(`categories/${water.id}`, {
      version: water.version,
      data: categoryData,
    });
    assert.equal(response.status, 200);
    response = await call("invoices", {
      ...waterDraft,
      requestKey: randomUUID(),
      invoiceNumber: "API-INACTIVE-REJECT",
    });
    assert.equal(response.status, 409);
    response = await call("invoices?year=2026&month=12");
    assert.equal(
      (await response.json()).rows.find((x: { id: string }) => x.id === waterId)
        .categoryName,
      water.name,
    );
    response = await call(`categories/${water.id}`, {
      version: water.version + 1,
      data: { ...categoryData, active: true },
    });
    assert.equal(response.status, 200);
    checks.push("actual-category-edit-deactivate-history-reactivate");
    response = await call(`categories/${water.id}`, {
      version: water.version + 2,
      data: { ...categoryData, active: true, parentId: staff.id },
    });
    assert.equal(response.status, 200);
    response = await call(`categories/${water.id}`, {
      version: water.version + 3,
      data: { ...categoryData, active: true, parentId: water.parentId },
    });
    assert.equal(response.status, 200);
    response = await call("invoices?year=2026&month=12", undefined, 1);
    assert.ok(
      !(await response.json()).rows.some(
        (x: { id: string }) => x.id === waterId,
      ),
    );
    response = await call("categories", undefined, 1);
    const readerCategories = await response.json();
    assert.ok(
      !readerCategories.rows.some((x: { sensitive: boolean }) => x.sensitive),
    );
    response = await call("categories/seed", s);
    assert.equal(response.status, 200);
    response = await call("categories");
    assert.equal(
      (await response.json()).rows.find(
        (x: { id: string }) => x.id === water.id,
      ).name,
      categoryData.name,
    );
    checks.push(
      "current-sensitive-classification-protects-old-invoice-and-seed-keeps-edits",
    );
    response = await call("invoices?year=2026&month=11");
    assert.equal(response.status, 200);
    const invoiceRows = (await response.json()).rows as {
      sourceExpenseId: string | null;
      paid: string | null;
      outstanding: string | null;
      status: string;
    }[];
    const linkedInvoice = invoiceRows.find((x) => x.sourceExpenseId);
    assert.ok(linkedInvoice);
    assert.equal(linkedInvoice.paid, "0.00");
    assert.equal(linkedInvoice.outstanding, "6100.00");
    assert.equal(linkedInvoice.status, "UNPAID");
    checks.push(
      "invoice-current-balance-excludes-december-payment-before-booking-date",
    );
    if (finance02B1) {
      const bookedOn = (
        await admin.query("SELECT CURRENT_DATE::text booked_on")
      ).rows[0].booked_on as string;
      const lifecycleYear = Number(bookedOn.slice(0, 4));
      const lifecycleMonth = Number(bookedOn.slice(5, 7));
      const lifecyclePeriod = `invoices?year=${lifecycleYear}&month=${lifecycleMonth}`;
      const lifecycleDraft = {
        ...waterDraft,
        requestKey: randomUUID(),
        categoryId: postingCategory.id,
        provider: "API B1 lifecycle supplier",
        invoiceNumber: `API-B1-${invoiceFixtureKey}-LIFECYCLE`,
        serviceYear: lifecycleYear,
        serviceMonth: lifecycleMonth,
        issuedOn: bookedOn,
        bookedOn,
        dueOn: bookedOn,
      };
      response = await call("invoices", lifecycleDraft);
      assert.equal(response.status, 200);
      const lifecycleInvoiceId = (await response.json()).id as string;
      const editedInvoice = {
        version: 1,
        data: {
          ...lifecycleDraft,
          categoryId: postingCategory.id,
          requestKey: randomUUID(),
          provider: "API edited water supplier",
          invoiceNumber: `API-WATER-EDITED-${invoiceFixtureKey}`,
          net: "130.00",
          vat: "26.00",
          gross: "156.00",
          bookedOn,
          dueOn: bookedOn,
          description: "Synthetic approved utility invoice",
        },
      };
      response = await call(
        `invoices/${lifecycleInvoiceId}`,
        editedInvoice,
      );
      assert.equal(response.status, 200);
      assert.equal((await response.json()).id, lifecycleInvoiceId);
      response = await call(
        `invoices/${lifecycleInvoiceId}`,
        editedInvoice,
      );
      assert.equal(response.status, 200);
      assert.equal((await response.json()).id, lifecycleInvoiceId);
      response = await call(`invoices/${lifecycleInvoiceId}`, {
        ...editedInvoice,
        version: 1,
        data: { ...editedInvoice.data, requestKey: randomUUID() },
      });
      assert.equal(response.status, 409);
      checks.push("b1-draft-edit-idempotency-and-stale-version-denied");

      response = await call("invoices/suppliers");
      assert.equal(response.status, 200);
      const suppliers = (await response.json()).rows as { id: string }[];
      assert.ok(suppliers.length);
      const approval = {
        legalEntityId: scope.company,
        activityId: scope.activity,
        id: lifecycleInvoiceId,
        version: 2,
        payment: "CREDIT",
        supplierId: suppliers[0].id,
        fundAccountId: null,
      };
      const concurrentApproval = await Promise.all([
        call(`invoices/${lifecycleInvoiceId}/approve`, approval),
        call(`invoices/${lifecycleInvoiceId}/approve`, approval),
      ]);
      const approvalResults = await Promise.all(
        concurrentApproval.map(async (result) => ({
          status: result.status,
          body: await result.json(),
        })),
      );
      assert.deepEqual(
        approvalResults.map((result) => result.status),
        [200, 200],
        JSON.stringify(approvalResults.map((result) => result.body)),
      );
      assert.ok(
        approvalResults.every((result) => result.body.id === lifecycleInvoiceId),
      );
      response = await call(
        `invoices/${lifecycleInvoiceId}/approve`,
        approval,
      );
      assert.equal(response.status, 200);
      response = await call(`invoices/${lifecycleInvoiceId}/approve`, {
        ...approval,
        payment: "BANK",
        supplierId: null,
        fundAccountId: randomUUID(),
      });
      assert.equal(response.status, 409);

      const approved = (
        await admin.query(
          `SELECT i.status,i."sourceExpenseId",x."operationId",x."journalId",o.kind operation_kind
                 ,o."accountId" "accountId"
           FROM "ExpenseInvoice" i
           JOIN "FinanceExpense" x ON x.id=i."sourceExpenseId"
           JOIN "FinanceOperation" o ON o.id=x."operationId"
           WHERE i.id=$1`,
          [lifecycleInvoiceId],
        )
      ).rows[0];
      assert.equal(approved.status, "APPROVED");
      assert.equal(approved.operation_kind, "EXPENSE");
      const snapshot = (
        await admin.query(
          `SELECT "categoryId","categoryRevisionId","categoryName","categoryParentName",sensitive
           FROM "FinanceExpenseCategorySnapshot" WHERE "expenseId"=$1`,
          [approved.sourceExpenseId],
        )
      ).rows[0];
      assert.equal(snapshot.categoryId, postingCategory.id);
      assert.equal(snapshot.categoryName, postingCategory.name);
      assert.equal(snapshot.sensitive, false);
      const expenseLines = (
        await admin.query(
          `SELECT count(*)::int count,coalesce(sum(debit-credit),0)::text delta
           FROM "FinancePosting" WHERE "journalId"=$1`,
          [approved.journalId],
        )
      ).rows[0];
      assert.ok(expenseLines.count >= 2);
      assert.equal(Number(expenseLines.delta), 0);
      const expenseCount = (
        await admin.query(
          `SELECT count(*)::int count FROM "FinanceExpense" WHERE "operationId"=$1`,
          [approved.operationId],
        )
      ).rows[0].count;
      assert.equal(expenseCount, 1);
      checks.push(
        "b1-concurrent-approval-idempotent-single-k4-posting-and-immutable-category-snapshot",
      );

      const accountingOk = async (path: string, body: object) => {
        const result = await accountingCall(path, body);
        const data = await result.json();
        assert.equal(
          result.status,
          200,
          `B1_FINANCE_HANDLER_${result.status}_${data.error ?? ""}`,
        );
        return data;
      };
      const legalEntityId = scope.company;
      const activityId = scope.activity;
      const fund = await accountingOk("funds", {
        legalEntityId,
        activityId,
        kind: "CASH",
        label: "B1 synthetic invoice payment",
      });
      await accountingOk("access", {
        legalEntityId,
        activityId,
        fundAccountId: fund.id,
        userId: users[0].id,
        grant: true,
      });
      const paymentIntent = await accountingOk("intents", {
        legalEntityId,
        activityId,
        kind: "PAY",
        clientKey: randomUUID(),
      });
      const payment = {
        legalEntityId,
        activityId,
        intentId: paymentIntent.id,
        idempotencyKey: randomUUID(),
        currency: "TRY",
        amount: "156.00",
        fee: "0.00",
        bookedOn,
        dueOn: null,
        accountId: approved.accountId as string,
        fundAccountId: fund.id,
        sourceJournalId: approved.journalId as string,
        method: "CASH",
        externalRef: "",
        terminalApproved: false,
        reason: "Synthetic approved invoice payment",
      };
      const concurrentPayments = await Promise.all([
        accountingCall("pay", payment),
        accountingCall("pay", payment),
      ]);
      const paymentResults = await Promise.all(
        concurrentPayments.map(async (result) => ({
          status: result.status,
          body: await result.json(),
        })),
      );
      assert.deepEqual(
        paymentResults.map((result) => result.status),
        [200, 200],
      );
      assert.equal(paymentResults[0].body.id, paymentResults[1].body.id);
      const paymentId = paymentResults[0].body.id as string;
      const allocation = (
        await admin.query(
          `SELECT count(*)::int count,sum(a.amount)::numeric(18,2)::text paid
           FROM "FinanceAllocation" a WHERE a."operationId"=$1`,
          [paymentId],
        )
      ).rows[0];
      assert.deepEqual(allocation, { count: 1, paid: "156.00" });
      const paidLines = (
        await admin.query(
          `SELECT count(*)::int count,coalesce(sum(debit-credit),0)::text delta
           FROM "FinancePosting" WHERE "journalId"=(SELECT "journalId" FROM "FinanceOperation" WHERE id=$1)`,
          [paymentId],
        )
      ).rows[0];
      assert.equal(paidLines.count, 2);
      assert.equal(Number(paidLines.delta), 0);
      response = await call(lifecyclePeriod);
      const paidInvoice = (await response.json()).rows.find(
        (row: { id: string }) => row.id === lifecycleInvoiceId,
      );
      assert.equal(paidInvoice.paid, "156.00");
      assert.equal(paidInvoice.outstanding, "0.00");
      assert.equal(paidInvoice.status, "PAID");
      checks.push(
        "b1-existing-pay-path-allocates-one-canonical-payment-and-zeroes-as-of-balance",
      );

      const paymentJournalId = (
        await admin.query(
          `SELECT "journalId" FROM "FinanceOperation" WHERE id=$1`,
          [paymentId],
        )
      ).rows[0].journalId as string;
      await accountingOk("reversals", {
        legalEntityId,
        activityId,
        journalId: paymentJournalId,
        idempotencyKey: randomUUID(),
        bookedOn,
        reason: "Synthetic invoice payment reversal",
      });
      response = await call(lifecyclePeriod);
      const reversedInvoice = (await response.json()).rows.find(
        (row: { id: string }) => row.id === lifecycleInvoiceId,
      );
      assert.equal(reversedInvoice.paid, "0.00");
      assert.equal(reversedInvoice.outstanding, "156.00");
      assert.equal(reversedInvoice.status, "UNPAID");
      checks.push("b1-pay-reversal-restores-canonical-invoice-balance");
    }
    const samples: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      response = await call("employees");
      assert.equal(response.status, 200);
      await response.json();
      samples.push(performance.now() - start);
    }
    const sorted = [...samples].sort((a, b) => a - b);
    writeFileSync(
      join(target.directory, "service-performance.json"),
      JSON.stringify(
        {
          metric: "actual handler employee list",
          samplesMs: samples,
          count: samples.length,
          meanMs: samples.reduce((a, b) => a + b, 0) / samples.length,
          medianMs: (sorted[4] + sorted[5]) / 2,
          minMs: sorted[0],
          maxMs: sorted[9],
          p95Ms: sorted[9],
          production: false,
          networkHop: false,
          sqlCount: "NOT_MEASURED",
        },
        null,
        2,
      ),
    );
    checks.push("10-real-local-service-list-measurements");
    await db.$disconnect();
    const restarted = createDatabase(connection("pusula_test_runtime"), true);
    response = await cloudRequest(
      new Request(
        `http://127.0.0.1:3000/api/cloud/workspace/people/employees/${id}?company=${scope.company}&activity=${scope.activity}`,
        { headers: users[0].headers },
      ),
      restarted,
      auth,
    );
    assert.equal(response.status, 200);
    assert.equal(
      (await response.json()).employee.name,
      "Persistent app updated",
    );
    await restarted.$disconnect();
    checks.push("new-prisma-client-persistent-read-after-disconnect");
    if (browser)
      checks.push(
        ...(await verifyPeopleBrowser(
          target,
          {
            email: users[0].email,
            readerEmail: users[1].email,
            password,
            secret,
          },
          scope,
        )),
      );
    await auth.auth.api.signOut({ headers: users[0].headers });
    response = await call("employees");
    assert.equal(response.status, 401);
    checks.push("real-signout-old-session-rejected");
  } finally {
    await db.$disconnect();
    await auth.db.$disconnect();
  }
  return checks;
}
