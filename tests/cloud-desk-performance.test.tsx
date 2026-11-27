import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  act,
} from "@testing-library/react";
import { writeFileSync } from "node:fs";
import { CloudDesk } from "../src/components/cloud-desk";
import type { Customer } from "../src/lib/types";
import {
  observeRequests,
  resourceName,
  stats,
  type RequestSample,
} from "./helpers/cloud-performance";

vi.mock("../src/components/auth-form", () => ({ SignOut: () => null }));
vi.mock("../src/components/customer-drawer", () => ({
  CustomerDrawer: ({
    open,
    customer,
    onSave,
  }: {
    open: boolean;
    customer?: Customer;
    onSave: (customer: Customer) => Promise<void>;
  }) =>
    open && customer ? (
      <button
        onClick={() => void onSave({ ...customer, name: "Updated synthetic" })}
      >
        Save synthetic customer
      </button>
    ) : null,
}));
vi.mock("../src/components/supplier-desk", () => ({
  SupplierDesk: () => <div>Supplier fixture</div>,
}));
vi.mock("../src/components/finance-desk", () => ({
  FinanceDesk: () => <div>Finance fixture</div>,
}));
vi.mock("../src/components/purchase-desk", () => ({
  PurchaseDesk: () => null,
}));
vi.mock("../src/components/inventory-desk", () => ({
  InventoryDesk: () => null,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  window.history.replaceState({}, "", window.location.pathname);
});
const stage = process.env.PUSULA_PERF_STAGE ?? "b";
const allActions = [
  "customers.view",
  "customers.edit",
  "customers.create",
  "materials.view",
  "materials.costView",
  "products.view",
  "expenses.view",
  "quotes.view",
  "quotes.create",
  "sales.view",
  "sales.create",
  "suppliers.view",
  "finance.accounts",
];
const customer = {
  id: "customer",
  tenantId: "synthetic",
  legalEntityId: "a",
  name: "Synthetic A",
  email: "",
  segment: "Diğer",
  city: "",
  district: "",
  phone: "",
  taxOffice: "",
  taxId: "",
  contact: "",
  address: "",
  notes: "",
  term: 30,
  active: true,
  version: 1,
  activityId: null,
};

function fixture(
  options: {
    actions?: string[];
    delay?: number;
    transport?: (
      input: string,
      init?: RequestInit,
    ) => Promise<Response | undefined>;
  } = {},
) {
  const samples: RequestSample[] = [];
  const calls: { path: string; init?: RequestInit }[] = [];
  let updated = false;
  const transport = async (input: string, init?: RequestInit) => {
    calls.push({ path: input, init });
    const custom = await options.transport?.(input, init);
    if (custom) return custom;
    if (options.delay)
      await new Promise((resolve) => setTimeout(resolve, options.delay));
    if (init?.method === "PATCH") {
      updated = true;
      return Response.json({ id: "customer" });
    }
    const kind = resourceName(input);
    if (kind === "context")
      return Response.json({
        companies: [
          { id: "a", name: "Company A" },
          { id: "b", name: "Company B" },
        ],
        selectedCompany: input.includes("company=b") ? "b" : "a",
        activities: [],
      });
    if (kind === "capabilities")
      return Response.json({ actions: options.actions ?? allActions });
    if (kind === "bootstrap")
      return Response.json({
        version: 1,
        companies: [
          { id: "a", name: "Company A" },
          { id: "b", name: "Company B" },
        ],
        selectedCompany: input.includes("company=b") ? "b" : "a",
        activities: [],
        actions: options.actions ?? allActions,
        customers: (options.actions ?? allActions).includes("customers.view")
          ? [
              {
                ...customer,
                legalEntityId: input.includes("company=b") ? "b" : "a",
                name:
                  updated && !input.includes("company=b")
                    ? "Updated synthetic"
                    : input.includes("company=b")
                      ? "Synthetic B"
                      : "Synthetic A",
              },
            ]
          : [],
      });
    if (kind === "customers")
      return Response.json([
        {
          ...customer,
          legalEntityId: input.includes("company=b") ? "b" : "a",
          name:
            updated && !input.includes("company=b")
              ? "Updated synthetic"
              : input.includes("company=b")
                ? "Synthetic B"
                : "Synthetic A",
        },
      ]);
    return Response.json([]);
  };
  vi.stubGlobal("fetch", vi.fn(observeRequests(transport, samples)));
  return { samples, calls };
}

async function ready() {
  await screen.findByText("Synthetic A");
  for (const name of ["Finans ve Satış", "Kurum İçi Finans", "Personel Yönetimi", "Üretim ve Operasyon", "Yönetim"]) {
    const group = screen.getByRole("button", {name});
    if (group.getAttribute("aria-expanded") === "false") fireEvent.click(group);
  }
}
async function edit() {
  fireEvent.click(screen.getByRole("button", { name: "Detay / Düzenle" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Save synthetic customer" }),
  );
  await screen.findByText("Updated synthetic");
}

it("measures ten isolated openings and customer updates using actual CloudDesk effects", async () => {
  const runs: {
    openingMs: number;
    updateMs: number;
    opening: RequestSample[];
    update: RequestSample[];
  }[] = [];
  for (let i = 0; i < 10; i++) {
    const f = fixture({ delay: 5 });
    const start = performance.now();
    render(<CloudDesk />);
    await ready();
    const openingMs = performance.now() - start;
    const opening = [...f.samples];
    expect(opening.filter((r) => r.method === "GET")).toHaveLength(
      stage === "baseline" ? 8 : stage === "a" ? 2 : stage === "b" ? 1 : 3,
    );
    const updateStart = performance.now();
    await edit();
    const updateMs = performance.now() - updateStart;
    const update = f.samples.slice(opening.length);
    expect(update.filter((r) => r.method === "GET")).toHaveLength(
      stage === "baseline" ? 7 : stage === "p01" ? 2 : 1,
    );
    expect(update.filter((r) => r.method === "PATCH")).toHaveLength(1);
    runs.push({ openingMs, updateMs, opening, update });
    cleanup();
  }
  writeFileSync(
    `reports/PUSULA_PHASE1_${stage.toUpperCase()}_20261126.json`,
    JSON.stringify(
      {
        stage,
        environment:
          "Vitest/jsdom, synthetic fetch responses, 5ms transport delay, no DB/network/auth; not production latency",
        sql: "not measured",
        runs,
        statistics: {
          openingMs: stats(runs.map((r) => r.openingMs)),
          customerUpdateMs: stats(runs.map((r) => r.updateMs)),
          openingGET: stats(
            runs.map(
              (r) =>
                r.opening.filter((x: RequestSample) => x.method === "GET")
                  .length,
            ),
          ),
          refreshGET: stats(
            runs.map(
              (r) =>
                r.update.filter((x: RequestSample) => x.method === "GET")
                  .length,
            ),
          ),
        },
      },
      null,
      2,
    ),
  );
});

it("does not fetch lists without their view permission", async () => {
  const f = fixture({ actions: [] });
  render(<CloudDesk />);
  await screen.findByText("Bu modülü görüntüleme yetkiniz yok.");
  expect(f.samples.map((s) => s.resource)).toEqual(["bootstrap"]);
});

// P01 and P02 assertions are enabled at their implementation checkpoint.
if (stage !== "baseline") {
  it("loads catalog lazily and never represents unloaded KPI counts as zero", async () => {
    const f = fixture();
    render(<CloudDesk />);
    await ready();
    expect(f.samples.some((s) => s.resource === "catalog")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Malzemeler" }));
    await waitFor(() =>
      expect(f.samples.filter((s) => s.resource === "catalog")).toHaveLength(1),
    );
    expect(f.samples.filter((s) => s.resource === "bootstrap")).toHaveLength(1);
  });
  it("loads document names on the list but defers costing dependencies until the editor", async () => {
    let resolveProducts: (response: Response) => void = () => {};
    const f = fixture({
      transport: async (input) =>
        input.includes("/products?")
          ? new Promise<Response>((resolve) => {
              resolveProducts = resolve;
            })
          : undefined,
    });
    render(<CloudDesk />);
    await ready();
    expect(screen.getAllByText("Henüz yüklenmedi").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Satışlar" }));
    await screen.findByRole("button", { name: "Yeni satış" });
    expect(f.calls.some((c) => c.path.includes("/catalog?"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Yeni satış" }));
    await screen.findByText("Belge için gerekli kayıtlar yükleniyor…");
    expect(screen.queryByText("Belgeyi Neon'a kaydet")).toBeNull();
    await waitFor(() =>
      expect(f.calls.some((c) => c.path.includes("/products?"))).toBe(true),
    );
    await act(async () => {
      resolveProducts(Response.json([]));
    });
    await screen.findByText("Belgeyi Neon'a kaydet");
    expect(f.calls.filter((c) => c.path.includes("/catalog?"))).toHaveLength(1);
    expect(f.calls.filter((c) => c.path.includes("/expenses?"))).toHaveLength(
      1,
    );
  });
}

if (!["baseline", "p01"].includes(stage)) {
  it("does not mask bootstrap authorization failure with a legacy fallback", async () => {
    const f = fixture({
      transport: async () =>
        Response.json({ error: "FORBIDDEN" }, { status: 403 }),
    });
    render(<CloudDesk />);
    await screen.findByRole("alert");
    expect(f.calls.map((c) => resourceName(c.path))).toEqual(["bootstrap"]);
    expect(screen.queryByText("Synthetic A")).toBeNull();
  });
  it("handles zero accessible companies without issuing business reads", async () => {
    const f = fixture({
      transport: async (input) =>
        resourceName(input) === "bootstrap"
          ? Response.json({
              companies: [],
              activities: [],
              selectedCompany: null,
              actions: [],
              customers: [],
            })
          : undefined,
    });
    render(<CloudDesk />);
    await screen.findByText("Erişilebilir firma bulunamadı.");
    expect(f.samples).toHaveLength(1);
  });
  it("never shows late activities from a previously selected company", async () => {
    let resolveB: (response: Response) => void = () => {};
    const companies = [
      { id: "a", name: "Company A" },
      { id: "b", name: "Company B" },
    ];
    const f = fixture({
      transport: async (input) => {
        if (input.includes("bootstrap?company=b"))
          return new Promise<Response>((resolve) => {
            resolveB = resolve;
          });
        if (resourceName(input) === "bootstrap")
          return Response.json({
            companies,
            selectedCompany: "a",
            activities: [
              { id: "act-a", name: "Activity A", legalEntityId: "a" },
            ],
            actions: allActions,
            customers: [customer],
          });
      },
    });
    render(<CloudDesk />);
    await ready();
    fireEvent.change(screen.getByLabelText("Şirket"), {
      target: { value: "b" },
    });
    await waitFor(() =>
      expect(f.calls.some((c) => c.path.includes("bootstrap?company=b"))).toBe(
        true,
      ),
    );
    expect(screen.queryByRole("option", { name: "Activity A" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Şirket"), {
      target: { value: "a" },
    });
    await ready();
    await act(async () => {
      resolveB(
        Response.json({
          companies,
          selectedCompany: "b",
          activities: [{ id: "act-b", name: "Activity B", legalEntityId: "b" }],
          actions: allActions,
          customers: [],
        }),
      );
    });
    expect(screen.queryByRole("option", { name: "Activity B" })).toBeNull();
    expect(screen.getByRole("option", { name: "Activity A" })).toBeTruthy();
  });
  it("aborts old GETs and ignores a late response after changing company", async () => {
    let resolveA: (r: Response) => void = () => {};
    const f = fixture({
      transport: async (input) =>
        input.includes("customers?company=a")
          ? new Promise<Response>((resolve) => {
              resolveA = resolve;
            })
          : undefined,
    });
    render(<CloudDesk />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Arşivle" }));
    await waitFor(() =>
      expect(f.calls.some((c) => c.path.includes("customers?company=a"))).toBe(
        true,
      ),
    );
    fireEvent.change(screen.getByLabelText("Şirket"), {
      target: { value: "b" },
    });
    await screen.findByText("Synthetic B");
    const old = f.calls.find((c) => c.path.includes("customers?company=a"));
    expect(old?.init?.signal?.aborted).toBe(true);
    await act(async () => {
      resolveA(Response.json([customer]));
    });
    expect(screen.queryByText("Synthetic A")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("clears old sensitive rows and open customer details on company switch", async () => {
    fixture();
    render(<CloudDesk />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Detay / Düzenle" }));
    expect(screen.getByText("Save synthetic customer")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Şirket"), {
      target: { value: "b" },
    });
    expect(screen.queryByText("Synthetic A")).toBeNull();
    expect(screen.queryByText("Save synthetic customer")).toBeNull();
    await screen.findByText("Synthetic B");
  });
  it("clears protected data after a refreshed list returns forbidden", async () => {
    let reads = 1; // The initial customers are now supplied by bootstrap.
    fixture({
      transport: async (input, init) => {
        if (
          input.includes("/customers?") &&
          (init?.method ?? "GET") === "GET" &&
          ++reads > 1
        )
          return Response.json({ error: "FORBIDDEN" }, { status: 403 });
      },
    });
    render(<CloudDesk />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Arşivle" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("Synthetic A")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Detay / Düzenle" }),
    ).toBeNull();
  });
  it("refreshes only customers even after other lists have been loaded; writes have no signal", async () => {
    const f = fixture();
    render(<CloudDesk />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Malzemeler" }));
    await waitFor(() =>
      expect(f.samples.some((s) => s.resource === "catalog")).toBe(true),
    );
    fireEvent.click(screen.getByRole("button", { name: "Müşteriler" }));
    await ready();
    const before = f.samples.length;
    await edit();
    expect(
      f.samples
        .slice(before)
        .filter((s) => s.method === "GET")
        .map((s) => s.resource),
    ).toEqual(["customers"]);
    expect(
      f.calls.find((c) => c.init?.method === "PATCH")?.init?.signal,
    ).toBeUndefined();
  });
}

it("counts the nonblocking public FX request separately from bootstrap and never duplicates it on company change", async () => {
  const f = fixture({actions:[...allActions,'exchange.view'],transport:async(input)=>input.startsWith('/api/exchange-rate')?Response.json({rate:{source:'tcmb',value:50,eurValue:55,publishedAt:'2026-11-26',fetchedAt:'2026-11-26T13:00:00Z'},stale:false}):undefined});
  render(<CloudDesk/>);await ready();
  await waitFor(()=>expect(f.calls.filter(c=>c.path.startsWith('/api/exchange-rate'))).toHaveLength(1));
  expect(f.calls.filter(c=>c.path.startsWith('/api/cloud/'))).toHaveLength(1);
  await edit();
  expect(f.calls.filter(c=>c.path.startsWith('/api/exchange-rate'))).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Şirket'),{target:{value:'b'}});
  await screen.findByText('Synthetic B');
  expect(f.calls.filter(c=>c.path.startsWith('/api/exchange-rate'))).toHaveLength(1);
});

it('denies the internal finance navigation without leaving the current authorized screen or fetching finance',async()=>{const f=fixture({actions:['customers.view']});render(<CloudDesk/>);await ready();const before=f.calls.length;fireEvent.click(screen.getByRole('button',{name:'Finansal Genel Bakış'}));expect(screen.getByText('Finans görüntüleme yetkisi gerekli.')).toBeTruthy();expect(screen.getByText('Synthetic A')).toBeTruthy();expect(f.calls.length).toBe(before);});
it('groups cloud navigation without fetching on collapse or expansion',async()=>{const f=fixture();render(<CloudDesk/>);await screen.findByText('Synthetic A');const count=f.calls.length;for(const name of ['Finans ve Satış','Kurum İçi Finans','Personel Yönetimi','Üretim ve Operasyon','Yönetim']){const toggle=screen.getByRole('button',{name});expect(toggle.getAttribute('aria-expanded')).toBe('false');fireEvent.click(toggle);expect(toggle.getAttribute('aria-expanded')).toBe('true');fireEvent.click(toggle);expect(toggle.getAttribute('aria-expanded')).toBe('false');}expect(f.calls).toHaveLength(count);});
it('restores only the cloud screen identifier with all groups closed',async()=>{fixture();const view=render(<CloudDesk/>);await screen.findByText('Synthetic A');fireEvent.click(screen.getByRole('button',{name:'Personel Yönetimi'}));fireEvent.click(screen.getByRole('button',{name:'Personel Listesi'}));view.unmount();render(<CloudDesk/>);expect(await screen.findByRole('heading',{name:'Personel Listesi',level:1})).toBeTruthy();for(const name of ['Finans ve Satış','Kurum İçi Finans','Personel Yönetimi','Üretim ve Operasyon','Yönetim'])expect(screen.getByRole('button',{name}).getAttribute('aria-expanded')).toBe('false');});
it('uses the existing finance component for authorized internal finance navigation',async()=>{const f=fixture();render(<CloudDesk/>);await ready();const before=f.calls.length;fireEvent.click(screen.getByRole('button',{name:'Kurum İçi Giderler'}));expect(screen.getByText('Finance fixture')).toBeTruthy();expect(f.calls.length).toBe(before);fireEvent.click(screen.getByRole('button',{name:'Personel Genel Bakış'}));expect(screen.getAllByRole('button',{current:'page'})).toHaveLength(1);});

it("opens personnel design without fetching sensitive employee data or adding a bootstrap request", async () => {
  const f=fixture();render(<CloudDesk/>);await ready();const count=f.calls.length;
  fireEvent.click(screen.getByRole("button",{name:"Personel Genel Bakış"}));
  expect(screen.getByRole("heading",{name:"Personel Genel Bakış",level:1})).toBeTruthy();
  expect(screen.getByRole("button",{name:"Personel Genel Bakış"}).getAttribute("aria-current")).toBe("page");
  expect(screen.getAllByRole("button",{current:"page"})).toHaveLength(1);
  expect(screen.getByRole("button",{name:"Personel Yönetimi"}).getAttribute("aria-expanded")).toBe("true");
  expect(f.calls).toHaveLength(count);
  fireEvent.click(screen.getByRole("button",{name:"Yeni personel ekle"}));
  expect(screen.getByRole("button",{name:"Personel kaydet"}).hasAttribute("disabled")).toBe(true);
  expect(f.calls).toHaveLength(count);
});
