import {
  LayoutDashboard,
  CalendarDays,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  FileText,
  Users,
  Landmark,
  CalendarClock,
  ChartNoAxesCombined,
} from "lucide-react";
import type { FinanceView } from "./cloud/finance-ui";
export const internalFinanceNavigation = [
  { label: "Finansal Genel Bakış", view: "overview", icon: LayoutDashboard },
  { label: "Müşteri Alacakları", view: "receivables", icon: ArrowDownLeft },
  { label: "Tedarikçi Borçları", view: "payables", icon: ArrowUpRight },
  { label: "Cari Hesap Ekstreleri", view: "statement", icon: FileText },
  { label: "Günlük Finans Takibi", view: "daily", icon: CalendarDays },
  { label: "Tahsilatlar", view: "collect", icon: ArrowDownLeft },
  { label: "Ödemeler", view: "pay", icon: ArrowUpRight },
  { label: "Kurum İçi Giderler", view: "planning", icon: Receipt },
  { label: "Faturalar", view: "invoices", icon: FileText },
  { label: "Personel Giderleri", view: "personnel", icon: Users },
  { label: "Kasa ve Banka", view: "funds", icon: Landmark },
  { label: "Ödeme ve Vade Takvimi", view: "calendar", icon: CalendarClock },
  { label: "Nakit Akışı", view: "cashflow", icon: ChartNoAxesCombined },
] satisfies {
  label: string;
  view: FinanceView;
  icon: typeof LayoutDashboard;
}[];
