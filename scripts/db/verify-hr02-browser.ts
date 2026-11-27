import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { createOTP } from "@better-auth/utils/otp";

export async function verifyHr02BrowserFlows(
  page: Page,
  origin: string,
  ids: { company: string; activity: string; employee: string;cash:string },
  credentials: { password: string; otpSecret: string },
  errors: string[],
  options:{fixture?:import('./verify-hr-reporting').HrReportingFixture;advance?:string;profiles?:{noExport:import('./verify-hr02-security').HrSecurityProfile;denied:import('./verify-hr02-security').HrSecurityProfile};restart:()=>Promise<void>},
) {
  const checks: string[] = [],
    cases: object[] = [];
  page.setDefaultTimeout(45000);
  mkdirSync("reports/screenshots/hr-ledger02", { recursive: true });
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
  let panel = page.locator(".personnel-reporting-panel").first();
  await panel.waitFor();
  let person = panel.getByLabel("Rapor personeli", { exact: true });
  await person.selectOption(ids.employee);
  await panel.getByLabel('Hesaplama tarihi / bitiş',{exact:true}).fill('2026-11-30');
  const ready = async () => {
    await panel
      .getByRole("button", { name: "PDF indir / önizle", exact: true })
      .waitFor();
    await page.waitForFunction(() => {
      const b = [
        ...document.querySelectorAll(".personnel-reporting-panel button"),
      ].find((b) => b.textContent === "PDF indir / önizle");
      return b instanceof HTMLButtonElement && !b.disabled;
    });
  };
  await ready();
  checks.push("real-Chrome-period-preparation-readonly");
  const economic=async(button:string,amount:string,secondary?:string)=>{
    await panel.getByRole('button',{name:button,exact:true}).click();
    const commandPanel=page.locator('section[aria-label="Dönem ekonomik işlemi"]');
    await commandPanel.getByLabel('Tutar (TRY)',{exact:true}).fill(amount);
    await commandPanel.locator('input[name=bookedOn]').fill('2026-11-30');
    await commandPanel.locator('input[name=reason]').fill('Chrome HR02 onaylı sentetik işlem');
    if(button==='Maaş öde')await commandPanel.locator('select[name=fundAccountId]').selectOption(ids.cash);
    if(secondary)await commandPanel.locator('select[name=secondaryId]').selectOption(secondary);
    await commandPanel.getByRole('button',{name:'İşlemi incele',exact:true}).click();
    let [response]=await Promise.all([page.waitForResponse(response=>response.url().includes('/employee-finance/commands')&&response.request().method()==='POST'),commandPanel.getByRole('button',{name:'Onayla ve kaydet',exact:true}).click()]);
    if(response.status()===403&&(await response.json()).error==='STEP_UP_REQUIRED'){
      await commandPanel.locator('input[name=password]').fill(credentials.password);
      await commandPanel.locator('input[name=code]').fill(await createOTP(credentials.otpSecret).totp());
      await commandPanel.getByRole('button',{name:'Yeniden doğrula',exact:true}).click();
      await commandPanel.locator('input[name=password]').waitFor({state:'detached'});
      [response]=await Promise.all([page.waitForResponse(response=>response.url().includes('/employee-finance/commands')&&response.request().method()==='POST'),commandPanel.getByRole('button',{name:'Onayla ve kaydet',exact:true}).click()]);
    }
    assert.equal(response.status(),200,`BROWSER_ECONOMIC_${button}`);
    await commandPanel.waitFor({state:'detached'});await ready();
    checks.push(`real-Chrome-confirmed-${button}`);
    console.log('HR02_CHROME_COMMAND_PASS',button);
  };
  await economic('Tahakkuk','40000');
  await economic('Prim','3000');
  await economic('Fazla mesai','2000');
  await economic('Maaş öde','20000');
  await economic('Avans mahsup','10000',options.advance);
  assert.ok((await panel.locator('dl').innerText()).includes('15.000,00'));
  checks.push('real-Chrome-period-components-and-remaining-15000');
  for (const report of [
    "statement",
    "advance",
    "work",
    "reimbursement",
    "annual",
    "salary",
    "periods",
  ]) {
    await panel.getByLabel("Rapor türü", { exact: true }).selectOption(report);
    await ready();
    assert.equal(await panel.getByRole("alert").count(), 0);
    checks.push(`real-Chrome-${report}-authorized-view`);
  }
  // Same endpoint and exact server data as the visible period; no client supplied rows.
  const [pdfResponse]=await Promise.all([page.waitForResponse(response=>response.url().includes('/employee-finance/download')&&response.url().includes('format=pdf')),panel.getByRole("button", { name: "PDF indir / önizle", exact: true }).click()]);
  if (pdfResponse.status()===403) {
    await page.getByText("STEP_UP_REQUIRED", { exact: true }).waitFor();
    await panel.locator("input[name=password]").fill(credentials.password);
    await panel
      .locator("input[name=code]")
      .fill(await createOTP(credentials.otpSecret).totp());
    await panel
      .getByRole("button", { name: "Yeniden doğrula", exact: true })
      .click();
    await ready();
    await panel
      .getByRole("button", { name: "PDF indir / önizle", exact: true })
      .click();
  }
  await panel.locator("iframe").waitFor();
  await page.screenshot({path:'reports/screenshots/hr-ledger02-pdf-preview.png',fullPage:true});
  checks.push("real-Chrome-server-PDF-preview");
  for (const [label, extension] of [
    ["Excel XLSX indir", ".xlsx"],
    ["CSV indir", ".csv"],
  ]) {
    const [item] = await Promise.all([page.waitForEvent("download"),panel.getByRole("button", { name: label, exact: true }).click()]);
    assert.ok(item.suggestedFilename().endsWith(extension));
    checks.push(`real-Chrome-${extension}-download`);
  }
  await panel.getByRole('button',{name:'Önizlemeyi kapat',exact:true}).click();
  await panel.locator('iframe').waitFor({state:'detached'});
  const before = await page.request.get(
    `${origin}/api/cloud/workspace/employee-finance/periods?${new URLSearchParams({ company: ids.company, activity: ids.activity, employee: ids.employee, year: "2026", month: "11", from: "2026-11-01", through: "2026-11-30" })}`,
  );
  assert.equal(before.status(), 200);
  const baseline = await before.json();
  await page.reload({ waitUntil: "domcontentloaded" });
  await selectScope();
  await person.selectOption(ids.employee);
  await ready();
  const after = await page.request.get(before.url());
  assert.deepEqual((await after.json()).periods, baseline.periods);
  checks.push("real-Chrome-refresh-preserves-canonical-period");
  await options.restart();
  // A dev-server restart can trigger the old page's HMR reload concurrently.
  // Use a fresh page in the same real authenticated context, as in the legacy suite.
  const authenticatedContext=page.context();await page.close();page=await authenticatedContext.newPage();
  page.setDefaultTimeout(45000);page.setDefaultNavigationTimeout(180000);
  page.on('pageerror',error=>errors.push(error.message.slice(0,250)));
  page.on('console',message=>{if(message.type()==='error'&&/hydrat|mismatch/i.test(message.text()))errors.push(message.text().slice(0,250));});
  await page.goto(`${origin}/app#pusula-view=hr%3Asalary`);await selectScope();
  panel=page.locator('.personnel-reporting-panel').first();person=panel.getByLabel('Rapor personeli',{exact:true});
  await person.selectOption(ids.employee);await ready();
  const restarted=await page.request.get(before.url());
  assert.deepEqual((await restarted.json()).periods,baseline.periods);
  checks.push('actual-Next-process-restart-preserves-canonical-period-and-session');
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
        await person.selectOption(ids.employee);
        await ready();
        const metrics = await page.evaluate(() => ({
          pageOverflow: document.documentElement.scrollWidth - innerWidth,
          closedMenus:document.querySelectorAll('.nav-group-toggle[aria-expanded=false]').length,
          tableScrollers: [
            ...document.querySelectorAll(
              ".personnel-reporting-panel .people-table-scroll",
            ),
          ].map((e) => ({ client: e.clientWidth, scroll: e.scrollWidth })),
        }));
        assert.ok(
          metrics.pageOverflow <= 1,
          `HR02_OVERFLOW_${width}_${scale}_${metrics.pageOverflow}`,
        );
        assert.equal(metrics.closedMenus,5);
        cases.push({ width, height, theme, fontSize, scale, ...metrics });
        if (theme === "light" && scale === 100)
          await page.screenshot({
            path: `reports/screenshots/hr-ledger02/period-${width}.png`,
            fullPage: true,
          });
      }
  checks.push(
    "sixteen-actual-Chrome-viewport-theme-scale-cases-controlled-table-scroll",
  );
  const storage = await page.evaluate(() =>
    JSON.stringify({ ...localStorage }),
  );
  assert.ok(!storage.includes(ids.employee) && !storage.includes("40000.00"));
  checks.push("no-personnel-finance-values-in-localStorage");
  assert.ok(options.fixture && options.profiles);
  const f=options.fixture;
  await f.admin.query('DELETE FROM "RolePermission" WHERE "roleId"=$1 AND "permissionId"=\'payroll.view\'',[f.role]);
  try {
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await panel.getByRole('alert').waitFor();
    assert.ok(!(await panel.innerText()).includes('15.000,00'));
    assert.equal(await panel.locator('iframe').count(),0);
    const denied=await page.request.get(before.url());assert.equal(denied.status(),403);
    const exportUrl=new URL(before.url());exportUrl.pathname=exportUrl.pathname.replace('/periods','/download');exportUrl.searchParams.set('format','xlsx');
    assert.equal((await page.request.get(exportUrl.toString())).status(),403);
    checks.push('real-Chrome-revoke-clears-sensitive-state-and-denies-repeat-read-export');
  } finally {await f.admin.query('INSERT INTO "RolePermission"("roleId","permissionId") VALUES($1,\'payroll.view\')',[f.role]);}
  for(const profile of [options.profiles.noExport,options.profiles.denied]) {
    const context=await page.context().browser()!.newContext({serviceWorkers:'block'});
    await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    try {
      const actorPage=await context.newPage();actorPage.setDefaultTimeout(45000);
      await actorPage.goto(`${origin}/login`);
      await actorPage.locator('input[name=email]').fill(profile.email);await actorPage.locator('input[name=password]').fill(credentials.password);
      await actorPage.locator('button.login-submit').click();await actorPage.locator('input[name=code]').fill(await createOTP(profile.otpSecret).totp());await actorPage.locator('button.login-submit').click();await actorPage.waitForURL('**/app');
      await actorPage.goto(`${origin}/app#pusula-view=hr%3Asalary`);await actorPage.reload({waitUntil:'domcontentloaded'});
      await actorPage.getByRole('combobox',{name:'Şirket',exact:true}).selectOption(ids.company);await actorPage.getByRole('combobox',{name:'Faaliyet',exact:true}).selectOption(ids.activity);
      const actorPanel=actorPage.locator('.personnel-reporting-panel').first();await actorPanel.waitFor();
      if(profile===options.profiles.noExport){
        await actorPanel.locator('table').first().waitFor();
        assert.equal(await actorPanel.getByRole('button',{name:'Excel XLSX indir',exact:true}).count(),0);
        const url=new URL(before.url());url.pathname=url.pathname.replace('/periods','/download');url.searchParams.set('format','xlsx');
        assert.equal((await actorPage.request.get(url.toString())).status(),403);
        checks.push('real-Chrome-view-allowed-export-denied-profile');
      }else{
        await actorPanel.getByRole('alert').waitFor();
        assert.equal((await actorPage.request.get(before.url())).status(),403);
        checks.push('real-Chrome-explicit-DENY-report-profile');
      }
    }finally{await context.close();}
  }
  await page
    .getByRole("combobox", { name: "Şirket", exact: true })
    .selectOption("00000000-0000-4000-8000-000000000204");
  assert.ok(!(await page.locator("body").innerText()).includes("Çağrı Işık"));
  assert.ok(!(await page.locator("body").innerText()).includes("HR02 Chrome Türkçe Personel"));
  checks.push("company-change-clears-old-sensitive-personnel-view");
  assert.equal(errors.length, 0, JSON.stringify(errors));
  writeFileSync(
    "reports/PUSULA_HR_LEDGER02_BROWSER_20261127.json",
    JSON.stringify(
      {
        status: "PASS",
        checks,
        cases,
        pageErrors: errors,
        actualChrome: true,
        actualAuth: true,
        actualMfa: true,
        externalNetworkBlocked: true,
      processRestart: true,
        physicalPrinter: "NOT_RUN",
        excelDesktop: "NOT_RUN",
      },
      null,
      2,
    ),
  );
  return checks;
}
