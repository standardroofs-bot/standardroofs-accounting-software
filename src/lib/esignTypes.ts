export type FieldType =
  | "signature"
  | "initials"
  | "stamp"
  | "name"
  | "date"
  | "text"
  | "checkbox";

export type DocumentCategory =
  | "QUOTATION_BOQ"
  | "WORK_ORDER"
  | "HR_EMPLOYEE"
  | "HR_OFFER_LETTER"
  | "HANDOVER_CERTIFICATE"
  | "SITE_HANDOVER"
  | "FABRICATION_DRAWING"
  | "AMC_WARRANTY"
  | "GENERAL";

export interface SignerRole {
  name: string;
  color: string;
}

export interface DocumentField {
  id: string;
  type: FieldType;
  role: string;
  label: string;
  required: boolean;
  page: number; // 1-indexed
  pageNumber?: number; // alias compatibility
  x: number; // normalized 0..1 relative to page width
  y: number; // normalized 0..1 from top of page
  width: number; // normalized 0..1
  height: number; // normalized 0..1
}

export const CATEGORY_LABELS: Record<string, string> = {
  QUOTATION_BOQ: "Quotation / BOQ Approval",
  WORK_ORDER: "Work Order / Contract",
  HR_EMPLOYEE: "HR & Employee Onboarding",
  HR_OFFER_LETTER: "HR Offer & Employment",
  HANDOVER_CERTIFICATE: "Site Handover & Measurement",
  SITE_HANDOVER: "Site Handover & Measurement",
  FABRICATION_DRAWING: "Fabrication / Truss Drawing",
  AMC_WARRANTY: "Warranty & AMC Agreement",
  GENERAL: "General Document",
};

export const ROLE_COLORS = [
  "#4F46E5", // Indigo (Client / Employee)
  "#0F766E", // Teal (Standard Roofs Director)
  "#0369A1", // Sky (Site Engineer / PM)
  "#7C3AED", // Violet (Architect / Consultant)
  "#B45309", // Amber (Vendor / Sub-contractor)
];

export const FIELD_TYPE_META: Record<
  FieldType,
  { label: string; defaultWidth: number; defaultHeight: number }
> = {
  signature: { label: "Signature", defaultWidth: 0.24, defaultHeight: 0.085 },
  initials: { label: "Initials", defaultWidth: 0.12, defaultHeight: 0.06 },
  stamp: { label: "Company Stamp", defaultWidth: 0.18, defaultHeight: 0.1 },
  name: { label: "Full Name", defaultWidth: 0.22, defaultHeight: 0.042 },
  date: { label: "Date Signed", defaultWidth: 0.16, defaultHeight: 0.042 },
  text: { label: "Text Input", defaultWidth: 0.24, defaultHeight: 0.045 },
  checkbox: { label: "Checkbox", defaultWidth: 0.036, defaultHeight: 0.032 },
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let val = bytes;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val >= 10 || i === 0 ? Math.round(val) : val.toFixed(1)} ${units[i]}`;
}
