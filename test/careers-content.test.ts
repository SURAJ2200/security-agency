import { describe, expect, it } from "vitest";
import { brandedJob, jobMarkdown, jobSummary } from "@sentricore/shared";

describe("Careers listing content", () => {
  it("recovers legacy headings, lists and paragraphs without rewriting stored Markdown", () => {
    const description = "Join RajForce Security Services.  **Job Responsibilities:** - First duty. - Second duty.  **Eligibility Criteria:** - A qualification.  Apply today.";
    const original = { description, status: "closed", id: "job_1", vacancies: null };
    const renamed = brandedJob(original);
    expect(renamed).toEqual({ ...original, description: description.replace("RajForce", "RajCommando") });
    expect(brandedJob(renamed)).toEqual(renamed);
    expect(jobMarkdown(description)).toBe(
      "Join RajCommando Security Services.\n\n### Job Responsibilities\n\n- First duty.\n- Second duty.\n\n### Eligibility Criteria\n\n- A qualification.\n\nApply today.",
    );
    expect(original.description).toBe(description);
  });

  it("leaves custom addresses, links, code, and unrelated fields alone", () => {
    const description = "RajForce@example.org https://example.org/RajForce/ [Site](/rajforce/info) " + "`RajForce`";
    const job = { description, qualifications: null, location: "RajForce", id: "RajForce" };
    expect(brandedJob(job)).toEqual(job);
  });

  it("keeps authored formatting and omits missing optional details", () => {
    const description = "## Duties\n\n1. **First**\n2. Second\n\nOne line\nNext line";
    expect(jobMarkdown(description)).toBe(description);
    expect(jobSummary({ title: "Role", location: "Office", description }, description).facts)
      .toEqual([["Location", "Office"]]);
  });

  it("prefers structured values and flags conflicting salary figures", () => {
    const description = "**Employment Details:** - Job Type: Full-time. - Salary: 10,000 - 20,000. - Shift: Morning. - Experience: 2 years.";
    const summary = jobSummary({
      title: "Role", location: "Office", description, vacancies: 2, salary_range: "10,000 - 15,000",
    }, jobMarkdown(description));
    expect(summary.salaryConflict).toBe(true);
    expect(summary.facts).toContainEqual(["Salary range", "10,000 - 15,000"]);
    expect(summary.facts).toContainEqual(["Employment type", "Full-time"]);
    expect(summary.facts).toContainEqual(["Shift", "Morning."]);
    expect(summary.facts).toContainEqual(["Experience", "2 years."]);
  });
});
