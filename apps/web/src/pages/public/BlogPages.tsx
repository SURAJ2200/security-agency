import { PublicPhoto } from "@/components/ui/ResponsiveImage";
import { photoProps, photoSizes } from "@sentricore/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePublicLiveQuery } from "@/lib/public-live-query";
import { PUBLIC_IMAGES, PublicButton, PublicPageHeader, usePublicBranding, usePublicWebsite } from "@/components/public/PublicUI";
import { useSeoMeta } from "@/components/seo/SeoHead";
import { PUBLIC_INDUSTRY_CATALOG, recommendedServiceTitle, findIndustryProfile } from "@/data/publicIndustryCatalog";
import {
  CAREERS_EXPECTATIONS,
  CAREERS_FAQS,
  COMPLIANCE_SECTIONS,
  type ContentSectionBlock,
  FAQ_CATEGORIES,
  type LegalSection,
  PRIVACY_POLICY_META,
  PRIVACY_POLICY_SECTIONS,
  TECHNOLOGY_SECTIONS,
  TERMS_META,
  TERMS_SECTIONS,
  TRAINING_RECRUITMENT_SECTIONS,
  WHY_CHOOSE_US_SECTIONS,
} from "@/data/publicCompanyPages";
import { PUBLIC_INSIGHTS_CATALOG, findInsightArticle } from "@/data/publicInsightsCatalog";
import { getServiceContentProfile } from "@/data/publicServiceCatalog";
import {
  calculateReadingStats,
  extractTocHeadings,
  resolveBlogImageUrl,
  stripMarkdownForExcerpt,
} from "@/lib/blog-utils";
import { getCanonicalSiteOrigin } from "@/lib/seo";
import {
  buildArticleSchema,
  buildBreadcrumbListSchema,
  buildFaqPageSchema,
  buildOrganizationSchema,
  buildServiceSchema,
} from "@/lib/structured-data";
import { SERVICE_SLUGS } from "@sentricore/shared";
import { ArrowLeft, ArrowRight, Calendar, Check, CheckCircle2, ChevronDown, Clock, Search, Share2 } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, getFriendlyErrorMessage, getToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { resolvePortalDestination } from "@/pages/auth/LoginPage";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";
import {
  ArticleSkeleton,
  CardSkeleton,
  ListSkeleton,
  PageSkeleton,
  TextSkeleton,
  UpdatingIndicator,
} from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";

// Reuse the published CMS record already loaded by the public shell while the
// authoritative article endpoint is in flight. Kept beside the consumers so
// the lazy public page modules remain independently type safe.
function usePublishedItem(section: string, slug: string) {
  const { data } = usePublicWebsite();
  return data?.sections?.[section]?.find(item => item.slug === slug);
}

function formatPublishedDate(raw?: string | null): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function insightSectionsToMarkdown(
  sections: Array<{
    heading: string;
    body: string;
    subsections?: Array<{ heading: string; body: string }>;
    bullets?: string[];
  }>,
): string {
  return sections
    .map((sec) => {
      const parts = [`## ${sec.heading}`, sec.body];
      if (sec.subsections && sec.subsections.length > 0) {
        for (const sub of sec.subsections) {
          parts.push(`### ${sub.heading}`, sub.body);
        }
      }
      if (sec.bullets && sec.bullets.length > 0) {
        parts.push(sec.bullets.map((b) => `- ${b}`).join("\n"));
      }
      return parts.join("\n\n");
    })
    .join("\n\n");
}

function BlogCardImage({ src, alt, eager = false }: { src: string | null; alt: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="flex aspect-[16/10] w-full items-center justify-center border-b border-[#DEDEDA] bg-[#F5F4F0] text-[13px] font-medium text-[#595959]">
        RajCommando Security Insights
      </div>
    );
  }
  return (
    <ResponsiveImage
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      src={src}
      alt={alt}
      width={800}
      height={500}
      fit="cover"
      position="50% 20%"
      aspectRatio="16/10"
      frameClassName="w-full border-b border-[#DEDEDA] bg-[#F5F4F0]"
      onError={() => setFailed(true)}
    />
  );
}

export function BlogPage() {
  const postsQuery = usePublicLiveQuery<{ posts?: any[] }>("/public/posts");
  const posts = postsQuery.data?.posts || [];
  const loading = postsQuery.isLoading;
  const loadError = postsQuery.error?.message || null;
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const origin = getCanonicalSiteOrigin();

  useSeoMeta({
    title: "Security Insights & Guides | RajCommando Security Services",
    description:
      "Practical customer guides on selecting a security agency, planning residential and commercial guarding, supervisor roles and CCTV monitoring.",
    path: "/blog",
    structuredData: [
      buildBreadcrumbListSchema([{ name: "Home", path: "/" }, { name: "Security Insights" }], origin),
    ],
  });



  const cmsSlugs = new Set(posts.map((p) => p.slug));
  const mergedArticles = [
    ...posts.map((p, idx) => ({
      slug: p.slug,
      title: p.title?.trim() || p.slug.replaceAll("-", " "),
      category: p.category || "Security Insights",
      readTime: p.readingTime || p.readTime || calculateReadingStats(p.body || p.excerpt || "").label,
      publishedAt: formatPublishedDate(p.publishedAt),
      featured: Boolean(p.featured),
      excerpt: stripMarkdownForExcerpt(p.excerpt || p.body || "", 170),
      imageUrl: resolveBlogImageUrl(p) || PUBLIC_INSIGHTS_CATALOG[idx % PUBLIC_INSIGHTS_CATALOG.length].imageUrl,
      imageAlt: p.imageAlt || p.title,
    })),
    ...PUBLIC_INSIGHTS_CATALOG.filter((a) => !cmsSlugs.has(a.slug)).map((a) => ({
      ...a,
      publishedAt: null as string | null,
      featured: false,
    })),
  ];

  const featuredArticle = mergedArticles.find((a) => a.featured) || (posts.length > 0 ? mergedArticles[0] : null);
  const categories = ["All", ...Array.from(new Set(mergedArticles.map((a) => a.category)))];
  const q = searchQuery.trim().toLowerCase();
  const showFeatured = featuredArticle && selectedCategory === "All" && !q;
  const visibleArticles = mergedArticles.filter((a) => {
    const matchesCat = selectedCategory === "All" || a.category === selectedCategory;
    const matchesQuery =
      !q ||
      a.title.toLowerCase().includes(q) ||
      a.excerpt.toLowerCase().includes(q) ||
      a.category.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  return (
    <>
      <PublicPageHeader
        title="Security Insights"
        subtitle="Customer education, deployment planning guides and workforce supervision standards."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Security Insights" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container space-y-8">
          {showFeatured && (
            <article className="grid overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-5">
                <PublicPhoto
                  src={featuredArticle.imageUrl}
                  alt={featuredArticle.imageAlt}
                  width={960}
                  height={640}
                  {...photoProps(featuredArticle.imageUrl, photoSizes.panel)}
                  fetchPriority="high"
                  decoding="sync"
                  className="h-full min-h-[220px] w-full object-cover object-top"
                />
              </div>
              <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                  <span>Featured · {featuredArticle.category}</span>
                  {featuredArticle.publishedAt && (
                    <span className="font-medium normal-case text-[#595959]">
                      · {featuredArticle.publishedAt}
                    </span>
                  )}
                  <span className="font-medium normal-case text-[#595959]">· {featuredArticle.readTime}</span>
                </div>
                <h2 className="pub-h2 mt-2 text-[#171717] wrap-anywhere">{featuredArticle.title}</h2>
                <p className="mt-3 text-[15px] leading-[1.65] text-[#404040]">{featuredArticle.excerpt}</p>
                <div className="mt-5">
                  <PublicButton to={`/blog/${featuredArticle.slug}`} variant="primary">
                    <span className="min-w-0 wrap-anywhere">Read {featuredArticle.title}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </PublicButton>
                </div>
              </div>
            </article>
          )}

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter articles by category">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[40px] rounded-[4px] border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                    selectedCategory === cat
                      ? "border-[#86242A] bg-[#86242A] text-white"
                      : "border-[#DEDEDA] bg-[#F5F4F0] text-[#171717] hover:border-[#86242A]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#595959]" aria-hidden="true" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search insights..."
                aria-label="Search security insights"
                className="h-10 rounded-[4px] border-[#DEDEDA] pl-9 text-[14px]"
              />
            </div>
          </div>

          {loadError && posts.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] px-4 py-3 text-[14px] text-[#404040]">
              <span>Showing curated security guides. Live CMS updates are temporarily unavailable.</span>
              <UpdatingIndicator active={postsQuery.isFetching} label="Refreshing guides..." />
            </div>
          )}

          {loading && mergedArticles.length === 0 ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8" aria-busy="true">
              {[1, 2, 3].map((n) => (
                <CardSkeleton key={n} withImage aspectRatio="16/10" lines={3} />
              ))}
            </div>
          ) : visibleArticles.length === 0 ? (
            <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-8 text-center">
              <p className="text-[16px] font-semibold text-[#171717]">No matching articles found</p>
              <p className="mt-1 text-[14px] text-[#404040]">Try clearing your search or selecting another category.</p>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
              {visibleArticles.map((p, index) => (
                <article
                  key={p.slug}
                  className="flex flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#86242A]"
                >
                  <BlogCardImage src={p.imageUrl} alt={p.imageAlt} eager={index === 0 && !showFeatured} />
                  <div className="flex flex-1 flex-col p-6">
                    <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                      <span>{p.category}</span>
                      <span className="text-[#595959]">·</span>
                      <span className="font-medium normal-case text-[#595959]">{p.readTime}</span>
                      {p.publishedAt && (
                        <>
                          <span className="text-[#595959]">·</span>
                          <span className="font-medium normal-case text-[#595959]">{p.publishedAt}</span>
                        </>
                      )}
                    </div>
                    <h2 className="pub-card-title mt-2 text-[#171717] wrap-anywhere">{p.title}</h2>
                    {p.excerpt && <p className="mt-2 flex-1 text-[14px] leading-[1.6] text-[#404040]">{p.excerpt}</p>}
                    <Link
                      className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#86242A] hover:underline"
                      to={`/blog/${p.slug}`}
                    >
                      <span className="min-w-0 wrap-anywhere">Read {p.title}</span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

export function BlogPostPage() {
  const { slug = "" } = useParams();
  const postQuery = usePublicLiveQuery<{ post: any }>(
    `/public/posts/${slug}`, Boolean(slug)
  );
  const { data: brandingData } = usePublicBranding();
  const branding = brandingData?.branding;
  const loading = postQuery.isLoading;
  const cache = useQueryClient();
  const item = usePublishedItem("blog", slug);
  const listedPost = cache.getQueryData<{ posts?: { slug: string }[] }>(["public-live", "/public/posts"])
    ?.posts?.find(entry => entry.slug === slug);
  const post = postQuery.data?.post ?? (loading
    ? listedPost ?? (item && { title: item.title, excerpt: item.summary, publishedAt: item.publishedAt, ...item.data })
    : null);

  // Fetch the renderer in parallel with the post. A nested Suspense
  // reveal can keep the text placeholder up even after the import resolves.
  const { data: renderer } = useQuery({
    queryKey: ["article-markdown-module"],
    queryFn: () => import("@/components/public/ArticleMarkdown"),
    staleTime: Infinity,
    networkMode: "always", // the PWA precaches this chunk
    throwOnError: true,
  });
  const [coverFailed, setCoverFailed] = useState(false);
  const [tocOpenMobile, setTocOpenMobile] = useState(false);
  const [copied, setCopied] = useState(false);
  const fallbackArticle = findInsightArticle(slug);

  useEffect(() => {
    setCoverFailed(false);
    setTocOpenMobile(false);

  }, [slug]);

  const title = post?.title || fallbackArticle?.title || slug?.replaceAll("-", " ") || "Article";
  const excerpt = post?.excerpt || fallbackArticle?.excerpt || "";
  const category = post?.category || fallbackArticle?.category || "Security Insights";
  const author = post?.author || null;
  const publishedDate = formatPublishedDate(post?.publishedAt);
  const markdownBody =
    post?.body || (fallbackArticle ? insightSectionsToMarkdown(fallbackArticle.sections) : "");
  const readStats = calculateReadingStats(markdownBody);
  const readingTimeLabel = post?.readingTime || post?.readTime || fallbackArticle?.readTime || readStats.label;
  const coverUrl = resolveBlogImageUrl(post) || fallbackArticle?.imageUrl || null;
  const coverAlt = post?.imageAlt || fallbackArticle?.imageAlt || title;
  const tocHeadings = extractTocHeadings(markdownBody);
  const isNotFound = !loading && !post && !fallbackArticle;
  const origin = getCanonicalSiteOrigin();

  useSeoMeta({
    title: isNotFound
      ? "Article Not Found | RajCommando Security Insights"
      : post?.seoTitle || `${title} | RajCommando Security Insights`,
    description: post?.metaDescription || excerpt || undefined,
    path: `/blog/${slug}`,
    imageUrl: coverUrl,
    imageAlt: coverAlt,
    ogType: "article",
    publishedTime: post?.publishedAt || null,
    noindex: isNotFound,
    structuredData: isNotFound
      ? []
      : [
          buildOrganizationSchema(branding, origin),
          buildArticleSchema({
            title,
            description: post?.metaDescription || excerpt || title,
            slug,
            imageUrl: coverUrl,
            publishedAt: post?.publishedAt || null,
            author,
            branding,
            origin,
          }),
          buildBreadcrumbListSchema(
            [
              { name: "Home", path: "/" },
              { name: "Security Insights", path: "/blog" },
              { name: title },
            ],
            origin,
          ),
        ],
  });

  const relatedArticles = PUBLIC_INSIGHTS_CATALOG.filter((a) => a.slug !== slug).slice(0, 3);

  const handleShare = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) {
        await navigator.share({ title, text: excerpt, url: shareUrl });
        return;
      }
      if (navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Ignore user-cancelled share sheet
    }
  };

  return (
    <>
      <section className="border-b border-[#DEDEDA] bg-[#F5F4F0] py-5 md:py-7">
        <div className="pub-container max-w-5xl">
          <nav aria-label="Breadcrumb" className="mb-4 text-[13px] text-[#595959]">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link to="/" className="hover:text-[#86242A] hover:underline">
                  Home
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link to="/blog" className="hover:text-[#86242A] hover:underline">
                  Security Insights
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="truncate font-medium text-[#171717]" aria-current="page">
                {title}
              </li>
            </ol>
          </nav>

          <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">{category}</p>
          <h1 className="mt-2 max-w-4xl text-[28px] font-semibold leading-[1.18] text-[#171717] sm:text-[34px] md:text-[42px]">
            {title}
          </h1>
          {excerpt && (
            <p className="mt-4 max-w-3xl text-[16px] leading-[1.65] text-[#404040] sm:text-[18px]">
              {excerpt}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#DEDEDA] pt-4 text-[13px] text-[#404040]">
            <div className="flex flex-wrap items-center gap-4">
              {author && <span className="font-semibold text-[#171717]">{author}</span>}
              {publishedDate && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-[#86242A]" aria-hidden="true" />
                  {publishedDate}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#86242A]" aria-hidden="true" />
                {readingTimeLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-[#DEDEDA] bg-white px-3 text-[13px] font-medium text-[#171717] transition-colors hover:border-[#86242A] hover:text-[#86242A]"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copied ? "Link copied" : "Share"}</span>
            </button>
          </div>
        </div>
      </section>

      <section className="pub-section bg-white">
        <div className="pub-container max-w-5xl">
          {loading && !markdownBody ? (
            <ArticleSkeleton />
          ) : (
            <div className="grid gap-10 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-8">
                {coverUrl && !coverFailed && (
                  <figure className="mb-8 overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0]">
                    <PublicPhoto
                      src={coverUrl}
                      alt={coverAlt}
                      width={1200}
                      height={675}
                      {...photoProps(coverUrl, photoSizes.article)}
                      fetchPriority="high"
                      onError={() => setCoverFailed(true)}
                      className="h-auto max-h-[620px] w-full object-contain object-center bg-[#F5F4F0]"
                    />
                    {post?.imageDisclosure && (
                      <figcaption className="border-t border-[#DEDEDA] bg-[#F5F4F0] px-4 py-2 text-[12px] text-[#595959]">
                        {post.imageDisclosure}
                      </figcaption>
                    )}
                  </figure>
                )}

                {tocHeadings.length >= 2 && (
                  <div className="mb-6 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] lg:hidden">
                    <button
                      type="button"
                      aria-expanded={tocOpenMobile}
                      onClick={() => setTocOpenMobile((v) => !v)}
                      className="flex min-h-[44px] w-full items-center justify-between px-4 py-3 text-left text-[14px] font-semibold text-[#171717]"
                    >
                      <span>In this article</span>
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${tocOpenMobile ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                    {tocOpenMobile && (
                      <nav aria-label="Article table of contents" className="border-t border-[#DEDEDA] px-4 py-3">
                        <ul className="space-y-1.5 text-[14px]">
                          {tocHeadings.map((h) => (
                            <li key={h.id} className={h.level === 3 ? "pl-4" : ""}>
                              <a
                                href={`#${h.id}`}
                                onClick={() => setTocOpenMobile(false)}
                                className="block py-0.5 text-[#404040] hover:text-[#86242A] hover:underline"
                              >
                                {h.text}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </nav>
                    )}
                  </div>
                )}

                {markdownBody ? (
                  renderer ? <renderer.ArticleMarkdown content={markdownBody} /> : <TextSkeleton lines={6} />
                ) : (
                  <p className="text-[15px] text-[#404040]">Article not found.</p>
                )}

                <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
                  <div>
                    <p className="text-[16px] font-semibold text-[#171717]">
                      Need assistance planning site security?
                    </p>
                    <p className="mt-1 text-[14px] text-[#404040]">
                      Share your location and shift schedule for a structured assessment.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <PublicButton to={post?.primaryCtaTo || "/request-deployment"} variant="primary">
                      {post?.primaryCtaLabel || "Request a Quote"}
                    </PublicButton>
                    {fallbackArticle && (
                      <PublicButton to={`/services/${fallbackArticle.relatedServiceSlug}`} variant="secondary">
                        {fallbackArticle.relatedServiceLabel}
                      </PublicButton>
                    )}
                  </div>
                </div>

                <div className="mt-6">
                  <Link
                    to="/blog"
                    className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#86242A] hover:underline"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Back to Security Insights</span>
                  </Link>
                </div>
              </div>

              <aside className="min-w-0 space-y-6 lg:col-span-4">
                {tocHeadings.length >= 2 && (
                  <div className="hidden rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 lg:sticky lg:top-24 lg:block">
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                      Table of Contents
                    </p>
                    <nav aria-label="Article table of contents" className="mt-3">
                      <ul className="space-y-2 text-[14px]">
                        {tocHeadings.map((h) => (
                          <li key={h.id} className={h.level === 3 ? "pl-3.5" : ""}>
                            <a
                              href={`#${h.id}`}
                              className="block leading-[1.45] text-[#404040] transition-colors hover:text-[#86242A]"
                            >
                              {h.text}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </nav>
                  </div>
                )}

                <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-5">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                    Security Consultation
                  </p>
                  <h2 className="mt-1.5 text-[17px] font-semibold text-[#171717]">
                    Request a tailored site proposal
                  </h2>
                  <p className="mt-2 text-[14px] leading-[1.58] text-[#404040]">
                    Tell us about your facility gates, shift hours and supervision needs.
                  </p>
                  <PublicButton to="/request-deployment" variant="primary" className="mt-4 w-full">
                    Request a Quote
                  </PublicButton>
                </div>
              </aside>
            </div>
          )}

          {relatedArticles.length > 0 && (
            <div className="mt-10 border-t border-[#DEDEDA] pt-8">
              <h2 className="pub-h3 text-[#171717]">Related Security Insights</h2>
              <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {relatedArticles.map((rel) => (
                  <Link
                    key={rel.slug}
                    to={`/blog/${rel.slug}`}
                    className="flex flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors hover:border-[#86242A]"
                  >
                    <BlogCardImage src={rel.imageUrl} alt={rel.imageAlt} />
                    <div className="flex flex-1 flex-col p-5">
                      <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                        {rel.category} · {rel.readTime}
                      </p>
                      <h3 className="mt-1.5 text-[16px] font-semibold leading-[1.35] text-[#171717]">
                        {rel.title}
                      </h3>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
