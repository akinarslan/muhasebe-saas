import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import {
  createWriteStream,
  readFileSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, basename } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import type { Client } from "pg";
import { createOTP } from "@better-auth/utils/otp";
import {
  localProcessEnvironment,
  localR2Workspace,
  safeR2Target,
  type LocalR2Target,
} from "./local-r2-setup";
import { checkStatementExport } from "./finance02-a-export-checks";
export async function verifyFinance02ABrowser(
  admin: Client,
  target: LocalR2Target,
  credentials: {
    email: string;
    password: string;
    secret: string;
    otpSecret: string;
    role: string;
  },
  ids: {
    company: string;
    otherCompany: string;
    activity: string;
    customerName: string;
    customer: string;
    supplier: string;
    customerAccount: string;
    supplierAccount: string;
    cash: string;
    bank: string;
    source: string;
    debt: string;
  },
  restartPostgres: () => Promise<void>,
) {
  safeR2Target(target);
  const marker = JSON.parse(
    readFileSync(".data/finance02-a-project.json", "utf8"),
  );
  assert.equal(marker.purpose, "FINANCE02_A_LOOPBACK_ONLY");
  const project = resolve(marker.sourceRoot);
  assert.ok(project.endsWith("muhasebe-saas\\.data\\finance02"));
  const port = await new Promise<number>((accept) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      assert.ok(a && typeof a !== "string");
      s.close(() => accept(a.port));
    });
  });
  const origin = `http://127.0.0.1:${port}`,
    url = (role: string) =>
      `postgresql://${role}:${credentials.password}@127.0.0.1:${target.port}/${target.database}?sslmode=disable`;
  const env: NodeJS.ProcessEnv = {
    ...localProcessEnvironment(),
    NODE_ENV: "development",
    NEXT_TELEMETRY_DISABLED: "1",
    CIRCLE_NODE_TOTAL: "2",
    PUSULA_AUTH_E2E: "1",
    PUSULA_DB02_FIXTURE: basename(target.directory),
    PUSULA_DB02_WORKSPACE: localR2Workspace(),
    PUSULA_HR_LEDGER_FIXTURE: "1",
    PUSULA_HR_LEDGER02_FIXTURE: "1",
    DATABASE_URL: url("pusula_test_runtime"),
    TEST_DATABASE_URL: url("pusula_test_runtime"),
    AUTH_DATABASE_URL: url("pusula_test_auth"),
    AUTH_SECRET: credentials.secret,
    BETTER_AUTH_URL: origin,
    NODE_OPTIONS: `--require="${resolve("scripts/testing/local-network-only.cjs").replaceAll("\\", "/")}" --max-old-space-size=1536`,
  };
  const log = createWriteStream(join(target.directory, "finance02-a-next.log")),
    checks: string[] = [],
    errors: string[] = [],
    views: object[] = [],
    retries: { step: string; error: string }[] = [];
  const screenshots = "reports/screenshots/finance02-a";
  mkdirSync(screenshots, { recursive: true });
  let child: ChildProcess | undefined, browser: Browser | undefined;
  const stop = () => {
    if (child?.pid && child.exitCode === null)
      spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
        timeout: 10000,
      });
    child = undefined;
  };
  const start = async () => {
    const current = spawn(
      process.execPath,
      [
        join(project, "node_modules/next/dist/bin/next"),
        "dev",
        "--webpack",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      {
        cwd: project,
        env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    child = current;
    current.stdout?.pipe(log, { end: false });
    current.stderr?.pipe(log, { end: false });
    for (const until = Date.now() + 180000; Date.now() < until;) {
      if (current.exitCode !== null) throw Error("FIN02A_NEXT_EXITED");
      try {
        if (
          (
            await fetch(`${origin}/login`, {
              signal: AbortSignal.timeout(10000),
            })
          ).ok
        )
          return;
      } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    throw Error("FIN02A_NEXT_TIMEOUT");
  };
  try {
    await start();
    browser = await chromium.launch({
      headless: true,
      executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    });
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
      serviceWorkers: "block",
      acceptDownloads: true,
    });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).hostname === "127.0.0.1"
        ? route.continue()
        : route.abort(),
    );
    let page = await context.newPage();
    const attach = (p: Page) => {
      p.setDefaultTimeout(60000);
      p.setDefaultNavigationTimeout(180000);
      p.on("pageerror", (e) => errors.push(e.message.slice(0, 250)));
      p.on("console", (m) => {
        if (m.type() === "error" && /hydrat|mismatch/i.test(m.text()))
          errors.push(m.text().slice(0, 250));
      });
    };
    attach(page);
    // The 128-view matrix can exhaust a headless renderer. Recycling the page
    // keeps the authenticated context/cookies but starts a fresh renderer.
    const replacePage = async () => {
      await page.close().catch(() => {});
      page = await context.newPage();
      attach(page);
    };
    const detached = (e: unknown) =>
      /Not attached|Target closed|has been closed|crash|detached|ERR_ABORTED|frame was detached/i.test(
        String(e),
      );
    // Reload the current URL; if the renderer detached, recreate the page in the
    // same authenticated context and navigate back to the exact same URL.
    const reload = async () => {
      const current = page.url();
      try {
        await page.reload({ waitUntil: "domcontentloaded" });
      } catch (e) {
        if (!detached(e)) throw e;
        await replacePage();
        await page.goto(current, { waitUntil: "domcontentloaded" });
      }
    };
    await page.goto(`${origin}/login`);
    await page.locator('form[data-client-ready="true"]').waitFor();
    await page.locator("input[name=email]").fill(credentials.email);
    await page.locator("input[name=password]").fill(credentials.password);
    await page.locator("button.login-submit").click();
    await page
      .locator("input[name=code]")
      .fill(await createOTP(credentials.otpSecret).totp());
    await page.locator("button.login-submit").click();
    await page.waitForURL("**/app");
    const scope = async () => {
      const company = page.getByRole("combobox", {
        name: "Şirket",
        exact: true,
      });
      const activity = page.getByRole("combobox", {
        name: "Faaliyet",
        exact: true,
      });
      // Bootstrap can transiently return 503 (Prisma P2028) under the heavy
      // 205-movement fixture. Wait for the option and retry a bounded number
      // of times; a persistent failure still aborts the acceptance.
      for (let attempt = 0; ; attempt++) {
        try {
          await company
            .locator(`option[value="${ids.company}"]`)
            .waitFor({ state: "attached", timeout: 15000 });
          break;
        } catch (e) {
          if (attempt >= 2) throw e;
          retries.push({
            step: "scope-company",
            error: String(e).slice(0, 200),
          });
          await reload();
        }
      }
      await company.selectOption(ids.company);
      await activity
        .locator(`option[value="${ids.activity}"]`)
        .waitFor({ state: "attached", timeout: 30000 });
      await activity.selectOption(ids.activity);
    };
    await scope();
    checks.push("Chrome-real-password-TOTP-login");
    const report = () => page.locator(".finance-report-panel");
    const go = async (view: string) => {
      const target = `${origin}/app#pusula-view=${encodeURIComponent("finance:" + view)}`;
      for (let attempt = 0; ; attempt++) {
        try {
          await page.goto(target, { waitUntil: "domcontentloaded" });
          await reload();
          await scope();
          await report().waitFor();
          return;
        } catch (e) {
          if (!detached(e) || attempt >= 2) throw e;
          retries.push({ step: `go-${view}`, error: String(e).slice(0, 200) });
          await replacePage();
        }
      }
    };
    const apply = async (extra: Record<string, string> = {}) => {
      const form = report().getByRole("form", {
        name: "Cari finans filtreleri",
      });
      await form.locator("input[name=from]").fill("2026-11-01");
      await form.locator("input[name=through]").fill("2026-12-31");
      for (const [name, value] of Object.entries(extra)) {
        const el = form.locator(`[name="${name}"]`);
        if ((await el.evaluate((n) => n.tagName)) === "SELECT")
          await el.selectOption(value);
        else await el.fill(value);
      }
      const response = page.waitForResponse(
        (r) => r.url().includes("/finance/reports/view") && r.status() === 200,
      );
      await form
        .getByRole("button", { name: "Filtreleri uygula", exact: true })
        .click();
      await response;
      await report().locator("table tbody tr").first().waitFor();
    };
    const visualOnly = process.argv.includes("--visual-only");
    if (!visualOnly) {
      await go("receivables");
      await apply({
        segment: "Reklamcı",
        city: "İstanbul",
        district: "Kadıköy",
      });
      assert.ok(
        await report().getByText(ids.customerName, { exact: true }).count(),
      );
      checks.push(
        "Chrome-real-receivables-canonical-segment-city-district-filter",
      );
      await report()
        .getByRole("button", { name: "Cari kart", exact: true })
        .first()
        .click();
      await report()
        .getByRole("heading", { name: "Cari hesap kartı", exact: true })
        .waitFor();
      await report()
        .getByRole("heading", { name: "Cari hesap kartı", exact: true })
        .scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${screenshots}/customer-card.png` });
      checks.push("Chrome-customer-finance-card");
    }
    const stepUp = async () => {
      const panel = page
        .getByRole("region", { name: "Hassas işlem doğrulaması" })
        .first();
      await panel.waitFor();
      if (await panel.locator("input[name=password]").count()) {
        await panel.locator("input[name=password]").fill(credentials.password);
        await panel
          .locator("input[name=code]")
          .fill(await createOTP(credentials.otpSecret).totp());
        await panel
          .getByRole("button", { name: "Yeniden doğrula", exact: true })
          .click();
        await panel.getByText("Kimliğiniz başarıyla doğrulandı").waitFor();
      }
    };
    const economic = async (
      kind: "collect" | "pay",
      source: string,
      party: string,
    ) => {
      await go(kind === "collect" ? "receivables" : "payables");
      await apply();
      await report()
        .getByRole("button", {
          name: kind === "collect" ? "Tahsilat al" : "Ödeme yap",
          exact: true,
        })
        .last()
        .click();
      const form = page.getByRole("form", {
        name: kind === "collect" ? "Tahsilat giriş formu" : "Ödeme giriş formu",
      });
      await form.waitFor();
      await stepUp();
      console.log(`FIN02A_CHROME_${kind}_STEPUP_PASS`);
      await form
        .getByLabel(kind === "collect" ? "Müşteri" : "Tedarikçi", {
          exact: true,
        })
        .selectOption(party);
      console.log(`FIN02A_CHROME_${kind}_PARTY_PASS`);
      await form
        .getByLabel("İlgili açık belge", { exact: true })
        .selectOption(source);
      console.log(`FIN02A_CHROME_${kind}_SOURCE_PASS`);
      await form.getByLabel("Tutar (TL)", { exact: true }).fill("1.000,00");
      await form.locator("input[name=date]").fill("2026-11-28");
      if (kind === "pay")
        await form
          .getByLabel("Ödeme yöntemi", { exact: true })
          .selectOption("BANK");
      await form
        .locator("select[name=fund]")
        .selectOption(kind === "collect" ? ids.cash : ids.bank);
      await form
        .locator("input[name=reason]")
        .fill("FIN02-A Chrome gerçek kısmi işlem");
      await form
        .locator("input[name=reference]")
        .fill("FIN02-A-CHROME-" + kind + "-" + Date.now());
      await page.screenshot({
        path: `${screenshots}/${kind}-confirmation.png`,
      });
      const response = page.waitForResponse(
        (r) =>
          r.url().includes(`/finance/${kind}`) &&
          r.request().method() === "POST",
      );
      await form
        .getByRole("button", {
          name: kind === "collect" ? "Tahsilatı kaydet" : "Ödemeyi kaydet",
          exact: true,
        })
        .click();
      assert.equal((await response).status(), 200);
      await page.getByText(/İşlem sunucuda kaydedildi.*Referans:/).waitFor();
      await page
        .getByLabel("Güncel kaynak kalanı", { exact: true })
        .filter({ hasText: "4.000,00 TL" })
        .waitFor();
      checks.push(`Chrome-real-partial-${kind}-5000-minus1000-leaves4000`);
    };
    if (!visualOnly) {
      await economic("collect", ids.source, ids.customer);
      await economic("pay", ids.debt, ids.supplier);
      await go("payables");
      await apply();
      await report()
        .getByRole("button", { name: "Cari kart", exact: true })
        .first()
        .click();
      await report()
        .getByRole("heading", { name: "Cari hesap kartı", exact: true })
        .waitFor();
      checks.push("Chrome-supplier-finance-card");
      await go("statement");
      await apply({ account: ids.customerAccount });
      await report()
        .getByText(/Kapanış:/)
        .waitFor();
      await report()
        .getByRole("button", { name: "Sonraki sayfa", exact: true })
        .click();
      await report()
        .getByText(/Sayfa 2/)
        .waitFor();
      checks.push("Chrome-historical-statement-pagination");
      await stepUp();
      for (const format of ["PDF", "XLSX", "CSV"]) {
        const download = page.waitForEvent("download");
        await report()
          .getByRole("button", { name: format + " indir", exact: true })
          .click();
        const file = await download;
        assert.equal(await file.failure(), null);
        await file.saveAs(
          `reports/samples/finance02-a/chrome-statement.${format.toLowerCase()}`,
        );
      }
      const [ledger] = (
        await admin.query(
          `SELECT coalesce(sum(p.debit-p.credit) FILTER(WHERE j."bookedOn"<'2026-11-01'),0)::text opening,coalesce(sum(p.debit-p.credit),0)::text closing,
      coalesce(sum(p.debit) FILTER(WHERE j."bookedOn">='2026-11-01'),0)::text debit,coalesce(sum(p.credit) FILTER(WHERE j."bookedOn">='2026-11-01'),0)::text credit,
      count(*) FILTER(WHERE j."bookedOn">='2026-11-01')::int total FROM "FinancePosting" p JOIN "FinanceJournal" j ON j.id=p."journalId" WHERE p."accountId"=$1 AND j."bookedOn"<='2026-12-31'`,
          [ids.customerAccount],
        )
      ).rows;
      const api = await page.request.get(
        `${origin}/api/cloud/workspace/finance/reports/view?${new URLSearchParams({ company: ids.company, activity: ids.activity, report: "statement", party: "CUSTOMER", account: ids.customerAccount, from: "2026-11-01", through: "2026-12-31" })}`,
      );
      assert.equal(api.status(), 200);
      const dto = await api.json();
      assert.equal(Number(dto.closing), Number(ledger.closing));
      assert.equal(dto.total, ledger.total);
      for (const format of ["pdf", "xlsx", "csv"])
        await checkStatementExport(
          format,
          readFileSync(
            `reports/samples/finance02-a/chrome-statement.${format}`,
          ),
          { ...ledger, party: "CUSTOMER" },
        );
      checks.push(
        "Chrome-UI-API-PDF-XLSX-CSV-independent-posting-reconciliation",
      );
      await page.getByTitle("Cari PDF önizleme", { exact: true }).waitFor();
      await page.screenshot({ path: `${screenshots}/pdf-preview.png` });
      checks.push("Chrome-PDF-XLSX-CSV-real-downloads");
      // Revoke on the real server, then retry using the visible UI and existing session.
      await admin.query(
        'DELETE FROM "RolePermission" WHERE "roleId"=$1 AND "permissionId"=\'reports.export\'',
        [credentials.role],
      );
      const denied = page.waitForResponse(
        (r) =>
          r.url().includes("/finance/reports/download") && r.status() === 403,
      );
      await report()
        .getByRole("button", { name: "CSV indir", exact: true })
        .click();
      await denied;
      await report().getByRole("alert").waitFor();
      await admin.query(
        'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,\'reports.export\')',
        [credentials.role],
      );
      checks.push("Chrome-export-revoke-old-session-denied");
      await admin.query(
        'DELETE FROM "RolePermission" WHERE "roleId"=$1 AND "permissionId"=\'finance.pay\'',
        [credentials.role],
      );
      const forbidden = await page.request.post(
        `${origin}/api/cloud/workspace/finance/pay`,
        { data: { legalEntityId: ids.company, activityId: ids.activity } },
      );
      assert.equal(forbidden.status(), 403);
      await admin.query(
        'INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,\'finance.pay\')',
        [credentials.role],
      );
      checks.push("Chrome-session-unauthorized-economic-request-denied");
      await go("collect");
      await apply();
      checks.push("Chrome-collection-history");
      await go("pay");
      await apply();
      checks.push("Chrome-payment-history");
      await go("payables");
      await report()
        .getByRole("button", { name: "Borç belgesi kaydet", exact: true })
        .click();
      await page
        .getByText("Onaylı tedarikçi borç belgesi oluştur", { exact: true })
        .click();
      await stepUp();
      const debtForm = page.getByRole("form", { name: "Borç belgesi formu" });
      await debtForm
        .locator("select[name=supplier]")
        .selectOption(ids.supplier);
      await debtForm.locator("input[name=amount]").fill("9.876.543.210,99");
      await debtForm.locator("input[name=date]").fill("2026-11-28");
      await debtForm.locator("input[name=due]").fill("2026-12-31");
      await debtForm
        .locator("input[name=reference]")
        .fill("FIN02-A-UZUN-TUTAR-" + Date.now());
      const debtResponse = page.waitForResponse(
        (r) =>
          r.url().includes("/finance/debt") && r.request().method() === "POST",
      );
      await debtForm
        .getByRole("button", { name: "Onaylayarak borç kaydet", exact: true })
        .click();
      assert.equal((await debtResponse).status(), 200);
      checks.push("Chrome-real-DEBT-large-9876543210.99-for-visual-acceptance");
      // Synthetic fixture metadata only; all financial records above use canonical commands.
      await admin.query('UPDATE "LegalEntity" SET name=$1 WHERE id=$2', [
        "PUSULA Uzun Unvanlı Reklam Üretim ve Kurumsal İletişim Hizmetleri Kabul Şirketi",
        ids.company,
      ]);
    }
    if(!process.argv.includes("--functional-only")) {
    for (const view of [
      "receivables",
      "payables",
      "statement",
      "collect",
      "pay",
      "card",
      "collect-form",
      "pay-form",
    ])
      for (const [width, height] of [
        [1366, 768],
        [1920, 1080],
        [2560, 1440],
        [390, 844],
      ])
        for (const theme of ["light", "dark"])
          for (const large of [false, true]) {
            await page.setViewportSize({ width, height });
            await page.evaluate(
              ({ theme, large }) => {
                localStorage.setItem(
                  "pusula.appearance.v1",
                  JSON.stringify({
                    version: 1,
                    fontSize: large ? 20 : 16,
                    scale: large ? 150 : 100,
                    density: "normal",
                    theme,
                  }),
                );
              },
              { theme, large },
            );
            await go(
              view === "card" || view === "collect-form"
                ? "receivables"
                : view === "pay-form"
                  ? "payables"
                  : view,
            );
            await apply(
              view === "statement" ? { account: ids.customerAccount } : {},
            );
            if (view === "card") {
              await report()
                .getByRole("button", { name: "Cari kart", exact: true })
                .first()
                .click();
              await report()
                .getByRole("heading", { name: "Cari hesap kartı", exact: true })
                .waitFor();
            }
            if (view.endsWith("-form")) {
              const collect = view === "collect-form";
              await report()
                .getByRole("button", {
                  name: collect ? "Tahsilat al" : "Ödeme yap",
                  exact: true,
                })
                .last()
                .click();
              const form = page.getByRole("form", {
                name: collect ? "Tahsilat giriş formu" : "Ödeme giriş formu",
              });
              await form.waitFor();
              await form
                .getByLabel(collect ? "Müşteri" : "Tedarikçi", { exact: true })
                .selectOption(collect ? ids.customer : ids.supplier);
              await form
                .getByLabel("İlgili açık belge", { exact: true })
                .selectOption(collect ? ids.source : ids.debt);
              await form
                .getByLabel("Tutar (TL)", { exact: true })
                .fill("1.000,00");
            }
            const name = `${view}-${width}-${theme}-${large ? "large" : "normal"}`;
            if (!view.endsWith("-form"))
              await report().locator("h4").scrollIntoViewIfNeeded();
            await page.screenshot({ path: `${screenshots}/${name}.png` });
            const overflow = await page.evaluate(() => ({
              page:
                document.documentElement.scrollWidth > window.innerWidth + 2,
              elements: [...document.querySelectorAll("body *")]
                .filter((el) => {
                  const b = el.getBoundingClientRect();
                  return (
                    b.width > 0 &&
                    b.right > innerWidth + 2 &&
                    !el.closest(".table-scroll,.finance-table-wrap,.sidebar")
                  );
                })
                .slice(0, 20)
                .map((el) => ({
                  tag: el.tagName,
                  class: el.className,
                  right: el.getBoundingClientRect().right,
                  width: el.getBoundingClientRect().width,
                })),
            }));
            if (overflow.page)
              writeFileSync(
                "reports/PUSULA_FINANCE02_A_OVERFLOW_20261128.json",
                JSON.stringify({ name, ...overflow }, null, 2),
              );
            assert.equal(overflow.page, false, `PAGE_OVERFLOW_${name}`);
            views.push({
              name,
              width,
              height,
              theme,
              font: large ? 20 : 16,
              scale: large ? 150 : 100,
            });
          }
    checks.push(
      "Chrome-128-responsive-report-card-form-views-four-resolutions-themes-fonts",
    );
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.evaluate(() => localStorage.removeItem("pusula.appearance.v1"));
    await go("receivables");
    await apply();
    await page
      .getByRole("combobox", { name: "Şirket", exact: true })
      .selectOption(ids.otherCompany);
    await page.waitForTimeout(500);
    assert.equal(
      await page.getByText(ids.customerName, { exact: true }).count(),
      0,
    );
    checks.push("Chrome-company-switch-clears-sensitive-report");
    await go("receivables");
    await apply();
    assert.equal(
      await page.locator(".nav-group-toggle[aria-expanded=false]").count(),
      5,
    );
    checks.push("Chrome-reload-keeps-active-view-and-five-groups-collapsed");
    // Fresh renderer for the restart checks; same authenticated context/cookies.
    await replacePage();
    await page.goto(
      `${origin}/app#pusula-view=${encodeURIComponent("finance:receivables")}`,
      { waitUntil: "domcontentloaded" },
    );
    await restartPostgres();
    await reload();
    await scope();
    await apply();
    checks.push("Chrome-real-PostgreSQL-restart-persistence");
    stop();
    await start();
    await reload();
    await scope();
    await apply();
    checks.push("Chrome-real-Next-process-restart-persistence");
    assert.equal(errors.length, 0);
    writeFileSync(
      "reports/PUSULA_FINANCE02_A_BROWSER_20261128.json",
      JSON.stringify(
        {
          status: "PASS",
          checks,
          views,
          errors,
          retries,
          realChrome: true,
          authBypass: false,
          visualOnly,
          functionalOnly:process.argv.includes("--functional-only"),
        },
        null,
        2,
      ),
    );
    return checks;
  } catch (e) {
    await browser
      ?.contexts()[0]
      ?.pages()[0]
      ?.screenshot({ path: `${screenshots}/failure.png`, fullPage: true })
      .catch(() => {});
    writeFileSync(
      "reports/PUSULA_FINANCE02_A_BROWSER_20261128.json",
      JSON.stringify(
        {
          status: "FAIL",
          checks,
          views,
          errors,
          retries,
          error: e instanceof Error ? e.message : "UNKNOWN",
        },
        null,
        2,
      ),
    );
    throw e;
  } finally {
    await browser?.close();
    stop();
    log.end();
  }
}
