import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { chromium, type Browser } from "@playwright/test";
import {
  localProcessEnvironment,
  localR2Workspace,
  type LocalR2Target,
} from "./local-r2-setup";

export async function verifyPeopleBrowser(
  target: LocalR2Target,
  credentials: {
    email: string;
    readerEmail: string;
    password: string;
    secret: string;
  },
  ids: { company: string; activity: string; otherCompany: string },
) {
  const hr02=process.argv.includes('--hr-ledger02');
  const project = (process.argv.includes("--hr-ledger") || hr02)
    ? resolve(localR2Workspace(), "release/project")
    : resolve(".data/db02-release/project");
  const screenshotDirectory = hr02 ? "reports/screenshots/hr-ledger02-db02" : process.argv.includes("--hr-ledger")
    ? "reports/screenshots/hr-ledger01-db02"
    : "reports/screenshots";
  mkdirSync(screenshotDirectory, { recursive: true });
  assert.ok(
    existsSync(join(project, "src/components/people-panel.tsx")),
    "PREPARE_SAFE_STAGE_FIRST",
  );
  assert.ok(
    !existsSync(join(project, ".env")) &&
      !existsSync(join(project, ".env.local")),
    "ENV_FILES_FORBIDDEN",
  );
  const port = await new Promise<number>((accept) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      assert.ok(a && typeof a !== "string");
      s.close(() => accept(a.port));
    });
  });
  const origin = `http://127.0.0.1:${port}`;
  const url = (role: string) =>
    `postgresql://${role}:${credentials.password}@127.0.0.1:${target.port}/${target.database}?sslmode=disable`;
  const env: NodeJS.ProcessEnv = {
    ...localProcessEnvironment(),
    NODE_ENV: "development",
    CIRCLE_NODE_TOTAL: "2",
    PUSULA_AUTH_E2E: "1",
    PUSULA_DB02_FIXTURE: basename(target.directory),
    PUSULA_DB02_WORKSPACE: localR2Workspace(),
    DATABASE_URL: url("pusula_test_runtime"),
    TEST_DATABASE_URL: url("pusula_test_runtime"),
    AUTH_DATABASE_URL: url("pusula_test_auth"),
    AUTH_SECRET: credentials.secret,
    BETTER_AUTH_URL: origin,
    NODE_OPTIONS: `--require="${resolve("scripts/testing/local-network-only.cjs").replaceAll("\\", "/")}"`,
  };
  let child: ChildProcess | undefined, browser: Browser | undefined;
  const log = createWriteStream(join(target.directory, "next-local.log"));
  const checks: string[] = [],
    errors: string[] = [],
    cases: object[] = [],
    requests: { path: string; method: string }[] = [];
  const completed: { path: string; method: string; status: number }[] = [];
  const stop = () => {
    if (child?.pid && child.exitCode === null) {
      spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
        timeout: 10000,
      });
      child = undefined;
    }
  };
  const start = async () => {
    const started = spawn(
      process.execPath,
      [
        resolve(project, "node_modules/next/dist/bin/next"),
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
    child = started;
    started.stdout?.pipe(log, { end: false });
    started.stderr?.pipe(log, { end: false });
    const until = Date.now() + 180000;
    while (Date.now() < until) {
      if (started.exitCode !== null) throw Error("LOCAL_NEXT_EXITED");
      try {
        const r = await fetch(`${origin}/login`, {
          signal: AbortSignal.timeout(10000),
        });
        if (r.ok) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    throw Error("LOCAL_NEXT_START_TIMEOUT");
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
    });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).hostname === "127.0.0.1"
        ? route.continue()
        : route.abort(),
    );
    let page = await context.newPage();
    const observePage = () => {
      page.setDefaultTimeout(180000);
      page.setDefaultNavigationTimeout(180000);
      page.on("pageerror", (e) => errors.push(e.message.slice(0, 300)));
      page.on("console", (m) => {
        if (m.type() === "error" && /hydrat|mismatch/i.test(m.text()))
          errors.push(m.text().slice(0, 300));
      });
      page.on("request", (r) => {
        const u = new URL(r.url());
        if (u.pathname.startsWith("/api/cloud/"))
          requests.push({ path: u.pathname, method: r.method() });
      });
      page.on("requestfinished", async (r) => {
        const u = new URL(r.url());
        if (u.pathname.startsWith("/api/cloud/")) {
          const response = await r.response();
          if (response)
            completed.push({
              path: u.pathname,
              method: r.method(),
              status: response.status(),
            });
        }
      });
    };
    observePage();
    await page.goto(`${origin}/login`);
    await page.locator("input[name=email]").fill(credentials.email);
    await page.locator("input[name=password]").fill(credentials.password);
    await page.locator("button.login-submit").click();
    await page.waitForURL("**/app");
    await page.getByRole("combobox", { name: "Şirket", exact: true }).waitFor();
    await page.locator(".cloud-kpis").waitFor();
    const initialStarted = requests.filter((r) => r.method === "GET");
    const initial = completed.filter(
      (r) => r.method === "GET" && r.status === 200,
    );
    assert.equal(initial.length, 1);
    assert.ok(initial[0].path.endsWith("/bootstrap"));
    assert.ok(
      initialStarted.length <= 2 &&
        initialStarted.every((r) => r.path.endsWith("/bootstrap")),
    );
    checks.push("real-browser-login-one-completed-bootstrap-no-hr-prefetch");
    assert.equal(
      await page.locator(".nav-group-toggle[aria-expanded=false]").count(),
      5,
    );
    checks.push("five-navigation-groups-closed-after-login");
    await page
      .getByRole("combobox", { name: "Şirket", exact: true })
      .selectOption(ids.company);
    await page
      .getByRole("combobox", { name: "Faaliyet", exact: true })
      .selectOption(ids.activity);
    await page
      .locator(".nav-group-toggle")
      .filter({ hasText: "Personel Yönetimi" })
      .click();
    await page
      .getByRole("button", { name: "Yeni Personel Ekle", exact: true })
      .click();
    await page.locator(".people-panel input[name=firstName]").waitFor();
    await page.locator(".people-panel input[name=firstName]").fill("Tarayıcı");
    await page.locator(".people-panel input[name=lastName]").fill("Sentetik");
    await page
      .locator(".people-panel input[name=startedOn]")
      .fill("2026-11-01");
    await page
      .locator(".people-panel input[name=iban]")
      .fill("TR000000000000000000000003");
    await page
      .locator(".people-panel input[name=initialAmount]")
      .fill("40000.00");
    const saved = page.waitForResponse(
      (r) =>
        r.url().includes("/people/employees") &&
        r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Personeli kaydet", exact: true })
      .click();
    const createdResponse = await saved;
    assert.equal(createdResponse.status(), 200);
    const savedEmployeeId = (await createdResponse.json()).id as string;
    await page
      .getByRole("heading", { name: /Tarayıcı Sentetik.*Personel kartı/ })
      .waitFor();
    checks.push("real-browser-atomic-employee-initial-salary-iban-save");
    assert.ok(
      await page
        .getByText("TR000000000000000000000003", { exact: false })
        .count(),
    );
    const employeeCard = page
      .locator(".people-panel .hr-panel")
      .filter({ has: page.getByRole("heading", { name: /Personel kartı/ }) });
    await employeeCard.locator("input[name=name]").fill("Tarayıcı Düzenlenen");
    const edited = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/employees/${savedEmployeeId}`) &&
        r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Değişiklikleri kaydet", exact: true })
      .click();
    assert.equal((await edited).status(), 200);
    await page
      .getByRole("heading", { name: /Tarayıcı Düzenlenen.*Personel kartı/ })
      .waitFor();
    checks.push("real-browser-employee-edit");
    const departmentPanel = page
      .locator(".people-panel details")
      .filter({ hasText: "Departman yönetimi" });
    await departmentPanel.locator("summary").click();
    await departmentPanel
      .locator("form")
      .first()
      .locator("input[name=name]")
      .fill("Tarayıcı Departmanı");
    const departmentSaved = page.waitForResponse(
      (r) =>
        r.url().endsWith("/people/departments") &&
        r.request().method() === "POST",
    );
    await departmentPanel
      .getByRole("button", { name: "Departman ekle", exact: true })
      .click();
    assert.equal((await departmentSaved).status(), 200);
    await page.locator(".people-panel[aria-busy=false]").waitFor();
    await page
      .getByRole("heading", { name: /Tarayıcı Düzenlenen.*Personel kartı/ })
      .waitFor();
    await page
      .locator(".people-panel select[name=departmentId]")
      .last()
      .selectOption({ label: "Tarayıcı Departmanı" });
    const assigned = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/employees/${savedEmployeeId}`) &&
        r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Değişiklikleri kaydet", exact: true })
      .click();
    assert.equal((await assigned).status(), 200);
    await page
      .getByRole("heading", { name: /Tarayıcı Düzenlenen.*Personel kartı/ })
      .waitFor();
    checks.push("real-browser-department-create-and-assign");
    const generalTab = page.getByRole("tab", {
      name: "Genel Bilgiler",
      exact: true,
    });
    await generalTab.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(
      await page
        .getByRole("tab", { name: "Maaş Takibi", exact: true })
        .getAttribute("aria-selected"),
      "true",
    );
    await page
      .getByRole("heading", { name: "Maaş geçmişi", exact: true })
      .waitFor();
    assert.ok(await page.getByText(/40\.000,00/).count());
    await page.keyboard.press("Home");
    checks.push("real-browser-authorized-salary-history-and-keyboard-tabs");
    await page
      .getByRole("combobox", { name: "Şirket", exact: true })
      .selectOption(ids.otherCompany);
    await page.locator(".people-panel[aria-busy=false]").waitFor();
    assert.equal(
      await page.getByText("Tarayıcı Düzenlenen", { exact: false }).count(),
      0,
    );
    assert.equal(
      await page
        .getByText("TR000000000000000000000003", { exact: false })
        .count(),
      0,
    );
    checks.push("company-switch-clears-old-sensitive-card");
    assert.equal(
      await page.locator(".people-panel input[name=iban]").inputValue(),
      "",
    );
    await page.close();
    stop();
    await start();
    page = await context.newPage();
    observePage();
    await page.goto(`${origin}/app#pusula-view=hr%3Alist`);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page
      .getByRole("combobox", { name: "Şirket", exact: true })
      .selectOption(ids.company);
    await page
      .getByRole("combobox", { name: "Faaliyet", exact: true })
      .selectOption(ids.activity);
    await page.locator(".people-panel[aria-busy=false]").waitFor();
    await page
      .getByRole("cell", { name: "Tarayıcı Düzenlenen", exact: true })
      .waitFor();
    checks.push("actual-next-process-restart-employee-persisted");
    await page
      .locator(".nav-group-toggle")
      .filter({ hasText: "Kurum İçi Finans" })
      .click();
    await page
      .getByRole("button", { name: "Kurum İçi Giderler", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Gider kategorileri", exact: true })
      .waitFor();
    const seeded = page.waitForResponse(
      (r) =>
        r.url().endsWith("/categories/seed") && r.request().method() === "POST",
    );
    const categoriesRefreshed = page.waitForResponse(
      (r) =>
        r.url().includes("/people/categories?") &&
        r.request().method() === "GET",
    );
    await page
      .getByRole("button", { name: "Varsayılan kategorileri tamamla" })
      .click();
    assert.equal((await seeded).status(), 200);
    await categoriesRefreshed;
    await page.locator(".people-panel[aria-busy=false]").waitFor();
    await page.getByRole("button", { name: "Kategoriyi kaydet" }).waitFor();
    await page
      .locator(".people-panel input[name=name]")
      .fill("Tarayıcı gider kategorisi");
    const catSaved = page.waitForResponse(
      (r) =>
        r.url().endsWith("/people/categories") &&
        r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Kategoriyi kaydet", exact: true })
      .click();
    assert.equal((await catSaved).status(), 200);
    await page
      .getByText("Tarayıcı gider kategorisi", { exact: false })
      .first()
      .waitFor();
    checks.push("real-browser-category-create");
    await page.getByRole("button", { name: "Faturalar", exact: true }).click();
    await page.locator(".people-panel[aria-busy=false]").waitFor();
    await page
      .locator(".people-panel input[type=month]")
      .first()
      .fill("2026-11");
    await page.getByText("Fatura dönemi ekle", { exact: true }).click();
    await page
      .locator(".people-panel select[name=categoryId]")
      .selectOption({ label: "Elektrik faturası" });
    for (const [name, value] of Object.entries({
      provider: "Tarayıcı Elektrik Kurumu",
      invoiceNumber: "BROWSER-SYN-001",
      net: "6100.00",
      vat: "0.00",
      gross: "6100.00",
      issuedOn: "2026-11-01",
      bookedOn: "2026-11-01",
      dueOn: "2026-11-30",
      period: "2026-11",
    }))
      await page.locator(`.people-panel input[name=${name}]`).fill(value);
    const invoiceSaved = page.waitForResponse(
      (r) =>
        r.url().includes("/people/invoices") && r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Fatura dönemini kaydet", exact: true })
      .click();
    assert.equal((await invoiceSaved).status(), 200);
    const invoiceRow = page
      .getByRole("row")
      .filter({ hasText: "Tarayıcı Elektrik Kurumu" });
    await invoiceRow.waitFor();
    assert.equal(
      await invoiceRow
        .getByRole("cell", { name: "Bilinmiyor", exact: true })
        .count(),
      2,
    );
    checks.push("real-browser-invoice-metadata-create-draft-balances-unknown");
    await page.screenshot({
      path: join(screenshotDirectory, "db02-invoices-20261127.png"),
      fullPage: true,
    });
    mkdirSync("reports/screenshots", { recursive: true });
    for (const [width, height] of [
      [1366, 768],
      [1920, 1080],
      [2560, 1440],
      [390, 844],
    ])
      for (const theme of ["light", "dark"])
        for (const [fontSize, scale] of [
          [16, 100],
          [20, 150],
        ]) {
          await page.setViewportSize({ width, height });
          await page.evaluate(
            (p) =>
              localStorage.setItem(
                "pusula.appearance.v1",
                JSON.stringify({ version: 1, ...p, density: "normal" }),
              ),
            { fontSize, scale, theme },
          );
          await page.goto(`${origin}/app#pusula-view=hr%3Anew`);
          await page.reload({ waitUntil: "domcontentloaded" });
          await page.locator(".people-panel[aria-busy=false]").waitFor();
          const metrics = await page.evaluate(() => ({
            sidebarOverflow: (() => {
              const s = document.querySelector(".cloud-sidebar");
              return s ? s.scrollWidth - s.clientWidth : 0;
            })(),
            pageOverflow:
              document.documentElement.scrollWidth - window.innerWidth,
            closed: document.querySelectorAll(
              ".nav-group-toggle[aria-expanded=false]",
            ).length,
            font: document.documentElement.style.fontSize,
          }));
          assert.equal(metrics.sidebarOverflow, 0);
          assert.equal(metrics.closed, 5);
          assert.ok(metrics.pageOverflow <= 1);
          cases.push({ width, height, fontSize, scale, theme, ...metrics });
          if (theme === "light" && scale === 100)
            await page.screenshot({
              path: join(screenshotDirectory, `db02-hr-${width}-20261127.png`),
              fullPage: true,
            });
        }
    checks.push("16-real-chrome-viewport-theme-font-scale-cases-no-overflow");
    const readerContext = await browser.newContext({
      viewport: { width: 1366, height: 768 },
      serviceWorkers: "block",
    });
    await readerContext.route("**/*", (route) =>
      new URL(route.request().url()).hostname === "127.0.0.1"
        ? route.continue()
        : route.abort(),
    );
    const readerPage = await readerContext.newPage();
    readerPage.setDefaultTimeout(180000);
    readerPage.setDefaultNavigationTimeout(180000);
    readerPage.on("pageerror", (e) => errors.push(e.message.slice(0, 300)));
    await readerPage.goto(`${origin}/login`);
    await readerPage.locator("input[name=email]").fill(credentials.readerEmail);
    await readerPage.locator("input[name=password]").fill(credentials.password);
    await readerPage.locator("button.login-submit").click();
    await readerPage.waitForURL("**/app");
    await readerPage.goto(`${origin}/app#pusula-view=hr%3Alist`);
    await readerPage.reload({ waitUntil: "domcontentloaded" });
    await readerPage
      .getByRole("combobox", { name: "Şirket", exact: true })
      .selectOption(ids.company);
    await readerPage
      .getByRole("combobox", { name: "Faaliyet", exact: true })
      .selectOption(ids.activity);
    await readerPage.locator(".people-panel[aria-busy=false]").waitFor();
    await readerPage
      .getByRole("row")
      .filter({ hasText: "Tarayıcı Düzenlenen" })
      .getByRole("button", { name: "Kartı aç", exact: true })
      .click();
    await readerPage
      .getByRole("heading", { name: /Tarayıcı Düzenlenen.*Personel kartı/ })
      .waitFor();
    assert.equal(
      await readerPage
        .getByRole("tab", { name: "Maaş Takibi", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await readerPage
        .getByRole("heading", { name: "Özel bilgiler", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await readerPage.locator(".people-panel input[name=iban]").count(),
      0,
    );
    const readerDto = await readerPage.request.get(
      `${origin}/api/cloud/workspace/people/employees/${savedEmployeeId}?company=${ids.company}&activity=${ids.activity}`,
    );
    assert.equal(readerDto.status(), 200);
    const readerPayload = await readerDto.json();
    assert.ok(
      !("salaries" in readerPayload) && !("privateData" in readerPayload),
    );
    await readerPage.screenshot({
      path: join(screenshotDirectory, "db02-reader-20261127.png"),
      fullPage: true,
    });
    await readerContext.close();
    checks.push(
      "real-browser-general-finance-reader-no-salary-no-iban-in-ui-or-dto",
    );
    assert.equal(errors.length, 0);
    checks.push("no-pageerror-or-hydration-error");
    const storage = await page.evaluate(() => Object.entries(localStorage));
    assert.ok(
      !JSON.stringify(storage).includes("TR000000000000000000000003") &&
        !JSON.stringify(storage).includes("Tarayıcı Sentetik"),
    );
    checks.push("no-personnel-pii-in-localstorage");
    writeFileSync(
      hr02 ? "reports/PUSULA_HR_LEDGER02_DB02_BROWSER_20261127.json" : process.argv.includes("--hr-ledger")
        ? "reports/PUSULA_HR_LEDGER01_DB02_BROWSER_20261127.json"
        : "reports/PUSULA_DB02_BROWSER_20261127.json",
      JSON.stringify(
        {
          status: "PASS",
          checks,
          cases,
          pageErrors: errors,
          initialGetBudget: initial.length,
          developmentInitialStarted: initialStarted.length,
          developmentInitialCancelled: initialStarted.length - initial.length,
          requestCounts: requests.reduce<Record<string, number>>((a, r) => {
            a[`${r.method} ${r.path}`] = (a[`${r.method} ${r.path}`] ?? 0) + 1;
            return a;
          }, {}),
          environmentFilesCopied: 0,
          actualBetterAuth: true,
          actualDatabase: true,
          actualProcessRestart: true,
        },
        null,
        2,
      ),
    );
  } catch (e) {
    writeFileSync(
      hr02 ? "reports/PUSULA_HR_LEDGER02_DB02_BROWSER_20261127.json" : process.argv.includes("--hr-ledger")
        ? "reports/PUSULA_HR_LEDGER01_DB02_BROWSER_20261127.json"
        : "reports/PUSULA_DB02_BROWSER_20261127.json",
      JSON.stringify(
        {
          status: "FAIL",
          checks,
          cases,
          pageErrors: errors,
          error: e instanceof Error ? e.message : String(e),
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
  return checks;
}
