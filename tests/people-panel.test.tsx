import { afterEach, describe, it, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { PeoplePanel } from "@/components/people-panel";
const employee = {
  id: "employee",
  number: 1,
  name: "Synthetic employee",
  phone: "",
  email: "",
  departmentId: null,
  jobTitle: "Synthetic role",
  startedOn: "2026-11-01",
  endedOn: null,
  active: true,
  version: 1,
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe("HR lazy isolated UI", () => {
  it("clears an open sensitive card when a subsequent list request is forbidden", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(
          url.includes("page=1")
            ? { ok: false, json: async () => ({ error: "FORBIDDEN" }) }
            : {
                ok: true,
                json: async () =>
                  url.includes("/employees/employee?")
                    ? {
                        employee,
                        privateData: {
                          iban: "TR000000000000000000000099",
                          notes: "Synthetic protected note",
                        },
                      }
                    : {
                        rows: [employee],
                        departments: [],
                        capabilities: ["sensitive.view"],
                        hasMore: true,
                      },
              },
        ),
      ),
    );
    render(<PeoplePanel company="company" activity="" />);
    await screen.findByText("Synthetic employee");
    fireEvent.click(screen.getByText("Kartı aç"));
    await screen.findByText("Synthetic protected note");
    fireEvent.click(screen.getByText("Sonraki"));
    await screen.findByRole("alert");
    expect(screen.queryByText("Synthetic protected note")).toBeNull();
    expect(screen.queryByText(/TR000000000000000000000099/)).toBeNull();
  });
  it("uses the existing card tabs and keyboard navigation for authorized salary history", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve({
          ok: true,
          json: async () =>
            url.includes("/employees/employee?")
              ? {
                  employee,
                  salaries: [
                    {
                      id: "salary",
                      amount: "40000.00",
                      currency: "TRY",
                      validFrom: "2026-11-01",
                      validTo: null,
                      paymentDay: 5,
                      reason: "Synthetic history",
                    },
                  ],
                }
              : {
                  rows: [employee],
                  departments: [],
                  capabilities: ["salary.view"],
                  hasMore: false,
                },
        }),
      ),
    );
    render(<PeoplePanel company="company" activity="" />);
    await screen.findByText("Synthetic employee");
    fireEvent.click(screen.getByText("Kartı aç"));
    await screen.findByRole("tab", { name: "Maaş Takibi" });
    expect(screen.queryByText("Maaş geçmişi")).toBeNull();
    const general = screen.getByRole("tab", { name: "Genel Bilgiler" });
    general.focus();
    fireEvent.keyDown(general, { key: "ArrowRight" });
    expect(
      screen
        .getByRole("tab", { name: "Maaş Takibi" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    await screen.findByText(/40\.000,00/);
    expect(screen.queryByText("Özel bilgiler")).toBeNull();
  });
  it("loads only requested personnel and hides absent sensitive DTO", async () => {
    const fetcher = vi.fn().mockImplementation((url: string) =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve(
            url.includes("/employee?")
              ? { employee }
              : {
                  rows: [employee],
                  departments: [],
                  capabilities: [],
                  hasMore: false,
                },
          ),
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<PeoplePanel company="company" activity="" />);
    await screen.findByText("Synthetic employee");
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ employee }),
    });
    fireEvent.click(screen.getByText("Kartı aç"));
    await screen.findByText(/Personel kartı/);
    expect(screen.queryByText("Maaş geçmişi")).toBeNull();
    expect(screen.queryByText("Özel bilgiler")).toBeNull();
    expect(localStorage.getItem("employee")).toBeNull();
  });
  it("aborts pending GET on unmount", async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((_u, init) => {
        signal = init.signal;
        return new Promise(() => {});
      }),
    );
    const ui = render(<PeoplePanel company="company" activity="" />);
    await waitFor(() => expect(signal).toBeDefined());
    ui.unmount();
    expect(signal?.aborted).toBe(true);
  });
  it("keeps metadata drafts payment balances unknown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve({
          ok: true,
          json: async () =>
            url.includes("/invoices")
              ? {
                  rows: [
                    {
                      id: "invoice",
                      categoryName: "Electricity",
                      provider: "Synthetic utility",
                      serviceYear: 2026,
                      serviceMonth: 11,
                      gross: "6100",
                      dueOn: "2026-11-30",
                      paid: null,
                      outstanding: null,
                      status: "DRAFT",
                    },
                  ],
                }
              : { rows: [] },
        }),
      ),
    );
    render(<PeoplePanel company="company" activity="" mode="invoices" />);
    await screen.findByText("Synthetic utility");
    expect(screen.getAllByText("Bilinmiyor")).toHaveLength(2);
  });
});
