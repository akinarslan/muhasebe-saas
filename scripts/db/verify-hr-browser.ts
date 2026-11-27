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
import { createOTP } from "@better-auth/utils/otp";
import {
  localProcessEnvironment,
  localR2Workspace,
  type LocalR2Target,
} from "./local-r2-setup";

export async function verifyHrBrowser(
  target: LocalR2Target,
  credentials: {
    email: string;
    password: string;
    secret: string;
    otpSecret: string;
  },
  ids: {
    company: string;
    activity: string;
    employee: string;
    cash: string;
    category: string;
  },
  hr02?: {fixture:import('./verify-hr-reporting').HrReportingFixture;advance:string;profiles:{noExport:import('./verify-hr02-security').HrSecurityProfile;denied:import('./verify-hr02-security').HrSecurityProfile}},
) {
  const project = resolve(localR2Workspace(), "release/project");
  assert.ok(
    existsSync(join(project, "src/components/employee-finance-panel.tsx")),
  );
  assert.ok(
    !existsSync(join(project, ".env")) &&
      !existsSync(join(project, ".env.local")),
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
  const url = (r: string) =>
    `postgresql://${r}:${credentials.password}@127.0.0.1:${target.port}/${target.database}?sslmode=disable`;
  const env: NodeJS.ProcessEnv = {
    ...localProcessEnvironment(),
    NODE_ENV: "development",
    CIRCLE_NODE_TOTAL: "2",
    PUSULA_AUTH_E2E: "1",
    PUSULA_DB02_FIXTURE: basename(target.directory),
    PUSULA_DB02_WORKSPACE: localR2Workspace(),
    PUSULA_HR_LEDGER_FIXTURE: "1",
    ...(process.env.PUSULA_HR_LEDGER02_FIXTURE === "1" ? {PUSULA_HR_LEDGER02_FIXTURE:"1"} : {}),
    DATABASE_URL: url("pusula_test_runtime"),
    TEST_DATABASE_URL: url("pusula_test_runtime"),
    AUTH_DATABASE_URL: url("pusula_test_auth"),
    AUTH_SECRET: credentials.secret,
    BETTER_AUTH_URL: origin,
    NODE_OPTIONS: `--require="${resolve("scripts/testing/local-network-only.cjs").replaceAll("\\", "/")}" --max-old-space-size=1536`,
  };
  let child: ChildProcess | undefined, browser: Browser | undefined;
  const log = createWriteStream(join(target.directory, "hr-next.log"));
  const checks: string[] = [],
    errors: string[] = [],
    cases: object[] = [];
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
    const current = spawn(
      process.execPath,
      [
        resolve(project,"node_modules/next/dist/bin/next"),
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
    for (let until = Date.now() + 180000; Date.now() < until;) {
      if (current.exitCode !== null) throw Error("HR_NEXT_EXITED");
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
    throw Error("HR_NEXT_TIMEOUT");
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
    page.setDefaultTimeout(180000);
    page.setDefaultNavigationTimeout(180000);
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 250)));
    page.on("console", (m) => {
      if (m.type() === "error" && /hydrat|mismatch/i.test(m.text()))
        errors.push(m.text().slice(0, 250));
    });
    await page.goto(`${origin}/login`);
    await page.locator("input[name=email]").fill(credentials.email);
    await page.locator("input[name=password]").fill(credentials.password);
    await page.locator("button.login-submit").click();
    await page
      .locator("input[name=code]")
      .fill(await createOTP(credentials.otpSecret).totp());
    await page.locator("button.login-submit").click();
    await page.waitForURL("**/app");
    await page.locator(".cloud-kpis").waitFor();
    checks.push("actual-chrome-password-totp-login");
    await page
      .getByRole("combobox", { name: "Şirket", exact: true })
      .selectOption(ids.company);
    await page
      .getByRole("combobox", { name: "Faaliyet", exact: true })
      .selectOption(ids.activity);
    if (process.env.PUSULA_HR_LEDGER02_FIXTURE === "1") {
      const {verifyHr02BrowserFlows}=await import('./verify-hr02-browser');
      return await verifyHr02BrowserFlows(page,origin,ids,credentials,errors,{...hr02,restart:async()=>{stop();await start();}});
    }
    const selectScope = async () => {
      await page
        .getByRole("combobox", { name: "Şirket", exact: true })
        .selectOption(ids.company);
      await page
        .getByRole("combobox", { name: "Faaliyet", exact: true })
        .selectOption(ids.activity);
    };
    await page.goto(`${origin}/app#pusula-view=hr%3Asalary`);
    await page.reload({ waitUntil: "domcontentloaded" });
    await selectScope();
    await page.locator(".people-panel[aria-busy=false]").waitFor();
    let panel = page.locator(".employee-finance-panel").first();
    await panel
      .getByLabel("Finans personeli", { exact: true })
      .selectOption(ids.employee);
    await panel.getByLabel("Finans alanı", { exact: true }).selectOption("all");
    const command = async (
      action: string,
      amount: string,
      extra: Record<string, string> = {},
    ) => {
      await panel
        .getByLabel("Ekonomik işlem", { exact: true })
        .selectOption(action);
      const form = panel.locator("form").first();
      await form.locator("input[name=amount]").fill(amount);
      await form.locator("input[name=bookedOn]").fill("2026-11-03");
      await form
        .locator("input[name=reason]")
        .fill(`Chrome synthetic ${action}`);
      if (
        [
          "PAY",
          "ADVANCE",
          "WORK",
          "WORK_RETURN",
          "ADVANCE_RETURN",
          "REIMBURSE_PAY",
        ].includes(action)
      )
        await form.locator("select[name=fundAccountId]").selectOption(ids.cash);
      for (const [name, value] of Object.entries(extra)) {
        const field = form.locator(`[name=${name}]`);
        if ((await field.evaluate((e) => e.tagName)) === "SELECT")
          await field.selectOption(value);
        else await field.fill(value);
      }
      await panel
        .getByRole("button", { name: "İşlemi incele", exact: true })
        .click();
      let result = page.waitForResponse(
        (r) =>
          r.url().includes("/employee-finance/commands") &&
          r.request().method() === "POST",
      );
      await panel
        .getByRole("button", { name: "Onayla ve kaydet", exact: true })
        .click();
      let response = await result;
      if (response.status() === 403) {
        assert.equal((await response.json()).error, "STEP_UP_REQUIRED");
        await panel.locator("input[name=password]").fill(credentials.password);
        await panel
          .locator("input[name=code]")
          .fill(await createOTP(credentials.otpSecret).totp());
        await panel
          .getByRole("button", { name: "Yeniden doğrula", exact: true })
          .click();
        await panel
          .locator("input[name=password]")
          .waitFor({ state: "detached" });
        result = page.waitForResponse(
          (r) =>
            r.url().includes("/employee-finance/commands") &&
            r.request().method() === "POST",
        );
        await panel
          .getByRole("button", { name: "Onayla ve kaydet", exact: true })
          .click();
        response = await result;
        checks.push("real-chrome-step-up-password-totp");
      }
      assert.equal(response.status(), 200, `CHROME_${action}`);
      const data = await response.json();
      await panel.getByRole("status").filter({ hasText: data.id }).waitFor();
      await panel.getByRole("row").filter({ hasText: data.id }).waitFor();
      return data.id as string;
    };
    const payroll = await command("ACCRUE", "40000");
    const advance = await command("ADVANCE", "10000");
    await command("OFFSET", "10000", {
      targetId: payroll,
      secondaryId: advance,
    });
    await command("PAY", "30000", { targetId: payroll });
    checks.push("chrome-accrue-advance-offset-final-salary-payment");
    const work = await command("WORK", "2000");
    await command("SPEND", "1650", {
      targetId: work,
      categoryId: ids.category,
    });
    await command("WORK_RETURN", "350", { targetId: work });
    checks.push("chrome-work-fund-expense-return");
    const reimb = await command("REIMBURSE", "750", {
      categoryId: ids.category,
    });
    await command("REIMBURSE_PAY", "750", { targetId: reimb });
    await command("BONUS", "3000", { targetId: payroll });
    checks.push("chrome-own-expense-reimbursement-bonus");
    await panel
      .getByRole("button", { name: "Finans raporunu getir", exact: true })
      .click();
    await panel
      .locator("dt")
      .filter({ hasText: /^Maaş borcu$/ })
      .waitFor();
    assert.ok((await panel.locator("dl").innerText()).includes("3.000,00"));
    checks.push("chrome-live-ledger-report");
    const before = await page.request.get(
      `${origin}/api/cloud/workspace/employee-finance/events?${new URLSearchParams({ company: ids.company, activity: ids.activity, domain: "all", employee: ids.employee })}`,
    );
    assert.equal(before.status(), 200);
    const saved = await before.json();
    assert.equal(saved.items.length, 10);
    await page.close();
    stop();
    await start();
    page = await context.newPage();
    page.setDefaultTimeout(180000);
    page.setDefaultNavigationTimeout(180000);
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 250)));
    page.on("console", (m) => {
      if (m.type() === "error" && /hydrat|mismatch/i.test(m.text()))
        errors.push(m.text().slice(0, 250));
    });
    await page.goto(`${origin}/app#pusula-view=hr%3Asalary`, {
      waitUntil: "domcontentloaded",
    });
    await selectScope();
    await page.locator(".people-panel[aria-busy=false]").waitFor();
    panel = page.locator(".employee-finance-panel").first();
    const after = await page.request.get(
      `${origin}/api/cloud/workspace/employee-finance/events?${new URLSearchParams({ company: ids.company, activity: ids.activity, domain: "all", employee: ids.employee })}`,
    );
    assert.deepEqual((await after.json()).items, saved.items);
    checks.push("actual-next-process-restart-economic-persistence");
    const screenshotDirectory=process.argv.includes('--hr-ledger02')?'reports/screenshots/hr-ledger02-legacy':'reports/screenshots/hr-ledger01';
    mkdirSync(screenshotDirectory, { recursive: true });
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
            { theme, fontSize, scale },
          );
          await page.reload({ waitUntil: "domcontentloaded" });
          await selectScope();
          await page.locator(".people-panel[aria-busy=false]").waitFor();
          await panel
            .getByLabel("Finans personeli", { exact: true })
            .selectOption(ids.employee);
          await panel
            .getByLabel("Finans alanı", { exact: true })
            .selectOption("all");
          await panel.getByRole("row").filter({ hasText: payroll }).waitFor();
          const metrics = await page.evaluate(() => ({
            pageOverflow: document.documentElement.scrollWidth - innerWidth,
            sidebarOverflow: (() => {
              const s = document.querySelector(".cloud-sidebar");
              return s ? s.scrollWidth - s.clientWidth : 0;
            })(),
            closed: document.querySelectorAll(
              ".nav-group-toggle[aria-expanded=false]",
            ).length,
          }));
          assert.ok(metrics.pageOverflow <= 1);
          assert.equal(metrics.sidebarOverflow, 0);
          assert.equal(metrics.closed, 5);
          cases.push({ width, height, theme, fontSize, scale, ...metrics });
          if (theme === "light" && scale === 100)
            await page.screenshot({
              path: `${screenshotDirectory}/finance-${width}.png`,
              fullPage: true,
            });
        }
    assert.equal(errors.length, 0);
    checks.push(
      "sixteen-real-viewports-themes-scales-no-overflow-or-hydration-error",
    );
    const storage = await page.evaluate(() =>
      JSON.stringify({ ...localStorage }),
    );
    assert.ok(!storage.includes(ids.employee) && !storage.includes(payroll));
    checks.push("no-personnel-finance-in-localstorage");
    writeFileSync(
      process.argv.includes('--hr-ledger02')?"reports/PUSULA_HR_LEDGER02_LEGACY_BROWSER_20261127.json":"reports/PUSULA_HR_LEDGER01_BROWSER_20261127.json",
      JSON.stringify(
        {
          status: "PASS",
          checks,
          cases,
          pageErrors: errors,
          actualAuth: true,
          actualMfa: true,
          actualDatabase: true,
          actualProcessRestart: true,
          externalNetworkBlocked: true,
        },
        null,
        2,
      ),
    );
    return checks;
  } catch (error) {
    const failedPage=browser?.contexts()[0]?.pages()[0];
    if(failedPage) {
      await failedPage.screenshot({path:join(target.directory,'hr-browser-failure.png'),fullPage:true}).catch(()=>{});
      const controls=await failedPage.locator('input,select,button').evaluateAll(nodes=>nodes.map(node=>({tag:node.tagName,name:node.getAttribute('name'),label:node.getAttribute('aria-label'),disabled:node.hasAttribute('disabled')}))).catch(()=>[]);
      writeFileSync(join(target.directory,'hr-browser-failure.json'),JSON.stringify({controls,error:error instanceof Error?error.message:String(error)},null,2));
    }
    throw error;
  } finally {
    await browser?.close();
    stop();
    log.end();
  }
}
