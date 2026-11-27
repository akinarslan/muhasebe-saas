// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { EmployeeFinancePanel } from "@/components/employee-finance-panel";
const id = "00000000-0000-4000-8000-000000000001";
let posts: object[] = [];
beforeEach(() => {
  posts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const p = String(input);
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        return Response.json({ id });
      }
      if (p.includes("capabilities"))
        return Response.json({
          permissions: ["payroll.view", "payroll.accrue"],
        });
      if (p.includes("outcome")) return Response.json({ id: null });
      return Response.json({ items: [], hasMore: false });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("offers authorized historical advances for offset without selecting unknown or closed balances", async () => {
  const open="00000000-0000-4000-8000-000000000002";
  const fetcher=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=String(input);
    if(init?.method==='POST')posts.push(JSON.parse(String(init.body)));
    if(url.includes('capabilities'))return Response.json({permissions:['payroll.view','employeeAdvance.view','employeeAdvance.offset']});
    if(url.includes('domain=advance'))return Response.json({items:[
      {id:open,employeeId:id,kind:'ADVANCE',amount:'100',balance:'75',bookedOn:'2026-10-01',reversalId:null},
      {id:'closed',employeeId:id,kind:'ADVANCE',amount:'100',balance:'0',bookedOn:'2026-10-02',reversalId:null},
      {id:'unknown',employeeId:id,kind:'ADVANCE',amount:'100',balance:null,bookedOn:'2026-10-03',reversalId:null},
    ],hasMore:false});
    if(url.includes('events?'))return Response.json({items:[{id,employeeId:id,kind:'ACCRUE',amount:'40000',balance:'40000',bookedOn:'2026-11-25',reversalId:null}],hasMore:false});
    return Response.json({items:[],hasMore:false});
  });
  vi.stubGlobal('fetch',fetcher);
  render(<EmployeeFinancePanel company={id} activity="" employees={[{id,name:'Synthetic'}]} employeeId={id} preset={{action:'OFFSET',targetId:id}}/>);
  const picker=await screen.findByLabelText('Mahsup edilecek avans');
  await waitFor(()=>expect(picker.querySelector(`option[value="${open}"]`)).toBeTruthy());
  await waitFor(()=>expect((screen.getByLabelText('Kaynak kayıt') as HTMLSelectElement).value).toBe(id));
  expect((picker.querySelector('option[value="closed"]') as HTMLOptionElement).disabled).toBe(true);
  expect((picker.querySelector('option[value="unknown"]') as HTMLOptionElement).disabled).toBe(true);
  expect(fetcher.mock.calls.some(([url])=>String(url).includes('domain=advance')&&String(url).includes('from=2000-01-01'))).toBe(true);
  expect(posts).toHaveLength(0);
});
it("does not post before explicit economic confirmation; cancel preserves ledger", async () => {
  render(
    <EmployeeFinancePanel
      company={id}
      activity=""
      employees={[{ id, name: "Synthetic" }]}
      employeeId={id}
    />,
  );
  await waitFor(() =>
    expect(screen.getByRole("option", { name: "Maaş tahakkuku" })).toBeTruthy(),
  );
  fireEvent.change(screen.getByLabelText("Tutar (TRY)"), {
    target: { value: "40000" },
  });
  fireEvent.change(screen.getByLabelText("Açıklama"), {
    target: { value: "Synthetic approval" },
  });
  fireEvent.submit(
    screen.getByRole("button", { name: "İşlemi incele" }).closest("form")!,
  );
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  expect(posts).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
  expect(posts).toHaveLength(0);
  expect(screen.queryByRole("alertdialog")).toBeNull();
});
it("submits exactly once after review and waits for persistence success", async () => {
  render(
    <EmployeeFinancePanel
      company={id}
      activity=""
      employees={[{ id, name: "Synthetic" }]}
      employeeId={id}
    />,
  );
  await waitFor(() =>
    expect(screen.getByRole("option", { name: "Maaş tahakkuku" })).toBeTruthy(),
  );
  fireEvent.change(screen.getByLabelText("Tutar (TRY)"), {
    target: { value: "40000" },
  });
  fireEvent.change(screen.getByLabelText("Açıklama"), {
    target: { value: "Synthetic approval" },
  });
  fireEvent.submit(
    screen.getByRole("button", { name: "İşlemi incele" }).closest("form")!,
  );
  fireEvent.click(screen.getByRole("button", { name: "Onayla ve kaydet" }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain(
      "İşlem kaydedildi",
    ),
  );
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({
    confirmed: true,
    amount: "40000",
    currency: "TRY",
    employeeId: id,
  });
});
