import Link from "next/link";
import { AppearancePanel } from "@/components/appearance-settings";
export default function AppearancePage() {
  return <main className="appearance-settings-page">
    <nav aria-label="Çalışma alanına dön"><Link href="/" prefetch={false}>PUSULA · Demo</Link><Link href="/app" prefetch={false}>Bulut çalışma alanı</Link></nav>
    <AppearancePanel />
  </main>;
}
