import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync, crc32 } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import type { Client } from "pg";
import type { PrismaClient } from "../../src/generated/prisma/client";
import type { EmployeeFinanceCommand } from "../../src/lib/employee-finance-contracts";
import type { LocalR2Target } from "./local-r2-setup";
import { pdfText } from "../../tests/helpers/pdf-text";
import { personnelReportingRequest } from "../../src/server/cloud/business/personnel-reporting";
import { createHrProfile, verifyHr02Security, type HrSecurityProfile } from "./verify-hr02-security";
import { permissions } from "../../src/lib/auth/catalog";
export type HrReportingFixture = {
  admin: Client;
  target: LocalR2Target;
  db: PrismaClient;
  auth: ReturnType<typeof import("../../src/server/auth/core").createAuth>;
  tenant: string;
  company: string;
  activity: string;
  userId: string;
  role: string;
  membership: string;
  scopeId: string;
  cash: string;
  bank: string;
  category: string;
  password: string;
  secret: string;
  email: string;
  otpSecret: string;
  headers: () => Headers;
  authCall: (path: string, body: object) => Promise<Response>;
  call: (
    path: string,
    body?: object,
    extra?: Record<string, string>,
  ) => Promise<Response>;
  employee: (name: string) => Promise<string>;
  command: (
    action: EmployeeFinanceCommand["action"],
    amount: string,
    extra?: Partial<EmployeeFinanceCommand>,
  ) => Promise<string>;
  payload: (
    action: EmployeeFinanceCommand["action"],
    amount: string,
    extra?: Partial<EmployeeFinanceCommand>,
  ) => EmployeeFinanceCommand;
  sql: (
    text: string,
    values?: unknown[],
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
};
export function readPersonnelWorkbook(bytes: Buffer) {
  const files: Record<string, string> = {};
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const size = bytes.readUInt32LE(offset + 18),
      plainSize = bytes.readUInt32LE(offset + 22),
      nameLength = bytes.readUInt16LE(offset + 26),
      extra = bytes.readUInt16LE(offset + 28),
      name = bytes
        .subarray(offset + 30, offset + 30 + nameLength)
        .toString("utf8"),
      start = offset + 30 + nameLength + extra;
    const content = inflateRawSync(bytes.subarray(start, start + size));
    assert.equal(content.length, plainSize);
    assert.equal(crc32(content), bytes.readUInt32LE(offset + 14));
    files[name] = content.toString("utf8");
    offset = start + size;
  }
  assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
  assert.ok(files["xl/workbook.xml"]);
  assert.ok(!Object.values(files).some((text) => /<f[\s>]/.test(text)));
  return files;
}
export async function verifyHrReporting(f: HrReportingFixture) {
  if (process.argv.includes('--hr02-browser-smoke')) {
    assert.ok(process.argv.includes('--hr02-development-reentry') && process.argv.includes('--hr02-browser'),'BROWSER_SMOKE_REENTRY_ONLY');
    const all=permissions.map(p=>p.id);
    const noExport=await createHrProfile(f,'Chrome smoke export yok',all.filter(p=>p!=='employeeFinance.reports.export'));
    const denied=await createHrProfile(f,'Chrome smoke DENY',all);
    try {
      await f.admin.query('INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,\'payroll.view\',\'DENY\',$4)',[randomUUID(),f.tenant,denied.profile.membership,denied.profile.scopeId]);
      return ['BROWSER_SMOKE_ONLY_NOT_FULL_REPORTING_ACCEPTANCE',...await runHr02Chrome(f,{noExport:noExport.profile,denied:denied.profile})];
    } finally {await noExport.close();await denied.close();}
  }
  const checks: string[] = [];
  const base = {
    company: f.company,
    activity: f.activity,
    year: "2026",
    month: "11",
    from: "2026-11-01",
    through: "2026-11-30",
  };
  const ok = async (response: Response) => {
    const data = await response.json();
    assert.equal(
      response.status,
      200,
      `HR02_${response.status}_${data.error ?? ""}`,
    );
    return data;
  };
  const get = (
    report: string,
    employee: string,
    extra: Record<string, string> = {},
  ) =>
    f
      .call(
        `employee-finance/${report === "annual" ? "annual" : report === "periods" || report === "salary" ? "periods" : "statement"}`,
        undefined,
        { ...base, report, employee, ...extra },
      )
      .then(async (response) => {
        if (response.status === 503) {
          try {
            await personnelReportingRequest(
              f.headers(),
              [
                "employee-finance",
                report === "annual"
                  ? "annual"
                  : report === "periods" || report === "salary"
                    ? "periods"
                    : "statement",
              ],
              "GET",
              undefined,
              new URLSearchParams({ ...base, report, employee, ...extra }),
              f.db,
              f.auth,
            );
          } catch (error) {
            const meta =
              error && typeof error === "object" && "meta" in error
                ? error.meta
                : null;
            writeFileSync(
              join(f.target.directory, "hr02-read-diagnostic.json"),
              JSON.stringify({ meta }, null, 2),
            );
          }
        }
        return ok(response);
      });
  const eA = await f.employee("HR02 Çağrı Işık Maaş A");
  const salaryA = await f.command("ACCRUE", "40000", {
    employeeId: eA,
    year: 2026,
    month: 11,
    bookedOn: "2026-11-25",
    dueOn: "2026-11-30",
  });
  await f.command("BONUS", "3000", {
    employeeId: eA,
    targetId: salaryA,
    bookedOn: "2026-11-25",
  });
  await f.command("OVERTIME", "2000", {
    employeeId: eA,
    targetId: salaryA,
    bookedOn: "2026-11-25",
    quantity: "10",
    unitRate: "200",
  });
  const advanceA = await f.command("ADVANCE", "10000", {
    employeeId: eA,
    fundAccountId: f.cash,
    bookedOn: "2026-11-24",
  });
  const offsetA = await f.command("OFFSET", "10000", {
    employeeId: eA,
    targetId: salaryA,
    secondaryId: advanceA,
    bookedOn: "2026-11-26",
  });
  const paidA = await f.command("PAY", "20000", {
    employeeId: eA,
    targetId: salaryA,
    fundAccountId: f.bank,
    bookedOn: "2026-11-30",
  });
  const periodA = await get("periods", eA);
  assert.equal(periodA.periods.length, 1);
  assert.deepEqual(
    Object.fromEntries(
      ["netAccrual", "offset", "paid", "remaining"].map((key) => [
        key,
        periodA.periods[0][key],
      ]),
    ),
    {
      netAccrual: "45000.00",
      offset: "10000.00",
      paid: "20000.00",
      remaining: "15000.00",
    },
  );
  const canonical = (
    await f.admin.query(
      `SELECT sum(p.credit-p.debit)::text balance FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE a."employeeId"=$1 AND a.kind='HR_SALARY_DUE' AND j."bookedOn"<='2026-11-30'`,
      [eA],
    )
  ).rows[0].balance;
  assert.equal(canonical, "15000.00");
  checks.push(
    "real-period-A-45000-accrual-10000-offset-20000-pay-15000-canonical",
  );
  const eB = await f.employee("HR02 Dönem Geçişi B");
  const salaryB = await f.command("ACCRUE", "40000", {
    employeeId: eB,
    year: 2026,
    month: 11,
    bookedOn: "2026-11-25",
  });
  await f.command("PAY", "15000", {
    employeeId: eB,
    targetId: salaryB,
    fundAccountId: f.cash,
    bookedOn: "2026-11-30",
  });
  await f.command("PAY", "25000", {
    employeeId: eB,
    targetId: salaryB,
    fundAccountId: f.bank,
    bookedOn: "2026-12-05",
  });
  assert.equal((await get("periods", eB)).periods[0].remaining, "25000.00");
  assert.equal(
    (await get("periods", eB, { through: "2026-12-05" })).periods[0].remaining,
    "0.00",
  );
  const annualB = await get("annual", eB, { through: "2026-12-31" });
  assert.equal(annualB.annual.rows[10].HR_SALARY_DUE, "25000.00");
  assert.equal(annualB.annual.rows[11].HR_SALARY_DUE, "0.00");
  assert.equal(annualB.annual.rows[10].payrollCash, "15000.00");
  assert.equal(annualB.annual.rows[11].payrollCash, "25000.00");
  assert.equal(annualB.annual.total.expense, "40000.00");
  checks.push(
    "real-period-B-Nov-close-25000-Dec-close-zero-expense-and-cash-separated",
  );
  const eC = await f.employee("HR02 İş Parası C");
  const work = await f.command("WORK", "2000", {
    employeeId: eC,
    fundAccountId: f.cash,
    bookedOn: "2026-11-25",
  });
  await f.command("SPEND", "1650", {
    employeeId: eC,
    targetId: work,
    categoryId: f.category,
    bookedOn: "2026-11-26",
  });
  const returned = await f.command("WORK_RETURN", "350", {
    employeeId: eC,
    targetId: work,
    fundAccountId: f.cash,
    bookedOn: "2026-11-27",
  });
  const workReport = await get("work", eC);
  assert.equal(workReport.statement.closing.HR_WORK, "0.00");
  const annualC = await get("annual", eC, { through: "2026-12-31" });
  assert.equal(annualC.annual.total.expense, "1650.00");
  assert.equal(annualC.annual.total.netCash, "1650.00");
  checks.push("real-period-C-work-2000-spend1650-return350");
  const eD = await f.employee("HR02 Kısmi Avans D");
  const salaryD = await f.command("ACCRUE", "40000", {
    employeeId: eD,
    year: 2026,
    month: 11,
    bookedOn: "2026-11-25",
  });
  const advanceD = await f.command("ADVANCE", "10000", {
    employeeId: eD,
    fundAccountId: f.cash,
    bookedOn: "2026-11-25",
  });
  await f.command("OFFSET", "6000", {
    employeeId: eD,
    targetId: salaryD,
    secondaryId: advanceD,
    bookedOn: "2026-11-26",
  });
  assert.equal(
    (await get("advance", eD)).statement.closing.HR_ADVANCE,
    "4000.00",
  );
  checks.push("real-period-D-partial-offset-open-advance4000");
  const eE = await f.employee("HR02 Masraf E");
  const claim = await f.command("REIMBURSE", "750", {
    employeeId: eE,
    categoryId: f.category,
    bookedOn: "2026-11-25",
  });
  const claimPaid = await f.command("REIMBURSE_PAY", "300", {
    employeeId: eE,
    targetId: claim,
    fundAccountId: f.cash,
    bookedOn: "2026-11-26",
  });
  assert.equal(
    (await get("reimbursement", eE)).statement.closing.HR_REIMBURSE,
    "450.00",
  );
  assert.equal(
    (await get("annual", eE, { through: "2026-12-31" })).annual.total.expense,
    "750.00",
  );
  checks.push("real-period-E-own-expense750-payment300-due450");
  await f.command("REVERSE", "20000", {
    employeeId: eA,
    targetId: paidA,
    bookedOn: "2026-12-06",
  });
  await f.command("REVERSE", "10000", {
    employeeId: eA,
    targetId: offsetA,
    bookedOn: "2026-12-06",
  });
  await f.command("REVERSE", "300", {
    employeeId: eE,
    targetId: claimPaid,
    bookedOn: "2026-12-06",
  });
  await f.command("REVERSE", "350", {
    employeeId: eC,
    targetId: returned,
    bookedOn: "2026-12-06",
  });
  assert.equal((await get("periods", eA)).periods[0].remaining, "15000.00");
  assert.equal(
    (await get("periods", eA, { through: "2026-12-06" })).periods[0].remaining,
    "45000.00",
  );
  assert.equal(
    (await get("reimbursement", eE, { through: "2026-12-06" })).statement
      .closing.HR_REIMBURSE,
    "750.00",
  );
  assert.equal(
    (await get("work", eC, { through: "2026-12-06" })).statement.closing
      .HR_WORK,
    "350.00",
  );
  checks.push(
    "real-period-F-four-independent-reversals-do-not-rewrite-November",
  );
  const eG = await f.employee("HR02 Sayfalı Ekstre G");
  const salaryG = await f.command("ACCRUE", "40000", {
    employeeId: eG,
    year: 2026,
    month: 11,
    bookedOn: "2026-11-01",
  });
  for (let i = 0; i < 55; i++)
    await f.command("PAY", "10", {
      employeeId: eG,
      targetId: salaryG,
      fundAccountId: f.cash,
      bookedOn: "2026-11-02",
    });
  const page2 = await get("statement", eG, {
    account: "HR_SALARY_DUE",
    page: "1",
    kind: "PAY",
  });
  assert.equal(page2.statement.pageOpening.HR_SALARY_DUE, "39750.00");
  assert.equal(page2.statement.rows[0].balance, "39740.00");
  assert.equal(page2.statement.closing.HR_SALARY_DUE, "39450.00");
  assert.equal(page2.statement.rows.length, 25);
  assert.ok(
    page2.document.sheets.every(
      (sheet: { rows: unknown[] }) => sheet.rows.length <= 25,
    ),
  );
  checks.push(
    "real-period-G-paged-statement-opening-running-closing-before-display-filter",
  );
  const exportDirectory = join(f.target.directory, "hr02-exports");
  mkdirSync(exportDirectory, { recursive: true });
  for (const format of ["pdf", "xlsx", "csv"]) {
    const response = await f.call("employee-finance/download", undefined, {
      ...base,
      employee: eA,
      report: "periods",
      format,
    });
    assert.equal(response.status, 200, `EXPORT_${format}_${response.status}`);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const bytes = Buffer.from(await response.arrayBuffer());
    writeFileSync(join(exportDirectory, `salary-period.${format}`), bytes);
    if (format === "pdf") {
      const parsed = await PDFDocument.load(bytes);
      assert.ok(parsed.getPageCount() >= 2);
      const text = (await pdfText(bytes)).text.replace(/\s/g, "");
      assert.ok(text.includes("15.000,00"));
      assert.ok(text.includes("ÇağrıIşık"));
    }
    if (format === "xlsx") {
      const files = readPersonnelWorkbook(bytes);
      assert.ok(files["xl/worksheets/sheet1.xml"].includes("<v>15000.00</v>"));
      assert.ok(files["xl/worksheets/sheet1.xml"].includes("<v>10000.00</v>"));
      assert.ok(files["xl/worksheets/sheet1.xml"].includes("<v>20000.00</v>"));
    }
    checks.push(
      `actual-${format}-server-export-matches-period-and-canonical-ledger`,
    );
  }
  const noExportId = randomUUID();
  await f.admin.query(
    `INSERT INTO "UserPermissionOverride"(id,"tenantId","membershipId","permissionId",effect,"scopeId") VALUES($1,$2,$3,'employeeFinance.reports.export','DENY',$4)`,
    [noExportId, f.tenant, f.membership, f.scopeId],
  );
  try {
    assert.equal(
      (
        await f.call("employee-finance/periods", undefined, {
          ...base,
          employee: eA,
          report: "periods",
        })
      ).status,
      200,
    );
    for (const format of ["pdf", "xlsx", "csv"])
      assert.equal(
        (
          await f.call("employee-finance/download", undefined, {
            ...base,
            employee: eA,
            report: "periods",
            format,
          })
        ).status,
        403,
      );
  } finally {
    await f.admin.query('DELETE FROM "UserPermissionOverride" WHERE id=$1', [
      noExportId,
    ]);
  }
  checks.push("fresh-export-DENY-preserves-view-but-blocks-pdf-xlsx-csv");
  writeFileSync(
    join(f.target.directory, "hr02-economic-checks.json"),
    JSON.stringify(
      {
        checks,
        scenarioEmployees: { A: eA, B: eB, C: eC, D: eD, E: eE, G: eG },
        noLiveData: true,
      },
      null,
      2,
    ),
  );
  const extraEmployee=await f.employee('HR02 Ek Kazanç Kabulü');
  const extraRoot=await f.command('ACCRUE','40000',{employeeId:extraEmployee,year:2026,month:11,bookedOn:'2026-11-25'});
  for(const earningClass of ['GRATUITY','OTHER','ADJUST_UP'] as const)await f.command('EXTRA','100',{employeeId:extraEmployee,targetId:extraRoot,earningClass,bookedOn:'2026-11-26'});
  const extras=await get('periods',extraEmployee);
  for(const key of ['gratuity','other','adjustmentUp'])assert.equal(extras.periods[0][key],'100.00');
  const extraAdvance=await f.command('ADVANCE','10',{employeeId:extraEmployee,fundAccountId:f.cash,bookedOn:'2026-11-26'});
  await f.command('ADVANCE_RETURN','10',{employeeId:extraEmployee,targetId:extraAdvance,fundAccountId:f.cash,bookedOn:'2026-11-27'});
  checks.push('real-distinct-gratuity-other-positive-adjustment-and-advance-return');
  console.log('HR02_REPORT_AND_EXPORT_RECONCILIATION_PASS');
  const security = await verifyHr02Security(f, eA);
  checks.push(...security.checks);
  console.log('HR02_SECURITY_MATRIX_PASS');
  const role = (
    await f.admin.query(
      "SELECT rolcanlogin,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='pusula_hr_report_executor'",
    )
  ).rows[0];
  assert.ok(role && Object.values(role).every((value) => value === false));
  const membership = (
    await f.admin.query(
      "SELECT pg_has_role('pusula_test_runtime','pusula_hr_report_executor','MEMBER') runtime_member,pg_has_role('fixture_migrator','pusula_hr_executor','MEMBER') migration_member",
    )
  ).rows[0];
  assert.equal(membership.runtime_member, false);
  assert.equal(membership.migration_member, false);
  const grants = (
    await f.admin.query(
      "SELECT table_name,privilege_type FROM information_schema.role_table_grants WHERE grantee='pusula_hr_report_executor'",
    )
  ).rows;
  assert.ok(
    grants.length > 0 && grants.every((row) => row.privilege_type === "SELECT"),
  );
  writeFileSync(
    join(f.target.directory, "hr02-security-catalog.json"),
    JSON.stringify({ role, membership, grants }, null, 2),
  );
  checks.push(
    "M020-report-executor-NOLOGIN-NOBYPASS-SELECT-only-no-runtime-or-migrator-membership",
  );
  const { verifyHr02Performance } = await import("./verify-hr02-performance");
  checks.push(...(await verifyHr02Performance(f, eA)));
  console.log('HR02_REPORT_PERFORMANCE_SAMPLES_PASS');
  if (process.argv.includes("--hr02-browser") && process.env.PUSULA_HR02_BROWSER_SCENARIO!=='off') {
    checks.push(...await runHr02Chrome(f,security.profiles));
  }
  return checks;
}

async function runHr02Chrome(f:HrReportingFixture,profiles:{noExport:HrSecurityProfile;denied:HrSecurityProfile}) {
    const { verifyHrBrowser } = await import("./verify-hr-browser");
    const browserEmployee=await f.employee('HR02 Chrome Türkçe Personel');
    const browserAdvance=await f.command('ADVANCE','10000',{employeeId:browserEmployee,fundAccountId:f.cash,bookedOn:'2026-11-24'});
    return await verifyHrBrowser(
        f.target,
        {
          email: f.email,
          password: f.password,
          secret: f.secret,
          otpSecret: f.otpSecret,
        },
        {
          company: f.company,
          activity: f.activity,
          employee: browserEmployee,
          cash: f.cash,
          category: f.category,
        },
        {fixture:f,profiles,advance:browserAdvance},
      );
}
