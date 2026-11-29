import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { FinanceDesk } from "../src/components/finance-desk";
import {
  financeDates,
  financeToday,
  financeMoney,
  remainingPreview,
  expenseStatus,
} from "../src/lib/cloud/finance-ui";
import { treasuryOperation } from "../src/lib/cloud/treasury-contracts";
import { expenseCreate } from "../src/lib/cloud/expense-contracts";
import {buildFinanceReport,financeReportQuery} from "../src/lib/finance-reports";
vi.mock("../src/components/step-up-verification", () => ({
  StepUpVerification: () => <p>Step-up fixture</p>,
}));
const id = "11111111-1111-4111-8111-111111111111",
  fund = "22222222-2222-4222-8222-222222222222",
  source = "33333333-3333-4333-8333-333333333333";
const actions = [
  "finance.accounts",
  "finance.collect",
  "finance.pay",
  "finance.approve",
  "finance.payables",
  "finance.cash",
  "finance.bank",
  "reports.finance",
  "sales.view",
  "materials.costView",
  "suppliers.view",
];
const base = {
  company: id,
  activity: "",
  actions,
  customers: [{ id, name: "Synthetic Customer" }],
};
let lost = false;
let calls: {
  path: string;
  method: string;
  body: Record<string, unknown> | null;
}[] = [];
beforeEach(() => {
  sessionStorage.clear();
  lost = false;
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, "http://fixture.invalid").pathname.split(
          "/workspace/",
        )[1],
        method = init?.method ?? "GET",
        body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ path, method, body });
      let result: unknown = [];
      if (method === "GET") {
        if(path==="finance/reports/view")result=buildFinanceReport({company:"Synthetic Company",accounts:[{id,partyId:id,kind:"CUSTOMER",name:"Synthetic Customer",number:id,segment:"Reklamcı",city:"İstanbul",district:"Kadıköy",currency:"TRY"}],settlements:[],entries:[{id:source,accountId:id,bookedOn:"2026-11-26",recordedAt:"2026-11-26T00:00:00Z",dueOn:null,debit:"0",credit:"50.00",kind:"COLLECT",effectiveKind:"COLLECT",saleId:null,reference:"REF-01",reason:"Synthetic collection",actor:id,fundId:fund,fund:"Synthetic Cash",method:"CASH",reversesId:null,reversalId:null,sourceJournalId:id,amount:"50.00",allocations:[]}]},financeReportQuery.parse({report:"history",from:"2026-01-01",through:"2026-12-31"}));
        if (path === "finance/b-funds")
          result = [
            {
              id: fund,
              kind: "CASH",
              label: "Synthetic Cash",
              balance: "1000.00",
            },
            {
              id: source,
              kind: "BANK",
              label: "Synthetic Bank",
              balance: "2000.00",
            },
          ];
        if (path === "finance/b-documents")
          result = [
            {
              journalId: source,
              saleId: null,
              accountId: id,
              partyId: id,
              gross: "100.00",
              outstanding: "100.00",
              dueOn: "2026-11-26",
            },
          ];
        if (path === "suppliers") result = [{ id, name: "Synthetic Supplier" }];
        if (path === "finance/history")
          result = {
            items: [
              {
                id,
                journalId: source,
                bookedOn: "2026-11-26",
                kind: "COLLECT",
                amount: "50.00",
                method: "CASH",
                reason: "Synthetic collection",
                reference: "REF-01",
                party: "Synthetic Customer",
                fund: "Synthetic Cash",
                reversesId: null,
                reversalId: null,
              },
            ],
            limited: true,
          };
        if (path === "finance/daily-summary")
          result = {
            collections: "2000.00",
            payments: "500.00",
            cashMovement: "1500.00",
            cash: "1500.00",
          };
        if (path === "finance/other-expenses") result = [];
        if (path?.startsWith("finance/outcome"))
          result = { state: "SUCCEEDED", id };
      } else {
        if (path === "finance/intents") result = { id };
        if (["finance/collect", "finance/pay"].includes(path)) {
          treasuryOperation.parse(body);
          if (lost) throw Error("lost response");
          result = { id };
        }
        if (
          path === "finance/office-expenses" ||
          path === "finance/other-expenses"
        ) {
          expenseCreate.parse(body);
          result = { id };
        }
      }
      return new Response(JSON.stringify(result), { status: 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("loads only the visible overview and disables personnel/kitchen without reads", async () => {
  render(<FinanceDesk {...base} />);
  await screen.findByText("Gecikmiş alacaklar");
  fireEvent.click(screen.getByText("Diğer finans ekranları"));
  expect(calls.map((c) => c.path)).toEqual(["finance/daily-summary"]);
  fireEvent.click(
    screen.getByRole("button", { name: "Kurum İçi Giderler · Personel" }),
  );
  expect(
    (screen.getByRole("button", { name: /Maaş ·/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(calls).toHaveLength(1);
  fireEvent.click(
    screen.getByRole("button", { name: "Kurum İçi Giderler · Mutfak" }),
  );
  expect(
    (screen.getByRole("button", { name: /Çay ·/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
});
async function fill(kind: "collect" | "pay", amount = "50,00") {
  render(<FinanceDesk {...base} entry={{ view: kind, compose: true }} />);
  fireEvent.change(await screen.findByLabelText("İlgili açık belge"), {
    target: { value: source },
  });
  fireEvent.change(screen.getByLabelText("Tutar (TL)"), {
    target: { value: amount },
  });
  fireEvent.change(screen.getByLabelText("Kasa / banka / POS"), {
    target: { value: fund },
  });
  fireEvent.change(screen.getByLabelText("Açıklama"), {
    target: { value: "Synthetic payment" },
  });
  return screen.getByRole("form", {
    name: kind === "collect" ? "Tahsilat giriş formu" : "Ödeme giriş formu",
  });
}
it.each([
  ["collect", "50,00"],
  ["collect", "100,00"],
  ["pay", "50,00"],
  ["pay", "100,00"],
] as const)(
  "uses existing typed %s command for %s with narrow refresh",
  async (kind, amount) => {
    const form = await fill(kind, amount);
    fireEvent.submit(form);
    await screen.findByText(
      /İşlem sunucuda kaydedildi\. Referans:/,
    );
    await waitFor(() =>
      expect(
        calls.filter((c) => c.path === "finance/b-documents"),
      ).toHaveLength(2),
    );
    expect(calls.filter((c) => c.path === `finance/${kind}`)).toHaveLength(1);
    expect(
      calls.some(
        (c) =>
          c.path === "finance/history" || c.path === "finance/daily-summary",
      ),
    ).toBe(false);
    expect(sessionStorage.length).toBe(0);
    expect(calls.filter((c) => c.path === "suppliers")).toHaveLength(
      kind === "pay" ? 1 : 0,
    );
  },
);
it.each(["CASH", "CREDIT"] as const)(
  "preserves %s expense versus payment distinction",
  async (payment) => {
    render(<FinanceDesk {...base} entry={{ view: "expenses" }} />);
    const form = await screen.findByRole("form", { name: "Gider kayıt formu" });
    await screen.findByRole("option", { name: "Synthetic Supplier" });
    fireEvent.change(screen.getByLabelText("Net tutar (TL)"), {
      target: { value: "250,00" },
    });
    fireEvent.change(screen.getByLabelText("KDV tutarı (TL)"), {
      target: { value: "50,00" },
    });
    fireEvent.change(screen.getByLabelText("Ödeme şekli"), {
      target: { value: payment },
    });
    fireEvent.change(screen.getByLabelText("Açıklama"), {
      target: { value: "Synthetic rent" },
    });
    fireEvent.change(screen.getByLabelText("Belge / dekont referansı"), {
      target: { value: "RENT-01" },
    });
    if (payment === "CREDIT") {
      fireEvent.change(screen.getByLabelText("Tedarikçi"), {
        target: { value: id },
      });
      fireEvent.change(screen.getByLabelText("Vade tarihi"), {
        target: { value: "2027-01-01" },
      });
    } else
      fireEvent.change(screen.getByLabelText("Ödeme hesabı"), {
        target: { value: fund },
      });
    fireEvent.submit(form);
    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.path === "finance/office-expenses" && c.method === "POST",
        ),
      ).toBe(true),
    );
    const body = calls.find(
      (c) => c.path === "finance/office-expenses" && c.method === "POST",
    )!.body!;
    expect(body.category).toBe("RENT");
    expect(body.net).toBe("250.00");
    expect(body.fundAccountId).toBe(payment === "CREDIT" ? null : fund);
    expect(calls.some((c) => c.path === "finance/pay")).toBe(false);
  },
);
it("records a supported non-personnel operating expense through its guarded route", async () => {
  render(<FinanceDesk {...base} entry={{ view: "other" }} />);
  const form = await screen.findByRole("form", { name: "Gider kayıt formu" });
  await screen.findByRole("option", { name: "Synthetic Supplier" });
  fireEvent.change(screen.getByLabelText("Net tutar (TL)"), {
    target: { value: "250,00" },
  });
  fireEvent.change(screen.getByLabelText("KDV tutarı (TL)"), {
    target: { value: "50,00" },
  });
  fireEvent.change(screen.getByLabelText("Açıklama"), {
    target: { value: "Synthetic transport" },
  });
  fireEvent.change(screen.getByLabelText("Belge / dekont referansı"), {
    target: { value: "TRANS-01" },
  });
  fireEvent.change(screen.getByLabelText("Ödeme hesabı"), {
    target: { value: fund },
  });
  fireEvent.submit(form);
  await waitFor(() =>
    expect(
      calls.some(
        (c) => c.path === "finance/other-expenses" && c.method === "POST",
      ),
    ).toBe(true),
  );
  const body = calls.find(
    (c) => c.path === "finance/other-expenses" && c.method === "POST",
  )!.body!;
  expect(body.category).toBe("TRANSPORT");
  expect(body.net).toBe("250.00");
  expect(body.fundAccountId).toBe(fund);
  expect(calls.some((c) => c.path === "finance/pay")).toBe(false);
});
it("reconciles a lost response without blindly sending a second economic command", async () => {
  lost = true;
  const form = await fill("collect");
  fireEvent.submit(form);
  fireEvent.submit(form);
  await screen.findByRole("button", { name: "Sonucu sorgula" });
  await screen.findByRole("alert");
  expect(calls.filter((c) => c.path === "finance/collect")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Sonucu sorgula" }));
  await screen.findByText(
    "Sunucu kaydı doğrulandı; ikinci kayıt oluşturulmadı.",
  );
  expect(calls.filter((c) => c.path === "finance/collect")).toHaveLength(1);
});
it("shows paged history from the current report endpoint", async () => {
  render(<FinanceDesk {...base} entry={{ view: "collect" }} />);
  await screen.findByText(/REF-01/);
  expect(screen.getByText(/Filtrelenmiş: 1 kayıt/)).toBeTruthy();
  expect(calls.map((c) => c.path)).toEqual(["finance/reports/view"]);
});
it("shows guard failures instead of fake zero balances", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({ error: "ACCOUNTING_CLOUD_REVIEW_REQUIRED" }),
          { status: 503 },
        ),
    ),
  );
  render(<FinanceDesk {...base} entry={{ view: "collect", compose: true }} />);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "henüz kullanıma açılmadı",
  );
  expect(screen.queryByText("0,00 TL")).toBeNull();
});
it("clears forms on scope and permission change", async () => {
  const view = render(
    <FinanceDesk {...base} entry={{ view: "collect", compose: true }} />,
  );
  await screen.findByLabelText("İlgili açık belge");
  view.rerender(<FinanceDesk {...base} company={fund} actions={[]} />);
  expect(screen.queryByLabelText("İlgili açık belge")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("yetkisi gerekli");
});
it("keeps Istanbul date, decimal preview and partial overdue status deterministic", () => {
  expect(financeToday(new Date("2026-11-25T22:00:00Z"))).toBe("2026-11-26");
  expect(financeDates("Bu hafta", "2026-11-26").from).toBe("2026-11-23");
  expect(remainingPreview("100.00", "100,01")).toBeNull();
  expect(remainingPreview("100.00", "50,10")).toBe("49.90");
  expect(financeMoney("1234.56")).toBe("1.234,56 TL");
  expect(
    expenseStatus(
      {
        status: "UNPAID",
        gross: "100",
        outstanding: "20",
        dueOn: "2026-11-25",
      },
      "2026-11-26",
    ),
  ).toBe("Kısmen ödendi · Vadesi geçti");
});
it("refuses an economic command when its pending reference cannot be persisted", async () => {
  const form = await fill("collect");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  fireEvent.submit(form);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Yeni finans kaydı gönderilmedi",
  );
  expect(
    calls.some(
      (c) => c.path === "finance/intents" || c.path === "finance/collect",
    ),
  ).toBe(false);
});
it.each(['BANK', 'CARD'] as const)('keeps %s method and fund contract distinct', async method => {
  const form = await fill('collect');
  fireEvent.change(screen.getByLabelText('Ödeme yöntemi'), {target:{value:method}});
  // BANK is a real provided option. CARD additionally requires terminal approval.
  if(method === 'BANK') fireEvent.change(screen.getByLabelText('Kasa / banka / POS'),{target:{value:source}});
  if(method === 'CARD') {
    expect(screen.getByRole('checkbox')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
  }
  fireEvent.change(screen.getByLabelText('Belge / banka referansı'), {target:{value:'METHOD-01'}});
  if(method === 'BANK') {
    fireEvent.submit(form);
    await screen.findByText(/İşlem sunucuda kaydedildi\. Referans:/);
    const body=calls.find(c=>c.path==='finance/collect')!.body!;
    expect(body.method).toBe('BANK');expect(body.fundAccountId).toBe(source);
  } else {
    expect(screen.queryByRole('option',{name:/Synthetic Bank/})).toBeNull();
    expect(calls.some(c=>c.path==='finance/collect')).toBe(false);
  }
});
it('shows supplied daily totals and missing fields distinctly instead of filling zeros', async () => {
  render(<FinanceDesk {...base}/>);
  const label=await screen.findByText('Tahsil edilen (POS dahil)');
  expect(label.parentElement?.textContent).toContain('2.000,00 TL');
  expect(screen.getByText('Net nakit hareketi').parentElement?.textContent).toContain('1.500,00 TL');
  expect(screen.getByText('Banka bakiyesi').parentElement?.textContent).toContain('Veri sağlanmadı');
});
