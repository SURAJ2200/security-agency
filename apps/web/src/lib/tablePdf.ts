import { BRAND } from "@sentricore/shared";

export type PdfExportOptions = {
  title: string;
  subtitle?: string;
  filtersSummary?: string;
  headers: string[];
  rows: Array<Array<unknown>>;
  filename: string;
  generatedBy?: string;
  orientation?: "auto" | "portrait" | "landscape";
};

function toWinAnsiSafe(input: unknown): string {
  const raw = input === null || input === undefined ? "" : String(input);
  return raw
    .replace(/\u20B9/g, "Rs. ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u00B7/g, "|")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00D7/g, "x")
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7E]/g, " ")
    .trim();
}

function pdfEscape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapTextToLines(text: string, maxChars: number): string[] {
  const safe = toWinAnsiSafe(text);
  if (!safe) return [""];
  const limit = Math.max(4, maxChars);
  const words = safe.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > limit) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += limit) {
        lines.push(word.slice(i, i + limit));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= limit) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

export function parseCsvRows(csvText: string): { headers: string[]; rows: string[][] } {
  const parsed: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      parsed.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      parsed.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    parsed.push(row);
  }
  const nonEmpty = parsed.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };
  return { headers: nonEmpty[0], rows: nonEmpty.slice(1) };
}

function buildMultiPagePdfDocument(options: PdfExportOptions): Uint8Array {
  const headers = options.headers.map((h) => toWinAnsiSafe(h) || "Column");
  const colCount = Math.max(1, headers.length);
  const useLandscape =
    options.orientation === "landscape" ||
    (options.orientation !== "portrait" && colCount > 6);

  // A4 dimensions in PDF points (1/72 inch)
  const pageWidth = useLandscape ? 841.89 : 595.28;
  const pageHeight = useLandscape ? 595.28 : 841.89;
  const marginX = 32;
  const marginTop = 30;
  const marginBottom = 34;
  const contentWidth = pageWidth - marginX * 2;
  const bodyFontSize = colCount >= 9 ? 7.5 : 8.5;
  const headerFontSize = colCount >= 9 ? 7.5 : 8.5;
  const lineHeight = bodyFontSize + 3;
  const charWidthApprox = bodyFontSize * 0.52;

  // Allocate proportional column widths based on header & sample content length
  const weights = headers.map((h, colIdx) => {
    let maxLen = h.length;
    for (let r = 0; r < Math.min(options.rows.length, 40); r++) {
      const len = toWinAnsiSafe(options.rows[r]?.[colIdx]).length;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(34, Math.max(8, maxLen));
  });
  const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
  const colWidths = weights.map((w) => (w / totalWeight) * contentWidth);
  const colMaxChars = colWidths.map((cw) => Math.max(5, Math.floor((cw - 8) / charWidthApprox)));

  const generatedAt = toWinAnsiSafe(
    new Date().toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) + " IST",
  );
  const titleSafe = toWinAnsiSafe(options.title) || "Operational Report";
  const subtitleSafe = toWinAnsiSafe(options.subtitle || BRAND.name);
  const filterSafe = toWinAnsiSafe(
    options.filtersSummary
      ? `Filters: ${options.filtersSummary}`
      : `Records: ${options.rows.length}`,
  );

  // Pre-wrap header row
  const wrappedHeaders = headers.map((h, i) => wrapTextToLines(h, colMaxChars[i]));
  const headerMaxLines = Math.max(1, ...wrappedHeaders.map((w) => w.length));
  const tableHeaderHeight = headerMaxLines * (headerFontSize + 3) + 10;

  // Pre-wrap data rows
  const preparedRows = options.rows.map((r) => {
    const cells = headers.map((_, i) => wrapTextToLines(toWinAnsiSafe(r[i]), colMaxChars[i]));
    const maxLines = Math.max(1, ...cells.map((c) => c.length));
    return {
      cells,
      height: maxLines * lineHeight + 8,
    };
  });

  const firstPageHeaderBlock = 96;
  const nextPageHeaderBlock = 52;
  const pageStreams: string[] = [];

  const drawPageChrome = (
    cmds: string[],
    isFirst: boolean,
    yStart: number,
  ): number => {
    // Maroon top brand bar (#86242A -> 0.525 0.141 0.165)
    cmds.push("0.525 0.141 0.165 rg");
    cmds.push(`${marginX.toFixed(2)} ${(pageHeight - marginTop - 26).toFixed(2)} ${contentWidth.toFixed(2)} 26 re f`);
    // Gold underline (#C5A45D -> 0.773 0.643 0.365)
    cmds.push("0.773 0.643 0.365 rg");
    cmds.push(`${marginX.toFixed(2)} ${(pageHeight - marginTop - 29).toFixed(2)} ${contentWidth.toFixed(2)} 2.5 re f`);

    // Brand name inside bar
    cmds.push("BT /F2 11 Tf 1 1 1 rg");
    cmds.push(`1 0 0 1 ${(marginX + 10).toFixed(2)} ${(pageHeight - marginTop - 17).toFixed(2)} Tm`);
    cmds.push(`(${pdfEscape(BRAND.name)}) Tj ET`);

    // Date on right of bar
    cmds.push("BT /F1 8 Tf 0.96 0.94 0.90 rg");
    const dateX = pageWidth - marginX - 160;
    cmds.push(`1 0 0 1 ${dateX.toFixed(2)} ${(pageHeight - marginTop - 16).toFixed(2)} Tm`);
    cmds.push(`(${pdfEscape(generatedAt)}) Tj ET`);

    let cursorY = pageHeight - marginTop - (isFirst ? firstPageHeaderBlock : nextPageHeaderBlock);

    if (isFirst) {
      cmds.push("BT /F2 13 Tf 0.09 0.09 0.09 rg");
      cmds.push(`1 0 0 1 ${marginX.toFixed(2)} ${(pageHeight - marginTop - 48).toFixed(2)} Tm`);
      cmds.push(`(${pdfEscape(titleSafe)}) Tj ET`);

      cmds.push("BT /F1 8.5 Tf 0.35 0.35 0.35 rg");
      cmds.push(`1 0 0 1 ${marginX.toFixed(2)} ${(pageHeight - marginTop - 63).toFixed(2)} Tm`);
      cmds.push(`(${pdfEscape(subtitleSafe)}) Tj ET`);

      cmds.push("BT /F1 8 Tf 0.30 0.30 0.30 rg");
      cmds.push(`1 0 0 1 ${marginX.toFixed(2)} ${(pageHeight - marginTop - 77).toFixed(2)} Tm`);
      cmds.push(`(${pdfEscape(filterSafe.slice(0, 140))}) Tj ET`);
    } else {
      cmds.push("BT /F2 9.5 Tf 0.25 0.25 0.25 rg");
      cmds.push(`1 0 0 1 ${marginX.toFixed(2)} ${(pageHeight - marginTop - 44).toFixed(2)} Tm`);
      cmds.push(`(${pdfEscape(titleSafe)} - Continued) Tj ET`);
      cursorY = yStart;
    }

    return cursorY;
  };

  const drawTableHeader = (cmds: string[], topY: number): number => {
    const bottomY = topY - tableHeaderHeight;
    cmds.push("0.94 0.95 0.97 rg");
    cmds.push(`${marginX.toFixed(2)} ${bottomY.toFixed(2)} ${contentWidth.toFixed(2)} ${tableHeaderHeight.toFixed(2)} re f`);
    cmds.push("0.525 0.141 0.165 RG 0.8 w");
    cmds.push(`${marginX.toFixed(2)} ${bottomY.toFixed(2)} m ${(marginX + contentWidth).toFixed(2)} ${bottomY.toFixed(2)} l S`);

    let colX = marginX;
    cmds.push("0.09 0.09 0.09 rg");
    for (let i = 0; i < headers.length; i++) {
      const lines = wrappedHeaders[i];
      for (let l = 0; l < lines.length; l++) {
        const textY = topY - 11 - l * (headerFontSize + 3);
        cmds.push(`BT /F2 ${headerFontSize} Tf 1 0 0 1 ${(colX + 4).toFixed(2)} ${textY.toFixed(2)} Tm (${pdfEscape(lines[l])}) Tj ET`);
      }
      colX += colWidths[i];
    }
    return bottomY;
  };

  let rowCursor = 0;
  let pageIndex = 0;

  while (rowCursor < preparedRows.length || pageIndex === 0) {
    const cmds: string[] = [];
    const isFirst = pageIndex === 0;
    const startY = drawPageChrome(
      cmds,
      isFirst,
      pageHeight - marginTop - nextPageHeaderBlock,
    );
    let y = drawTableHeader(cmds, startY);

    if (preparedRows.length === 0) {
      y -= 26;
      cmds.push("BT /F1 9.5 Tf 0.38 0.38 0.38 rg");
      cmds.push(`1 0 0 1 ${(marginX + 6).toFixed(2)} ${y.toFixed(2)} Tm`);
      cmds.push(`(${pdfEscape("No matching records found for the current filters.")}) Tj ET`);
      pageStreams.push(cmds.join("\n"));
      break;
    }

    let rowsOnPage = 0;
    while (rowCursor < preparedRows.length) {
      const rowItem = preparedRows[rowCursor];
      if (y - rowItem.height < marginBottom && rowsOnPage > 0) {
        break;
      }

      const rowBottom = y - rowItem.height;
      if (rowsOnPage % 2 === 1) {
        cmds.push("0.985 0.985 0.985 rg");
        cmds.push(`${marginX.toFixed(2)} ${rowBottom.toFixed(2)} ${contentWidth.toFixed(2)} ${rowItem.height.toFixed(2)} re f`);
      }
      cmds.push("0.88 0.88 0.88 RG 0.4 w");
      cmds.push(`${marginX.toFixed(2)} ${rowBottom.toFixed(2)} m ${(marginX + contentWidth).toFixed(2)} ${rowBottom.toFixed(2)} l S`);

      let colX = marginX;
      cmds.push("0.15 0.15 0.15 rg");
      for (let cIdx = 0; cIdx < rowItem.cells.length; cIdx++) {
        const cellLines = rowItem.cells[cIdx];
        for (let l = 0; l < cellLines.length; l++) {
          const textY = y - 11 - l * lineHeight;
          cmds.push(`BT /F1 ${bodyFontSize} Tf 1 0 0 1 ${(colX + 4).toFixed(2)} ${textY.toFixed(2)} Tm (${pdfEscape(cellLines[l])}) Tj ET`);
        }
        colX += colWidths[cIdx];
      }

      y = rowBottom;
      rowCursor++;
      rowsOnPage++;
    }

    pageStreams.push(cmds.join("\n"));
    pageIndex++;
    if (rowCursor >= preparedRows.length) break;
  }

  // Stamp "Page X of Y" + brand footer across all pages
  const totalPages = pageStreams.length;
  const finalizedStreams = pageStreams.map((body, idx) => {
    const footerCmds = [
      "0.86 0.86 0.86 RG 0.5 w",
      `${marginX.toFixed(2)} ${(marginBottom - 10).toFixed(2)} m ${(marginX + contentWidth).toFixed(2)} ${(marginBottom - 10).toFixed(2)} l S`,
      `BT /F1 8 Tf 0.40 0.40 0.40 rg 1 0 0 1 ${marginX.toFixed(2)} 14 Tm (${pdfEscape(`${BRAND.name} | Generated operational report`)}) Tj ET`,
      `BT /F1 8 Tf 0.40 0.40 0.40 rg 1 0 0 1 ${(pageWidth - marginX - 65).toFixed(2)} 14 Tm (${pdfEscape(`Page ${idx + 1} of ${totalPages}`)}) Tj ET`,
    ];
    return `${body}\n${footerCmds.join("\n")}`;
  });

  // Assemble valid PDF 1.4 object table & xref
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font F1 Helvetica, 4: Font F2 Helvetica-Bold
  const pageObjNums: number[] = [];
  let nextObj = 5;
  const contentObjNums: number[] = [];

  for (let i = 0; i < finalizedStreams.length; i++) {
    pageObjNums.push(nextObj++);
    contentObjNums.push(nextObj++);
  }

  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${totalPages} >>\nendobj\n`);
  objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");
  objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n");

  for (let i = 0; i < finalizedStreams.length; i++) {
    const pNum = pageObjNums[i];
    const cNum = contentObjNums[i];
    const stream = finalizedStreams[i];
    objects.push(
      `${pNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth.toFixed(2)} ${pageHeight.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cNum} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${cNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export function createTablePdfBlob(options: PdfExportOptions): Blob {
  const bytes = buildMultiPagePdfDocument(options);
  return new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
}

export function normalizePdfFilename(filename: string): string {
  const base = filename
    .trim()
    .replace(/^sentricore-/i, "rajcommando-")
    .replace(/\.csv$/i, "")
    .replace(/\.pdf$/i, "");
  return `${base || "rajcommando-report"}.pdf`;
}

export function downloadTablePdf(options: PdfExportOptions): string {
  const blob = createTablePdfBlob(options);
  const safeName = normalizePdfFilename(options.filename);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return safeName;
}
