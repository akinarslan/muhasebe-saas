export const permissionModules = {
  payroll: { view: "Maaş finansı görüntüle", accrue: "Maaş tahakkuk ettir", pay: "Maaş öde", adjust: "Ek kazanç tahakkuk ettir", reverse: "Maaş işlemi ters kayıt" },
  employeeAdvance: { view: "Personel avansı görüntüle", issue: "Avans ver", offset: "Avans mahsup et", return: "Avans iadesi al", reverse: "Avans ters kayıt" },
  employeeWorkFund: { view: "İş parası görüntüle", issue: "İş parası ver", expense: "İş parası harcaması", return: "İş parası iadesi", reverse: "İş parası ters kayıt" },
  employeeReimbursement: { view: "Personel masraf borcu görüntüle", create: "Personel masrafı oluştur", pay: "Personel masrafını öde", reverse: "Personel masrafı ters kayıt" },
  employeeFinance: { "history.view": "Personel finans geçmişi", "reports.view": "Personel finans raporu", "reports.export": "Personel finans PDF, XLSX ve CSV dışa aktar" },
  employees: {
    view: "Personel görüntüle", create: "Personel ekle", edit: "Personel düzenle", deactivate: "Personel durumunu değiştir",
    "sensitive.view": "Personel IBAN ve özel not görüntüle", "sensitive.manage": "Personel özel alan düzenle",
    "departments.manage": "Departman yönet", "salary.view": "Maaş geçmişi görüntüle", "salary.manage": "Maaş dönemi ekle",
    "reports.view": "Personel raporu görüntüle", export: "Personel dışa aktar",
  },
  expenseCategories: { view: "Gider kategorisi görüntüle", manage: "Gider kategorisi yönet", "sensitive.view": "Hassas gider görüntüle", "sensitive.manage": "Hassas gider yönet" },
  expenseInvoices: { view: "Fatura dönemini görüntüle", manage: "Fatura dönemini yönet" },
  receipts: {
    view: "Mal kabul görüntüle",
    create: "Mal kabul taslağı oluştur",
    edit: "Mal kabul taslağı düzenle",
    post: "Mal kabul kesinleştir",
    cancel: "Mal kabul taslağı iptal",
    reverse: "Mal kabul ters kayıt",
    costView: "Lot edinim maliyetini gör",
  },
  suppliers: {
    view: "Tedarikçi görüntüle",
    create: "Tedarikçi oluştur",
    edit: "Tedarikçi düzenle/pasifleştir",
  },
  supplierMaterials: { manage: "Tedarikçi malzeme eşleştirmesi" },
  supplierOffers: {
    view: "Teklif görüntüle",
    create: "Teklif sürümü oluştur",
    history: "Teklif geçmişi",
    costView: "Tedarikçi fiyatını gör",
  },
  purchases: {
    view: "Satın alma siparişi görüntüle",
    create: "Satın alma siparişi oluştur",
    edit: "Satın alma taslağını düzenle",
    approve: "Satın alma siparişini onayla",
    cancel: "Satın alma siparişini iptal et",
    costView: "Satın alma maliyetini gör",
  },
  activities: { manage: "Faaliyet tanımla" },
  customers: {
    view: "Görüntüle",
    create: "Ekle",
    edit: "Düzenle",
    export: "Dışa aktar",
  },
  sales: {
    view: "Görüntüle",
    create: "Oluştur",
    edit: "Düzenle",
    discount: "İndirim yap",
    approve: "Onayla",
    cancel: "İptal et",
  },
  materials: {
    edit: "Malzeme bilgisini düzenle",
    view: "Görüntüle",
    costView: "USD alış maliyetini gör",
    costEdit: "USD alış maliyetini değiştir",
    create: "Ekle",
    variants: "Varyant yönet",
    history: "Fiyat geçmişi",
  },
  exchange: {
    view: "Görüntüle",
    manual: "Manuel kur gir",
    approve: "Manuel kuru onayla",
  },
  products: { view: "Görüntüle", create: "Ekle", edit: "Düzenle" },
  expenses: { view: "Görüntüle", create: "Ekle", edit: "Düzenle" },
  quotes: {
    view: "Görüntüle",
    create: "Oluştur / revize et",
    approve: "Onayla",
  },
  imports: {
    view: "Önizlemeyi görüntüle",
    create: "Önizleme oluştur",
    confirm: "İçe aktarmayı onayla",
  },
  finance: {
    accounts: "Cari görüntüle",
    collect: "Tahsilat oluştur",
    payables: "Borç görüntüle",
    pay: "Ödeme oluştur",
    cash: "Kasa görüntüle",
    bank: "Banka görüntüle",
    approve: "İşlem onayla",
  },
  stock: {
    locationsManage: "Depo tanımla",
    movementsView: "Stok hareketi görüntüle",
    view: "Görüntüle",
    receive: "Giriş",
    issue: "Çıkış",
    adjust: "Düzeltme",
  },
  production: {
    view: "Görüntüle",
    create: "İş emri oluştur",
    update: "Durum değiştir",
    approve: "Onayla",
  },
  reports: {
    view: "Görüntüle",
    export: "Dışa aktar",
    finance: "Finansal rapor",
  },
  users: {
    view: "Kullanıcı görüntüle",
    invite: "Davet et",
    deactivate: "Pasifleştir",
    roles: "Rol ata",
    permissions: "Özel izin yönet",
    audit: "Denetim kayıtları",
    sessions: "Oturum sonlandır",
  },
} as const;
export const moduleLabels: Record<string, string> = {
  payroll:"Maaş ve tahakkuk",employeeAdvance:"Maaş avansları",employeeWorkFund:"Personel iş parası",employeeReimbursement:"Personel masraf borçları",employeeFinance:"Personel finans geçmişi ve raporları",
  employees: "Personel yönetimi", expenseCategories: "Gider kategorileri", expenseInvoices: "Fatura dönemleri",
  receipts: "Mal kabul",
  suppliers: "Tedarikçiler",
  supplierMaterials: "Tedarikçi malzemeleri",
  supplierOffers: "Tedarikçi teklifleri",
  purchases: "Satın alma siparişleri",
  activities: "Faaliyetler",
  products: "Ürünler",
  expenses: "Gider türleri",
  quotes: "Teklifler",
  imports: "Veri aktarımı",
  customers: "Müşteriler",
  sales: "Satışlar",
  materials: "Malzemeler",
  exchange: "Döviz",
  finance: "Cari ve finans",
  stock: "Stok",
  production: "Üretim",
  reports: "Raporlar",
  users: "Kullanıcı yönetimi",
};
export const permissions = Object.entries(permissionModules).flatMap(
  ([module, actions]) =>
    Object.entries(actions).map(([action, label]) => ({
      id: `${module}.${action}`,
      label,
      module,
    })),
);
export const roleTemplates = [
  {
    id: "MASTER",
    name: "Master Admin",
    permissions: permissions.map((p) => p.id),
  },
  {
    id: "ACCOUNTANT",
    name: "Muhasebe",
    permissions: [
      "customers.view",
      "customers.create",
      "customers.edit",
      "sales.view",
      "materials.view",
      "materials.costView",
      "exchange.view",
      "finance.accounts",
      "finance.collect",
      "finance.payables",
      "finance.pay",
      "finance.cash",
      "finance.bank",
      "reports.view",
      "reports.finance",
    ],
  },
  {
    id: "SALES",
    name: "Satış",
    permissions: [
      "customers.view",
      "customers.create",
      "customers.edit",
      "sales.view",
      "sales.create",
      "sales.edit",
      "materials.view",
      "exchange.view",
    ],
  },
  {
    id: "PRODUCTION",
    name: "Üretim",
    permissions: ["materials.view", "production.view", "production.update"],
  },
  {
    id: "PURCHASING",
    name: "Depo / Satın Alma",
    permissions: [
      "materials.view",
      "materials.costView",
      "materials.create",
      "materials.variants",
      "stock.view",
      "stock.receive",
      "stock.issue",
    ],
  },
  {
    id: "REPORTER",
    name: "Rapor görüntüleyici",
    permissions: ["reports.view"],
  },
];
export type Scope = {
  kind: "OWN" | "ACTIVITY" | "LEGAL_ENTITY" | "TENANT";
  tenantId: string;
  legalEntityId: string | null;
  activityId: string | null;
  department?: string | null;
  amountLimit?: string | null;
  requiresApproval?: boolean;
};
export type Resource = {
  tenantId: string;
  legalEntityId?: string | null;
  activityId?: string | null;
  createdById?: string | null;
  department?: string;
  amount?: string;
  approved?: boolean;
};
export type Grant = {
  permissionId: string;
  effect: "ALLOW" | "DENY";
  source: "ROLE" | "OVERRIDE";
  scope: Scope;
};
