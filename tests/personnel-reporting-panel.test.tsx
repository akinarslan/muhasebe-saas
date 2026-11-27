// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { PersonnelReportingPanel } from "@/components/personnel-reporting-panel";
const company = "00000000-0000-4000-8000-000000000001",
  person = "00000000-0000-4000-8000-000000000002";
const bundle = (name = "Hassas sentetik satır") => ({
  periods: [],
  annual: null,
  statement: null,
  hasMore: false,
  document: {
    title: "Rapor",
    company: "Sentetik",
    from: "2026-11-01",
    through: "2026-11-30",
    generatedAt: "2026-11-27",
    scope: "Yetkili",
    notice: "Canonical",
    sheets: [
      {
        name: "Özet",
        columns: [{ key: "name", label: "Ad", type: "text" }],
        rows: [{ name }],
      },
    ],
  },
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});
it("preparation performs GET only and view permission does not expose export buttons", async () => {
  const fetcher = vi.fn(async (input: RequestInfo | URL) =>
    Response.json(
      String(input).includes("capabilities")
        ? { permissions: ["payroll.view"] }
        : bundle(),
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  render(
    <PersonnelReportingPanel
      company={company}
      activity=""
      employees={[{ id: person, name: "Sentetik" }]}
    />,
  );
  await screen.findByText("Hassas sentetik satır");
  expect(screen.queryByRole("button", { name: "Excel XLSX indir" })).toBeNull();
  expect(
    fetcher.mock.calls.every(([input]) =>
      String(input).includes("/employee-finance/"),
    ),
  ).toBe(true);
  expect(localStorage.length).toBe(0);
});
it("focus revalidates permissions and clears previously authorized sensitive data on revoke", async () => {
  let revoked = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      revoked
        ? Response.json({ error: "FORBIDDEN" }, { status: 403 })
        : Response.json(
            String(input).includes("capabilities")
              ? { permissions: ["employeeFinance.reports.export"] }
              : bundle(),
          ),
    ),
  );
  render(
    <PersonnelReportingPanel company={company} activity="" employees={[]} />,
  );
  await screen.findByText("Hassas sentetik satır");
  revoked = true;
  fireEvent.focus(window);
  await waitFor(() =>
    expect(screen.queryByText("Hassas sentetik satır")).toBeNull(),
  );
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "Excel XLSX indir" })).toBeNull();
});
it("changing a filter aborts the previous GET and ignores its late sensitive response", async () => {
  let resolveOld: ((response: Response) => void) | undefined;
  const signals: AbortSignal[] = [];
  let reads = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("capabilities"))
        return Promise.resolve(Response.json({ permissions: [] }));
      signals.push(init!.signal as AbortSignal);
      if (++reads === 1)
        return new Promise<Response>((resolve) => {
          resolveOld = resolve;
        });
      return Promise.resolve(Response.json(bundle("Güncel kapsam")));
    }),
  );
  render(
    <PersonnelReportingPanel company={company} activity="" employees={[]} />,
  );
  fireEvent.change(screen.getByLabelText("Maaş ayı"), {
    target: { value: "12" },
  });
  await screen.findByText("Güncel kapsam");
  expect(signals[0].aborted).toBe(true);
  resolveOld!(Response.json(bundle("ESKİ HASSAS YANIT")));
  await waitFor(() =>
    expect(screen.queryByText("ESKİ HASSAS YANIT")).toBeNull(),
  );
});
it("company-key remount aborts requests and removes previous scope values immediately", async () => {
  const signals: AbortSignal[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      signals.push(init!.signal as AbortSignal);
      return Response.json(
        String(input).includes("capabilities")
          ? { permissions: [] }
          : bundle(
              String(input).includes(company) ? "Eski firma" : "Yeni firma",
            ),
      );
    }),
  );
  const view = render(
    <PersonnelReportingPanel
      key={company}
      company={company}
      activity=""
      employees={[]}
    />,
  );
  await screen.findByText("Eski firma");
  const before = signals.length;
  view.rerender(
    <PersonnelReportingPanel
      key={person}
      company={person}
      activity=""
      employees={[]}
    />,
  );
  expect(screen.queryByText("Eski firma")).toBeNull();
  await screen.findByText("Yeni firma");
  expect(signals.slice(0, before).every((signal) => signal.aborted)).toBe(true);
});
