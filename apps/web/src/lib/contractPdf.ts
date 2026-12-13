export interface ContractPdfInput {
  contractCode: string;
  contractTitle: string;
  contractType?: string | null;
  contractDate?: string | null;
  startDate: string;
  endDate: string;
  contractMonths: number;
  serviceType?: string | null;
  billingCycle?: string | null;
  noticePeriodDays?: number | null;
  companyName: string;
  contactPerson?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  billingAddress?: string | null;
  serviceLocation?: string | null;
  quoteCode?: string | null;
  quotationVersion?: number | null;
  requestCode?: string | null;
  surveyCode?: string | null;
  salesExecutiveName?: string | null;
  lineItems: Array<{
    designation?: string;
    description: string;
    quantity: number;
    unitPrice: number;
    billingUnit?: string;
  }>;
  totalManpower: number;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  monthlyAmount: number;
  contractValue: number;
  paymentTerms?: string | null;
  paymentDueDays?: number | null;
  scopeOfServices?: string | null;
  dutyHours?: string | null;
  attendanceRequirements?: string | null;
  replacementPolicy?: string | null;
  clientResponsibilities?: string | null;
  agencyResponsibilities?: string | null;
  slaRequirements?: string | null;
  terminationConditions?: string | null;
  renewalConditions?: string | null;
  additionalTerms?: string | null;
  customerRepName?: string | null;
  customerRepDesignation?: string | null;
  companyRepName?: string | null;
  companyRepDesignation?: string | null;
  customerSignedAt?: string | null;
  companySignedAt?: string | null;
  branding?: {
    name?: string;
    legalName?: string;
    tagline?: string;
    email?: string | null;
    phone?: string | null;
    website?: string | null;
    logoUrl?: string | null;
  } | null;
}

function esc(val: unknown): string {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function inr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(amount || 0));
}

export function openContractPdfWindow(c: ContractPdfInput) {
  const win = window.open("", "_blank", "width=980,height=820");
  if (!win) {
    throw new Error("Pop-up blocked. Please allow pop-ups to preview or download the contract PDF.");
  }

  const brandName = esc(c.branding?.name || "RajCommando Security");
  const legalName = esc(c.branding?.legalName || brandName);
  const tagline = esc(c.branding?.tagline || "Smarter Security. Stronger Protection.");
  const logoHtml = c.branding?.logoUrl
    ? `<img src="${esc(c.branding.logoUrl)}" alt="${brandName}" style="height:48px;width:48px;object-fit:contain;border-radius:8px;border:1px solid #e2e8f0;padding:2px;background:#fff;" />`
    : `<div style="height:48px;width:48px;border-radius:10px;background:#081426;color:#D4AF37;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;">S</div>`;

  const rowsHtml = c.lineItems
    .map((li, idx) => {
      const total = Number(li.quantity || 0) * Number(li.unitPrice || 0);
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <div style="font-weight:600;color:#0f172a;">${esc(li.designation || li.description)}</div>
            ${li.designation ? `<div style="font-size:11px;color:#64748b;">${esc(li.description)}</div>` : ""}
          </td>
          <td style="text-align:right;">${li.quantity}</td>
          <td>${esc(li.billingUnit || "Per Month")}</td>
          <td style="text-align:right;">${inr(li.unitPrice)}</td>
          <td style="text-align:right;font-weight:600;">${inr(total)}</td>
        </tr>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Service Contract ${esc(c.contractCode)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 0; padding: 32px; background: #fff; line-height: 1.45; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #081426; padding-bottom: 16px; margin-bottom: 20px; }
    .brand { display: flex; gap: 12px; align-items: center; }
    .brand h1 { margin: 0; font-size: 20px; color: #081426; }
    .brand p { margin: 2px 0 0; font-size: 12px; color: #64748b; }
    .meta { text-align: right; font-size: 12px; }
    .meta h2 { margin: 0 0 4px; font-size: 16px; color: #2563EB; text-transform: uppercase; letter-spacing: 0.04em; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
    .box { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; background: #f8fafc; font-size: 12px; }
    .box h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
    .box p { margin: 2px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 12px; }
    th { background: #081426; color: #fff; text-align: left; padding: 8px 10px; font-size: 11px; text-transform: uppercase; }
    td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; vertical-align: top; }
    .summary-wrap { display: flex; justify-content: flex-end; margin-bottom: 18px; }
    .summary { width: 320px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; background: #f8fafc; font-size: 12px; }
    .summary-row { display: flex; justify-content: space-between; padding: 3px 0; }
    .summary-total { border-top: 1px solid #cbd5e1; margin-top: 6px; padding-top: 6px; font-weight: 700; font-size: 13.5px; color: #081426; }
    .section { margin-bottom: 14px; font-size: 12px; }
    .section h4 { margin: 0 0 4px; font-size: 12px; color: #081426; text-transform: uppercase; letter-spacing: 0.03em; }
    .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 28px; padding-top: 16px; border-top: 1px solid #cbd5e1; font-size: 12px; }
    .sig-box { border: 1px dashed #cbd5e1; border-radius: 8px; padding: 14px; min-height: 110px; }
    @media print { body { padding: 16px; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${logoHtml}
      <div>
        <h1>${brandName}</h1>
        <p>${legalName} · ${tagline}</p>
        ${c.branding?.email || c.branding?.phone ? `<p>${esc(c.branding?.email || "")} ${c.branding?.phone ? "· " + esc(c.branding.phone) : ""}</p>` : ""}
      </div>
    </div>
    <div class="meta">
      <h2>${esc(c.contractType || "Security Services Agreement")}</h2>
      <div><strong>Contract ID:</strong> ${esc(c.contractCode)}</div>
      <div><strong>Date:</strong> ${esc(c.contractDate || c.startDate)}</div>
      <div><strong>Term:</strong> ${esc(c.startDate)} to ${esc(c.endDate)} (${c.contractMonths} mo)</div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h3>Client / Customer Details</h3>
      <p><strong>${esc(c.companyName)}</strong></p>
      ${c.contactPerson ? `<p>Contact: ${esc(c.contactPerson)}</p>` : ""}
      ${c.contactPhone || c.contactEmail ? `<p>${esc([c.contactPhone, c.contactEmail].filter(Boolean).join(" · "))}</p>` : ""}
      ${c.billingAddress ? `<p>Billing: ${esc(c.billingAddress)}</p>` : ""}
      ${c.serviceLocation ? `<p>Service Site: ${esc(c.serviceLocation)}</p>` : ""}
    </div>
    <div class="box">
      <h3>Agreement & Reference</h3>
      <p><strong>${esc(c.contractTitle)}</strong></p>
      <p>Quotation Ref: ${esc(c.quoteCode || "—")} (v${c.quotationVersion || 1})</p>
      <p>Request: ${esc(c.requestCode || "—")} ${c.surveyCode ? `· Survey: ${esc(c.surveyCode)}` : ""}</p>
      <p>Service Type: ${esc(c.serviceType || "Manned Guarding")} · Billing: ${esc(c.billingCycle || "monthly")}</p>
      ${c.salesExecutiveName ? `<p>Sales Executive: ${esc(c.salesExecutiveName)}</p>` : ""}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:34px;">#</th>
        <th>Service / Designation</th>
        <th style="text-align:right;width:60px;">Qty</th>
        <th style="width:95px;">Unit</th>
        <th style="text-align:right;width:105px;">Rate</th>
        <th style="text-align:right;width:115px;">Amount</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="summary-wrap">
    <div class="summary">
      <div class="summary-row"><span>Total Approved Manpower</span><strong>${c.totalManpower} Personnel</strong></div>
      <div class="summary-row"><span>Monthly Subtotal</span><span>${inr(c.subtotal)}</span></div>
      ${c.discountAmount > 0 ? `<div class="summary-row"><span>Discount</span><span>-${inr(c.discountAmount)}</span></div>` : ""}
      <div class="summary-row"><span>Taxable Amount</span><span>${inr(c.taxableAmount)}</span></div>
      <div class="summary-row"><span>GST / Tax (${c.taxRate}%)</span><span>${inr(c.taxAmount)}</span></div>
      <div class="summary-row summary-total"><span>Total Monthly Amount</span><span>${inr(c.monthlyAmount)}</span></div>
      <div class="summary-row"><span>Total Contract Value (${c.contractMonths} mo)</span><strong>${inr(c.contractValue)}</strong></div>
    </div>
  </div>

  ${c.scopeOfServices ? `<div class="section"><h4>Scope of Services</h4><p>${esc(c.scopeOfServices)}</p></div>` : ""}
  ${c.paymentTerms ? `<div class="section"><h4>Payment Terms</h4><p>${esc(c.paymentTerms)} (Due within ${c.paymentDueDays ?? 15} days)</p></div>` : ""}
  ${c.dutyHours || c.attendanceRequirements ? `<div class="section"><h4>Duty Hours & Attendance</h4><p>${esc([c.dutyHours, c.attendanceRequirements].filter(Boolean).join(" · "))}</p></div>` : ""}
  ${c.replacementPolicy ? `<div class="section"><h4>Guard Replacement Policy</h4><p>${esc(c.replacementPolicy)}</p></div>` : ""}
  ${c.agencyResponsibilities ? `<div class="section"><h4>Security Agency Responsibilities</h4><p>${esc(c.agencyResponsibilities)}</p></div>` : ""}
  ${c.clientResponsibilities ? `<div class="section"><h4>Client Responsibilities</h4><p>${esc(c.clientResponsibilities)}</p></div>` : ""}
  ${c.slaRequirements ? `<div class="section"><h4>Service Level Requirements</h4><p>${esc(c.slaRequirements)}</p></div>` : ""}
  ${c.terminationConditions || c.noticePeriodDays != null ? `<div class="section"><h4>Termination & Notice Period</h4><p>Notice period: ${c.noticePeriodDays ?? 30} days. ${esc(c.terminationConditions || "")}</p></div>` : ""}
  ${c.renewalConditions ? `<div class="section"><h4>Renewal Conditions</h4><p>${esc(c.renewalConditions)}</p></div>` : ""}
  ${c.additionalTerms ? `<div class="section"><h4>Additional Terms & Conditions</h4><p>${esc(c.additionalTerms)}</p></div>` : ""}

  <div class="sig-grid">
    <div class="sig-box">
      <strong>For ${esc(c.companyName)} (Customer)</strong>
      <p style="margin-top:28px;">Name: ${esc(c.customerRepName || "______________________")}</p>
      <p>Designation: ${esc(c.customerRepDesignation || "______________________")}</p>
      <p>Date: ${esc(c.customerSignedAt || "______________________")}</p>
    </div>
    <div class="sig-box">
      <strong>For ${brandName} (Security Agency)</strong>
      <p style="margin-top:28px;">Name: ${esc(c.companyRepName || "______________________")}</p>
      <p>Designation: ${esc(c.companyRepDesignation || "______________________")}</p>
      <p>Date: ${esc(c.companySignedAt || "______________________")}</p>
    </div>
  </div>

  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
