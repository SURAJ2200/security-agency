import { BRAND } from "./constants.js";

// Leave addresses, URLs, identifiers and administrator-authored code untouched.
export function jobBranding(text: string): string {
  return text.replace(
    /```[\s\S]*?```|`[^`\n]*`|(?:https?:\/\/|www\.)\S+|(?<![\w.+-])[\w.+-]+@[\w.-]+|(?<![\w/@.-])RajForce\b(?![./-]\w)(?:[ \t]+Security[ \t]+Services\b)?/gi,
    match => /^rajforce(?:[ \t]|$)/i.test(match)
      ? (/\s/.test(match) ? BRAND.name : BRAND.displayName)
      : match,
  );
}

export function brandedJob<T extends Record<string, unknown>>(row: T): T {
  const result: Record<string, unknown> = { ...row };
  for (const field of ["title", "designation", "description", "qualifications"]) {
    const value = row[field];
    if (typeof value === "string") result[field] = jobBranding(value);
  }
  return result as T;
}

// The former single-line editor flattened Markdown. Recover explicit section
// and list markers only for legacy lines; never persist inferred line breaks.
export function jobMarkdown(source: string): string {
  let fenced = false;
  return jobBranding(source).replace(/\r\n?/g, "\n").split("\n").map(line => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      return line;
    }
    if (fenced) return line;
    if (/^\s*\u2022\s+/.test(line)) return line.replace(/^(\s*)\u2022\s+/, "$1- ");
    if (!/\*\*[^*\n]{1,90}:\*\*/.test(line)) return line;
    const sections = line.replace(/(^|[ \t]+)\*\*([^*\n]{1,90}):\*\*(?=\s*(?:$|[-*•]\s|\d+[.)]\s))/g,
      (_, space, title) => (space ? "\n\n" : "") + "### " + title + "\n\n")
      .replace(/\n\n[ \t]+/g, "\n\n");
    if (sections === line) return line;
    return sections
      .replace(/(\n\n[-*] .+)/g, list => list.replace(/[ \t]+(?=[-*] [A-Z])/g, "\n"))
      .replace(/([.!?])[ \t]+(?=[-*•]\s|\d+[.)]\s)/g, "$1\n")
      .replace(/([.!?])[ \t]{2,}(?=\S)/g, "$1\n\n")
      .replace(/^•\s+/gm, "- ");
  }).join("\n");
}

export type JobListing = {
  title: string;
  location: string;
  designation?: string | null;
  vacancies?: number | null;
  salary_range?: string | null;
  qualifications?: string | null;
  description: string;
  employment_type?: string;
  experience?: string;
  shift?: string;
};

export function jobSummary(job: JobListing, markdown: string) {
  const lines = markdown.split("\n").map(line =>
    line.replace(/^\s*(?:[-*•] |\d+[.)] )?/, "").replaceAll("**", "").trim());
  const field = (label: RegExp) => lines.find(line => label.test(line))?.replace(label, "").trim();
  const salary = field(/^salary(?: range)?:\s*/i);
  const amounts = (text: string) => text.replaceAll(",", "").match(/\d+(?:\.\d+)?/g)?.join("-");
  const salaryConflict = Boolean(job.salary_range && salary && amounts(job.salary_range) !== amounts(salary));
  const facts = [
    ["Location", job.location],
    ["Employment type", job.employment_type || field(/^(employment type|job type):\s*/i)?.replace(/\.$/, "")],
    ["Salary range", job.salary_range || salary],
    ["Vacancies", job.vacancies ?? field(/^(?:total )?vacancies:\s*/i)],
    ["Experience", job.experience || field(/^experience(?: required| requirements)?:\s*/i)
      || lines.find(line => /^(?:freshers?\b|(?:minimum\s+)?\d+.*\byears?\b.*\bexperience\b)/i.test(line))],
    ["Shift", job.shift || field(/^shift(?:s| details)?:\s*/i)],
  ].filter(([, value]) => value != null && String(value).trim());
  return { facts, salaryConflict };
}
