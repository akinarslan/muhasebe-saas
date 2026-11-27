export const APPEARANCE_RULES = {
  key: "pusula.appearance.v1",
  fontSizes: [14, 16, 18, 20],
  scales: [90, 100, 110, 115, 125, 130, 150],
  densities: ["compact", "normal", "comfortable"],
  themes: ["light", "dark"],
  defaults: { version: 1, fontSize: 16, scale: 100, density: "normal", theme: "light" },
} as const;
export type AppearancePreferences = {
  version: 1;
  fontSize: 14 | 16 | 18 | 20;
  scale: 90 | 100 | 110 | 115 | 125 | 130 | 150;
  density: "compact" | "normal" | "comfortable";
  theme: "light" | "dark";
};
export const DEFAULT_APPEARANCE: AppearancePreferences = APPEARANCE_RULES.defaults;

// Self-contained functions are also serialized into the pre-paint script below.
export function normalizeAppearance(value: unknown, rules = APPEARANCE_RULES): AppearancePreferences {
  const p = value && typeof value === "object" ? value as Record<string, unknown> : {};
  if (p.version !== 1) return { ...rules.defaults };
  return {
    version: 1,
    fontSize: rules.fontSizes.includes(p.fontSize as AppearancePreferences["fontSize"]) ? p.fontSize as AppearancePreferences["fontSize"] : rules.defaults.fontSize,
    scale: rules.scales.includes(p.scale as AppearancePreferences["scale"]) ? p.scale as AppearancePreferences["scale"] : rules.defaults.scale,
    density: rules.densities.includes(p.density as AppearancePreferences["density"]) ? p.density as AppearancePreferences["density"] : rules.defaults.density,
    theme: rules.themes.includes(p.theme as AppearancePreferences["theme"]) ? p.theme as AppearancePreferences["theme"] : rules.defaults.theme,
  };
}

export function applyAppearance(p: AppearancePreferences, root = document.documentElement) {
  root.style.setProperty("--ui-scale", String(p.scale / 100));
  root.style.setProperty("--ui-text-factor", String(p.fontSize / 16));
  root.dataset.density = p.density;
  root.dataset.theme = p.theme;
}

export function parseAppearance(raw: string | null, legacyTheme: string | null): AppearancePreferences {
  try { return normalizeAppearance(raw ? JSON.parse(raw) : { ...DEFAULT_APPEARANCE, theme: legacyTheme === "dark" ? "dark" : "light" }); }
  catch { return { ...DEFAULT_APPEARANCE }; }
}

// Static program only: no stored/user text is interpolated into executable JS.
export const APPEARANCE_BOOTSTRAP = `(()=>{const rules=${JSON.stringify(APPEARANCE_RULES)};const normalize=${normalizeAppearance.toString()};const apply=${applyAppearance.toString()};let p={...rules.defaults};try{const raw=localStorage.getItem(rules.key);p=normalize(raw?JSON.parse(raw):{...rules.defaults,theme:localStorage.getItem('pusula.theme')==='dark'?'dark':'light'},rules)}catch{}apply(p,document.documentElement)})()`;
