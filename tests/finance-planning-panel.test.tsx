import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FinancePlanningPanel } from "../src/components/finance-planning-panel";
import type { PlanningReport } from "../src/lib/finance-planning";
afterEach(cleanup);
const report: PlanningReport = {
  asOf: "2026-11-28",
  from: "2026-11-01",
  through: "2026-11-30",
  next: null,
  items: [],
  funds: [
    {
      id: "fund",
      label: "Sentetik kasa",
      currency: "TRY",
      opening: "100000",
      cashIn: "0",
      cashOut: "0",
      closing: "100000",
    },
  ],
  totals: [
    {
      currency: "TRY",
      incoming: "80000",
      outgoing: "140000",
      overdueIn: "1",
      overdueOut: "2",
      undatedIn: "3",
      undatedOut: "4",
    },
  ],
};
it("renders separate actual and expected cash without inventing income", async () => {
  const call = vi.fn().mockResolvedValue(report);
  render(
    <FinancePlanningPanel
      mode="cashflow"
      scopeKey="a"
      revision={0}
      call={call}
    />,
  );
  expect(await screen.findByText("40000.00 TRY")).toBeTruthy();
  expect(
    screen.getByText(/Gecikmiş ve vadesiz tutarlar tahmine eklenmez/),
  ).toBeTruthy();
  expect(call).toHaveBeenCalledTimes(1);
});
it("does not retain a previous scope report or late response", async () => {
  let release!: (r: PlanningReport) => void;
  const call = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<PlanningReport>((r) => {
          release = r;
        }),
    )
    .mockResolvedValue({ ...report, funds: [], totals: [] });
  const ui = render(
    <FinancePlanningPanel
      mode="cashflow"
      scopeKey="a"
      revision={0}
      call={call}
    />,
  );
  ui.rerender(
    <FinancePlanningPanel
      mode="cashflow"
      scopeKey="b"
      revision={0}
      call={call}
    />,
  );
  await screen.findByText("Açık kayıt bulunamadı.");
  release(report);
  await waitFor(() => expect(call).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("Sentetik kasa")).toBeNull();
});
it("pages server data and hides prior rows while filters reload", async () => {
  const call = vi
    .fn()
    .mockResolvedValueOnce({
      ...report,
      next: "00000000-0000-4000-8000-000000000001",
    })
    .mockResolvedValue({ ...report, totals: [] });
  render(
    <FinancePlanningPanel
      mode="calendar"
      scopeKey="a"
      revision={0}
      call={call}
    />,
  );
  await screen.findByText("80000.00 TRY");
  fireEvent.click(screen.getByRole("button", { name: "Sonraki sayfa" }));
  await waitFor(() =>
    expect(call.mock.calls[1][0]).toContain(
      "after=00000000-0000-4000-8000-000000000001",
    ),
  );
  await waitFor(() => expect(screen.queryByText("80000.00 TRY")).toBeNull());
});
