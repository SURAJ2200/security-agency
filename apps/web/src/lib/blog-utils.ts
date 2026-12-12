const SAFE_URL_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const SAFE_IMAGE_PROTOCOLS = new Set(["http:", "https:"]);

/**
 * Sanitizes a URL for links or images, blocking javascript:, data:, vbscript:, etc.
 * Strips accidental localhost dev origins so saved /images/... or /api/public/media/... paths work in production.
 */
export function sanitizeSafeUrl(raw: unknown, kind: "link" | "image" = "link"): string | null {
  if (typeof raw !== "string") return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;

  // Strip accidental localhost dev origin for relative app/API assets
  trimmed = trimmed.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)$/i, "$3");

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  if (kind === "link" && trimmed.startsWith("#")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const allowed = kind === "image" ? SAFE_IMAGE_PROTOCOLS : SAFE_URL_PROTOCOLS;
    if (!allowed.has(parsed.protocol)) {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Resolves a cover/featured image URL from any supported CMS post shape.
 */
export function resolveBlogImageUrl(post: Record<string, any> | null | undefined): string | null {
  if (!post) return null;
  const candidates = [
    post.imageUrl,
    post.coverImage,
    post.featuredImage,
    post.url,
    post.thumbnailUrl,
    post.data?.imageUrl,
    post.data?.coverImage,
  ];
  for (const c of candidates) {
    const safe = sanitizeSafeUrl(c, "image");
    if (safe) return safe;
  }
  return null;
}

/**
 * Conservatively normalizes common Markdown authoring typos (e.g., `##Heading`, `-Bullet`)
 * without modifying stored database content or breaking horizontal rules / code blocks.
 */
export function normalizeMarkdownContent(raw: string): string {
  if (!raw) return "";
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  let inCodeFence = false;
  return lines
    .map((line) => {
      if (/^\s*```/.test(line)) {
        inCodeFence = !inCodeFence;
        return line;
      }
      if (inCodeFence) return line;
      // Fix headings missing space after 1-4 hashes: `##Heading` -> `## Heading`
      let out = line.replace(/^(#{1,4})([^\s#])/, "$1 $2");
      // Fix bullet lists missing space after single hyphen: `-Item` -> `- Item` (skip `---` horizontal rules)
      if (!/^\s*---+\s*$/.test(out)) {
        out = out.replace(/^(\s*)-([^\s-])/, "$1- $2");
      }
      return out;
    })
    .join("\n");
}

/**
 * Removes Markdown formatting characters for clean plain-text excerpts.
 */
export function stripMarkdownForExcerpt(raw: string, maxLength = 170): string {
  if (!raw) return "";
  const plain = raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_~`>#-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength).replace(/\s+\S*$/, "")}...`;
}

/**
 * Calculates word count and estimated reading time from article body.
 */
export function calculateReadingStats(raw: string): {
  words: number;
  minutes: number;
  label: string;
} {
  const plain = stripMarkdownForExcerpt(raw, 100000);
  const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
  const minutes = Math.max(1, Math.ceil(words / 200));
  return {
    words,
    minutes,
    label: `${minutes} min read`,
  };
}

export type TocHeading = {
  id: string;
  level: 2 | 3;
  text: string;
};

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-") || "section";
}

/**
 * Extracts H2 and H3 headings from Markdown to build a Table of Contents with stable unique IDs.
 */
export function extractTocHeadings(markdown: string): TocHeading[] {
  const normalized = normalizeMarkdownContent(markdown);
  const lines = normalized.split("\n");
  const headings: TocHeading[] = [];
  const counts = new Map<string, number>();
  let inCodeFence = false;

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    const match = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const level = match[1].length as 2 | 3;
    const rawText = match[2]
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_`]/g, "")
      .trim();
    if (!rawText) continue;
    const base = slugifyHeading(rawText);
    const seen = counts.get(base) || 0;
    counts.set(base, seen + 1);
    const id = seen === 0 ? base : `${base}-${seen + 1}`;
    headings.push({ id, level, text: rawText });
  }
  return headings;
}
