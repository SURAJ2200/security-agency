import { photoProps, photoSizes } from "@sentricore/shared";
import {
  normalizeMarkdownContent,
  sanitizeSafeUrl,
  slugifyHeading,
} from "@/lib/blog-utils";
import { ImageOff } from "lucide-react";
import { Children, isValidElement, type ReactNode, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Link } from "react-router-dom";
import remarkGfm from "remark-gfm";

function extractNodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return Children.toArray(node).map(extractNodeText).join("");
}

function ArticleInlineImage({ src, alt }: { src?: string; alt?: string }) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeSafeUrl(src, "image");

  if (!safeSrc || failed) {
    return (
      <figure className="my-6 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 text-center">
        <ImageOff className="mx-auto h-6 w-6 text-[#595959]" aria-hidden="true" />
        <figcaption className="mt-2 text-[14px] text-[#595959]">
          {alt || "Image unavailable"}
        </figcaption>
      </figure>
    );
  }

  return (
    <figure className="my-7 overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0]">
      <img
        {...photoProps(safeSrc, photoSizes.article)}
        src={safeSrc}
        alt={alt || "RajCommando security article illustration"}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="h-auto max-h-[480px] w-full object-contain object-center"
      />
      {alt && (
        <figcaption className="border-t border-[#DEDEDA] bg-white px-4 py-2.5 text-[13px] text-[#666666]">
          {alt}
        </figcaption>
      )}
    </figure>
  );
}

export function ArticleMarkdown({ content, job = false }: { content: string; job?: boolean }) {
  const normalized = job ? content : normalizeMarkdownContent(content);
  const headingCounts = new Map<string, number>();

  const nextHeadingId = (children: ReactNode) => {
    const base = slugifyHeading(extractNodeText(children));
    const seen = headingCounts.get(base) || 0;
    headingCounts.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen + 1}`;
  };

  return (
    <div className="rajcommando-article min-w-0 max-w-[68ch] text-left">
      <ReactMarkdown
        skipHtml={job}
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h2 className="mt-9 mb-4 text-[24px] font-semibold leading-[1.25] text-[#171717] sm:text-[32px]">
              {children}
            </h2>
          ),
          h2: ({ children }) => {
            const id = nextHeadingId(children);
            return (
              <h2
                id={id}
                className="mt-9 mb-3.5 scroll-mt-24 text-[24px] font-semibold leading-[1.25] text-[#171717] sm:text-[30px]"
              >
                {children}
              </h2>
            );
          },
          h3: ({ children }) => {
            const id = nextHeadingId(children);
            return (
              <h3
                id={id}
                className="mt-7 mb-2.5 scroll-mt-24 text-[20px] font-semibold leading-[1.3] text-[#171717] sm:text-[24px]"
              >
                {children}
              </h3>
            );
          },
          h4: ({ children }) => (
            <h4 className="mt-5 mb-2 text-[17px] font-semibold leading-[1.35] text-[#171717]">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p className="mb-5 text-[16px] leading-[1.68] text-[#404040] sm:text-[17px]">
              {children}
            </p>
          ),
          ul: ({ children }) => (
            <ul className="mb-5 list-disc space-y-2.5 pl-6 text-[16px] leading-[1.65] text-[#404040] sm:text-[17px]">
              {children}
            </ul>
          ),
          ol: ({ children, start }) => (
            <ol start={job ? start : undefined} className="mb-5 list-decimal space-y-2.5 pl-6 text-[16px] leading-[1.65] text-[#404040] sm:text-[17px]">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="pl-1">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-[#171717]">{children}</strong>
          ),
          em: ({ children }) => <em className="italic text-[#404040]">{children}</em>,
          blockquote: ({ children }) => (
            <blockquote className="my-6 rounded-r-[4px] border-l-4 border-[#86242A] bg-[#F5F4F0] px-5 py-4 text-[16px] italic leading-[1.68] text-[#404040] [&>p]:mb-0">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-8 border-t border-[#DEDEDA]" />,
          a: ({ href, children }) => {
            const safeHref = sanitizeSafeUrl(href, "link");
            if (!safeHref) {
              return <span className="text-[#555555]">{children}</span>;
            }
            const isInternal = safeHref.startsWith("/") && !safeHref.startsWith("//");
            if (isInternal) {
              return (
                <Link
                  to={safeHref}
                  className="font-medium text-[#86242A] underline underline-offset-4 hover:text-[#6D1D22]"
                >
                  {children}
                </Link>
              );
            }
            const isExternal = /^https?:\/\//i.test(safeHref);
            return (
              <a
                href={safeHref}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer" : undefined}
                className="font-medium text-[#86242A] underline underline-offset-4 hover:text-[#6D1D22]"
              >
                {children}
              </a>
            );
          },
          img: ({ src, alt }) => <ArticleInlineImage src={src} alt={alt} />,
          table: ({ children }) => (
            <div className="my-6 overflow-x-auto rounded-[6px] border border-[#DEDEDA]">
              <table className="w-full border-collapse text-left text-[14px] text-[#444444]">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-[#DEDEDA] bg-[#F5F4F0] font-semibold text-[#222222]">
              {children}
            </thead>
          ),
          th: ({ children }) => <th className="px-4 py-3">{children}</th>,
          td: ({ children }) => (
            <td className="border-t border-[#DEDEDA] px-4 py-3">{children}</td>
          ),
          code: ({ className, children }) => {
            const isBlock = Boolean(className);
            if (isBlock) {
              return (
                <code className="block overflow-x-auto rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-4 font-mono text-[13px] text-[#222222]">
                  {children}
                </code>
              );
            }
            return (
              <code className="rounded bg-[#F5F4F0] px-1.5 py-0.5 font-mono text-[14px] text-[#86242A]">
                {children}
              </code>
            );
          },
          ...(job && {
            // Listings share a page, so avoid duplicate blog heading IDs.
            h1: JobHeading,
            h2: JobHeading,
            h3: JobHeading,
            img: ({ alt }: { alt?: string }) => <span>{alt}</span>,
          }),
          pre: ({ children }) => <pre className="my-5">{children}</pre>,
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}

function JobHeading({ children }: { children?: ReactNode }) {
  return <h3 className="mb-2 mt-5 text-lg font-semibold text-[#171717]">{children}</h3>;
}
