"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { APPEARANCE_RULES, DEFAULT_APPEARANCE, applyAppearance, normalizeAppearance, parseAppearance, type AppearancePreferences } from "@/lib/appearance";

const EVENT = "pusula:appearance";
type Snapshot = { preferences: AppearancePreferences; storageError: boolean };
const serverSnapshot: Snapshot = { preferences: DEFAULT_APPEARANCE, storageError: false };
let snapshot = serverSnapshot;
let lastRaw: string | null | undefined;
let lastTheme: string | null | undefined;

function getSnapshot() {
  try {
    const raw = localStorage.getItem(APPEARANCE_RULES.key), theme = localStorage.getItem("pusula.theme");
    if (raw !== lastRaw || theme !== lastTheme) {
      snapshot = { preferences: parseAppearance(raw, theme), storageError: false };
      lastRaw = raw; lastTheme = theme;
    }
  } catch { /* Keep the current in-memory preference if storage is unavailable. */ }
  return snapshot;
}
function subscribe(notify: () => void) {
  window.addEventListener(EVENT, notify); window.addEventListener("storage", notify);
  return () => { window.removeEventListener(EVENT, notify); window.removeEventListener("storage", notify); };
}
export function updateAppearance(patch: Partial<AppearancePreferences>) {
  const preferences = normalizeAppearance({ ...getSnapshot().preferences, ...patch });
  let storageError = false;
  try {
    const raw = JSON.stringify(preferences);
    localStorage.setItem(APPEARANCE_RULES.key, raw);
    lastRaw = raw;
    localStorage.setItem("pusula.theme", preferences.theme);
    lastTheme = preferences.theme;
  } catch { storageError = true; }
  snapshot = { preferences, storageError };
  applyAppearance(preferences);
  window.dispatchEvent(new Event(EVENT));
}
export function useAppearance() {
  return useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);
}
export function AppearanceRuntime() {
  const { preferences } = useAppearance();
  useEffect(() => { applyAppearance(getSnapshot().preferences); }, [preferences]);
  return null;
}

export function AppearanceMenu() {
  const ref = useRef<HTMLDetailsElement>(null);
  return <details className="appearance-menu" ref={ref} onKeyDown={e => {
    if (e.key === "Escape") { ref.current?.removeAttribute("open"); ref.current?.querySelector("summary")?.focus(); }
  }}>
    <summary aria-label="Kullanıcı görünüm menüsü">Aa <span>Görünüm</span></summary>
    <nav aria-label="Kullanıcı görünüm seçenekleri">
      <Link href="/settings/appearance" prefetch={false}>Görünüm ve Erişilebilirlik</Link>
      <Link href="/account/security" prefetch={false}>Hesap güvenliği</Link>
    </nav>
  </details>;
}

export function AppearancePanel() {
  const { preferences: p, storageError } = useAppearance();
  return <section className="appearance-panel" aria-labelledby="appearance-title">
    <header><h1 id="appearance-title">Görünüm ve Erişilebilirlik</h1><p>Metinleri ve çalışma alanını size uygun hale getirin. Tercihleriniz bu tarayıcıda, demo ve bulut ekranlarında ortak kullanılır.</p></header>
    <div className="appearance-controls">
      <label>Yazı boyutu<select value={p.fontSize} onChange={e => updateAppearance({ fontSize: Number(e.target.value) as AppearancePreferences["fontSize"] })}>
        {([ [14, "Küçük"], [16, "Normal"], [18, "Büyük"], [20, "Çok büyük"] ] as const).map(([value, title]) => <option value={value} key={value}>{title} · {value} px</option>)}
      </select><small>Yalnızca metin boyutunu değiştirir.</small></label>
      <label>Arayüz ölçeği<select value={p.scale} onChange={e => updateAppearance({ scale: Number(e.target.value) as AppearancePreferences["scale"] })}>
        {APPEARANCE_RULES.scales.map(value => <option value={value} key={value}>%{value}</option>)}
      </select><small>Öğeleri ve boşlukları birlikte ölçekler. Tarayıcı yakınlaştırması da kullanılabilir.</small></label>
      <label>Tablo yoğunluğu<select value={p.density} onChange={e => updateAppearance({ density: e.target.value as AppearancePreferences["density"] })}>
        <option value="compact">Kompakt</option><option value="normal">Normal</option><option value="comfortable">Rahat</option>
      </select></label>
      <label>Tema<select value={p.theme} onChange={e => updateAppearance({ theme: e.target.value as AppearancePreferences["theme"] })}>
        <option value="light">Açık</option><option value="dark">Koyu</option>
      </select></label>
    </div>
    <section className="appearance-preview" aria-labelledby="appearance-preview-title">
      <h2 id="appearance-preview-title">Canlı önizleme</h2>
      <p>Net bilgiler, rahat bir çalışma alanı.</p><small>Firma, tarih ve işlem açıklamaları</small>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Önizleme tablosu">
        <table><thead><tr><th>Müşteri</th><th>Durum</th><th>Tutar</th></tr></thead><tbody><tr><td>Örnek firma</td><td>Aktif</td><td>1.250,00 TL</td></tr><tr><td>Örnek müşteri</td><td>Bekliyor</td><td>750,00 TL</td></tr></tbody></table>
      </div>
      <label>Örnek form alanı<input placeholder="İşlem açıklaması" /></label>
    </section>
    <button className="btn btn-outline" onClick={() => updateAppearance(DEFAULT_APPEARANCE)}>Varsayılan ayarlara dön</button>
    {storageError && <p role="alert">Tercihleriniz bu oturumda uygulandı, ancak tarayıcıya kaydedilemedi.</p>}
  </section>;
}
