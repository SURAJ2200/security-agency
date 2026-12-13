import { brandedJob, jobMarkdown, jobSummary, type JobListing } from "@sentricore/shared";
import { ArticleMarkdown } from "./ArticleMarkdown";

export default function JobDetails({ job: source }: { job: JobListing }) {
  const job = brandedJob(source);
  const markdown = jobMarkdown(job.description);
  const { facts, salaryConflict } = jobSummary(job, markdown);
  return (
    <div className="min-w-0 wrap-anywhere">
      <h2 className="pub-h3 text-[#171717]">{job.title}</h2>
      {facts.length > 0 && (
        <dl className="mt-4 grid gap-x-6 gap-y-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-4 sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[13px] font-semibold text-[#86242A]">{label}</dt>
              <dd className="mt-1 text-[15px] leading-relaxed text-[#171717]">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {salaryConflict && (
        <p className="mt-3 text-sm font-medium text-[#86242A]">
          The salary ranges in the listing and description differ. Please confirm the range with recruitment.
        </p>
      )}
      <div className="mt-6 [&_p]:whitespace-pre-line [&_li]:whitespace-pre-line [&_li]:leading-relaxed [&_li>p]:mb-1 [&_ul]:space-y-1.5 [&_ol]:space-y-1.5">
        {!/^\s*#{1,6}\s/.test(markdown) && <h3 className="mb-2 text-lg font-semibold text-[#171717]">About the job</h3>}
        <ArticleMarkdown content={markdown} job />
        {job.qualifications?.trim() && (
          <>
            <h3 className="mb-2 mt-5 text-lg font-semibold text-[#171717]">Qualifications</h3>
            <ArticleMarkdown content={jobMarkdown(job.qualifications)} job />
          </>
        )}
      </div>
    </div>
  );
}
