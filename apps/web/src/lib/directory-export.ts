import { api, getToken } from "@/lib/api";

export async function exportDirectory(
  endpoint: string,
  key: string,
  fields: string[],
  filename: string,
) {
  const sessionToken = getToken();
  if (!sessionToken) throw new Error("Authentication required");

  const assertSession = () => {
    if (getToken() !== sessionToken) {
      throw new Error("Session changed. Restart export.");
    }
  };

  const rows: Record<string, unknown>[] = [];
  for (let page = 1; ; page++) {
    assertSession();
    const separator = endpoint.includes("?") ? "&" : "?";
    const result = await api<Record<string, any>>(
      `${endpoint}${separator}page=${page}`
    );
    if (!Array.isArray(result[key])) {
      throw new Error("Invalid export response");
    }
    assertSession();
    rows.push(...result[key]);
    if (!result.hasMore) break;
    if (page >= 200) {
      throw new Error("Export exceeds 10,000 records. Narrow the search.");
    }
  }

  const quote = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };

  const csv = [
    fields.map(quote).join(","),
    ...rows.map(row => fields.map(field => quote(row[field])).join(",")),
  ].join("\n");

  assertSession();
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8;" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
