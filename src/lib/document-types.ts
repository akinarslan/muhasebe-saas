export type DocumentParty = {
  name: string;
  contact?: string;
  address?: string;
  phone?: string;
  email?: string;
  taxOffice?: string;
  taxId?: string;
  website?: string;
  activity?: string;
};
export type DocumentLine = {
  description: string;
  quantity: string;
  unit: string;
  width: string;
  height: string;
  unitPrice: string;
  discount: string;
  net: string;
  vat: string;
  total: string;
};
export type DocumentBase = {
  reference: string;
  number: string;
  date: string;
  revision: number;
  demo: boolean;
  draft: boolean;
  company: DocumentParty;
  customer: DocumentParty;
  lines: DocumentLine[];
  totals: {
    net: string;
    discount: string | null;
    vat: string;
    total: string;
    paid: string | null;
    remaining: string | null;
    currency: string;
  };
  notes: string;
  paymentTerms: string;
  validUntil: string;
  deliveryOn: string;
  status: string;
  warnings: string[];
};
export type InternalCost = {
  rows: {
    description: string;
    quantity: string;
    unitPrice: string;
    cost: string;
    currency: string;
  }[];
  totalCost: string;
  salesNet: string;
  estimatedProfit: string;
  rate: string;
  calculatedAt: string;
  targetPercent: string;
};
export type CustomerDocument = DocumentBase & { audience: "customer" };
export type InternalDocument = DocumentBase & {
  audience: "internal";
  internal: InternalCost;
};
export type PrintableDocument = CustomerDocument | InternalDocument;
