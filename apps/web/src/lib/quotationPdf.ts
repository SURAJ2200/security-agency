export interface QuotationPdfInput {
  quoteCode: string;
  versionNumber?: number;
  quotationDate?: string | null;
  validUntil?: string | null;
  serviceTitle?: string | null;
  serviceStartDate?: string | null;
  contractMonths?: number | null;
  billingCycle?: string | null;
  companyName: string;
  contactPerson?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  serviceLocation?: string | null;
  requestCode?: string | null;
  leadCode?: string | null;
  surveyCode?: string | null;
  salesExecutiveName?: string | null;
  lineItems: Array<{
    designation?: string;
    description: string;
    quantity: number;
    unitPrice: number;
    billingUnit?: string;
  }>;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  monthlyTotal: number;
  contractTotal: number;
  paymentTerms?: string | null;
  serviceTerms?: string | null;
  notes?: string | null;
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

function escapeHtml(val: unknown): string {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatCurrencyINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(amount || 0));
}

export function openQuotationPdfWindow(q: QuotationPdfInput) {
  const win = window.open("", "_blank", "width=960,height=800");
  if (!win) {
    throw new Error("Pop-up blocked. Please allow pop-ups to download the quotation PDF.");
  }

  const brandName = escapeHtml(q.branding?.name || "RajCommando Security");
  const legalName = escapeHtml(q.branding?.legalName || brandName);
  const tagline = escapeHtml(q.branding?.tagline || "Smarter Security. Stronger Protection.");
  const logoHtml = q.branding?.logoUrl
    ? `<img src="${escapeHtml(q.branding.logoUrl)}" alt="${brandName}" style="height:48px;width:48px;object-fit:contain;border-radius:8px;border:1px solid #e2e8f0;padding:2px;background:#fff;" />`
    : `<div style="height:48px;width:48px;border-radius:10px;background:#081426;color:#D4AF37;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;">S</div>`;

  const rowsHtml = q.lineItems
    .map((item, idx) => {
      const amount = Number(item.quantity || 0) * Number(item.unitPrice || 0);
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <div style="font-weight:600;color:#0f172a;">${escapeHtml(item.designation || item.description)}</div>
            ${item.designation ? `<div style="font-size:11px;color:#64748b;">${escapeHtml(item.description)}</div>` : ""}
          </td>
          <td style="text-align:right;">${item.quantity}</td>
          <td>${escapeHtml(item.billingUnit || "Per Month")}</td>
          <td style="text-align:right;">${formatCurrencyINR(item.unitPrice)}</td>
          <td style="text-align:right;font-weight:600;">${formatCurrencyINR(amount)}</td>
        </tr>
      `;
    })
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Quotation ${escapeHtml(q.quoteCode)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 0; padding: 32px; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #081426; padding-bottom: 18px; margin-bottom: 22px; }
    .brand { display: flex; gap: 12px; align-items: center; }
    .brand h1 { margin: 0; font-size: 20px; color: #081426; }
    .brand p { margin: 2px 0 0; font-size: 12px; color: #64748b; }
    .meta { text-align: right; font-size: 12px; }
    .meta h2 { margin: 0 0 4px; font-size: 18px; color: #2563EB; letter-spacing: 0.04em; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px; }
    .box { border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; background: #f8fafc; }
    .box h3 { margin: 0 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .box p { margin: 3px 0; font-size: 12.5px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12.5px; }
    th { background: #081426; color: #fff; text-align: left; padding: 9px 10px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    td { border-bottom: 1px solid #e2e8f0; padding: 9px 10px; vertical-align: top; }
    .summary-wrap { display: flex; justify-content: flex-end; margin-bottom: 22px; }
    .summary { width: 320px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 16px; background: #f8fafc; font-size: 12.5px; }
    .summary-row { display: flex; justify-content: space-between; padding: 4px 0; }
    .summary-total { border-top: 1px solid #cbd5e1; margin-top: 6px; padding-top: 8px; font-weight: 700; font-size: 14px; color: #081426; }
    .terms { border-top: 1px solid #e2e8f0; padding-top: 14px; font-size: 12px; color: #334155; }
    .terms h4 { margin: 8px 0 4px; font-size: 12px; color: #081426; }
    @media print { body { padding: 16px; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${logoHtml}
      <div>
        <h1>${brandName}</h1>
        <p>${legalName} · ${tagline}</p>
        ${q.branding?.email || q.branding?.phone ? `<p>${escapeHtml(q.branding?.email || "")} ${q.branding?.phone ? "· " + escapeHtml(q.branding.phone) : ""}</p>` : ""}
      </div>
    </div>
    <div class="meta">
      <h2>QUOTATION</h2>
      <div><strong>Quote ID:</strong> ${escapeHtml(q.quoteCode)} (v${q.versionNumber || 1})</div>
      <div><strong>Date:</strong> ${escapeHtml(q.quotationDate || new Date().toISOString().slice(0, 10))}</div>
      <div><strong>Valid Until:</strong> ${escapeHtml(q.validUntil || "—")}</div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h3>Prepared For</h3>
      <p><strong>${escapeHtml(q.companyName)}</strong></p>
      ${q.contactPerson ? `<p>Attn: ${escapeHtml(q.contactPerson)}</p>` : ""}
      ${q.contactPhone || q.contactEmail ? `<p>${escapeHtml([q.contactPhone, q.contactEmail].filter(Boolean).join(" · "))}</p>` : ""}
      ${q.serviceLocation ? `<p>${escapeHtml(q.serviceLocation)}</p>` : ""}
    </div>
    <div class="box">
      <h3>Service & Reference</h3>
      <p><strong>${escapeHtml(q.serviceTitle || "Manned Guarding & Security Services")}</strong></p>
      <p>Request: ${escapeHtml(q.requestCode || "—")} ${q.surveyCode ? `· Survey: ${escapeHtml(q.surveyCode)}` : ""} ${q.leadCode ? `· Lead: ${escapeHtml(q.leadCode)}` : ""}</p>
      <p>Start Date: ${escapeHtml(q.serviceStartDate || "—")} · Duration: ${q.contractMonths || 12} months (${escapeHtml(q.billingCycle || "monthly")})</p>
      ${q.salesExecutiveName ? `<p>Sales Executive: ${escapeHtml(q.salesExecutiveName)}</p>` : ""}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:36px;">#</th>
        <th>Service / Designation</th>
        <th style="text-align:right;width:64px;">Qty</th>
        <th style="width:100px;">Unit</th>
        <th style="text-align:right;width:110px;">Unit Rate</th>
        <th style="text-align:right;width:120px;">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="summary-wrap">
    <div class="summary">
      <div class="summary-row"><span>Subtotal</span><span>${formatCurrencyINR(q.subtotal)}</span></div>
      ${q.discountAmount > 0 ? `<div class="summary-row"><span>Discount</span><span>-${formatCurrencyINR(q.discountAmount)}</span></div>` : ""}
      <div class="summary-row"><span>Taxable Amount</span><span>${formatCurrencyINR(q.taxableAmount)}</span></div>
      <div class="summary-row"><span>GST / Tax (${q.taxRate}%)</span><span>${formatCurrencyINR(q.taxAmount)}</span></div>
      <div class="summary-row summary-total"><span>Monthly Grand Total</span><span>${formatCurrencyINR(q.monthlyTotal)}</span></div>
      <div class="summary-row"><span>Total Contract Value (${q.contractMonths || 12} mo)</span><strong>${formatCurrencyINR(q.contractTotal)}</strong></div>
    </div>
  </div>

  <div class="terms">
    ${q.paymentTerms ? `<h4>Payment Terms</h4><p>${escapeHtml(q.paymentTerms)}</p>` : ""}
    ${q.serviceTerms ? `<h4>Service Terms &amp; Conditions</h4><p>${escapeHtml(q.serviceTerms)}</p>` : ""}
    ${q.notes ? `<h4>Additional Notes</h4><p>${escapeHtml(q.notes)}</p>` : ""}
  </div>

  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
