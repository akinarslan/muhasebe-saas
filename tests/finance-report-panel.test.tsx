import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { FinanceReportPanel } from "../src/components/finance-report-panel";
import {
  buildFinanceReport,
  financeReportQuery,
  type FinanceSnapshot,
} from "../src/lib/finance-reports";
vi.mock("../src/components/step-up-verification", () => ({
  StepUpVerification: () => null,
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const id = "00000000-0000-4000-8000-000000000001";
const snapshot: FinanceSnapshot = {
  company: "Sentetik",
  accounts: [
    {
      id,
      partyId: id,
      kind: "CUSTOMER",
      currency: "TRY",
      name: "Gizli olmayan sentetik cari",
      number: "C-1",
      segment: "Reklamcı",
      city: "İstanbul",
      district: "Kadıköy",
    },
  ],
  entries: [],
  settlements: [],
};
const bundle = buildFinanceReport(
  snapshot,
  financeReportQuery.parse({ from: "2026-01-01", through: "2026-12-31" }),
);
const props = {
  company: id,
  activity: "",
  principal: "actor",
  actions: ["finance.accounts", "reports.export"],
  view: "receivables",
  revision: 0,
  open: vi.fn(),
};
it("sends filters to the server and resets page", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(bundle));
  vi.stubGlobal("fetch", fetch);
  render(<FinanceReportPanel {...props} />);
  await screen.findByText("Müşteri alacakları", { exact: true });
  fireEvent.change(screen.getByLabelText("İl", { exact: true }), {
    target: { value: "İstanbul" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Filtreleri uygula" }));
  await waitFor(() =>
    expect(fetch.mock.calls.at(-1)?.[0]).toContain("city=%C4%B0stanbul"),
  );
  expect(fetch.mock.calls.at(-1)?.[0]).toContain("page=0");
});
it("does not display old rows when a later scope is still loading", async () => {
  const populated = {
    ...bundle,
    rows: [{ id: "r", party: "Eski scope hassas cari" }],
    columns: [{ key: "party", label: "Cari", type: "text" }],
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(populated))
    .mockImplementation(() => new Promise(() => {}));
  vi.stubGlobal("fetch", fetch);
  const ui = render(<FinanceReportPanel {...props} />);
  await screen.findByText("Eski scope hassas cari");
  ui.rerender(
    <FinanceReportPanel
      {...props}
      company="00000000-0000-4000-8000-000000000002"
    />,
  );
  expect(screen.queryByText("Eski scope hassas cari")).toBeNull();
});
it("does not create a file after export revocation", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(bundle))
    .mockResolvedValueOnce(
      Response.json({ error: "FORBIDDEN" }, { status: 403 }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<FinanceReportPanel {...props} />);
  await screen.findByText("Müşteri alacakları", { exact: true });
  fireEvent.click(screen.getByRole("button", { name: "CSV indir" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "yetkiniz yok",
  );
  expect(fetch.mock.calls[1][1].cache).toBe("no-store");
  expect(screen.queryByText("Müşteri alacakları", { exact: true })).toBeNull();
});
it("discards an export body that finishes after the company changes", async () => {
  let finish!: (b: Blob) => void;
  const body = new Promise<Blob>((resolve) => {
    finish = resolve;
  });
  const create = vi.fn();
  const NativeUrl = URL;
  vi.stubGlobal(
    "URL",
    class extends NativeUrl {
      static createObjectURL = create;
      static revokeObjectURL = vi.fn();
    },
  );
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(bundle))
    .mockResolvedValueOnce({ ok: true, blob: () => body })
    .mockResolvedValue(Response.json(bundle));
  vi.stubGlobal("fetch", fetch);
  const ui = render(<FinanceReportPanel {...props} />);
  await screen.findByText("Müşteri alacakları", { exact: true });
  fireEvent.click(screen.getByRole("button", { name: "CSV indir" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  ui.rerender(
    <FinanceReportPanel
      {...props}
      company="00000000-0000-4000-8000-000000000002"
    />,
  );
  finish(new Blob(["stale"]));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  expect(create).not.toHaveBeenCalled();
});
