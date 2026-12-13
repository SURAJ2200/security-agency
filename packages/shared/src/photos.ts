export const photoNames = [
  "01-hero-security-team",
  "02-professional-security-guard",
  "03-security-guard-training",
  "04-morning-parade",
  "05-supervisor-team-briefing",
  "06-security-management-meeting",
  "07-client-meeting",
  "08-cctv-monitoring",
  "09-corporate-security",
  "10-industrial-security",
  "11-residential-security",
  "12-warehouse-security",
];

export const photoRoot = "/images/rajcommando/";
export const homeHero = photoRoot + photoNames[0] + ".webp";

export function photoWidths(name: string) {
  return name === photoNames[0]
    ? [480, 640, 800, 960, 1280, 1600]
    : [320, 480, 640, 800, 960];
}

export const aboutBriefing = photoRoot + "05-supervisor-team-briefing.webp";

// Match only bundled photos. Leave uploads, signed URLs and custom paths untouched.
export function canonicalPhotoUrl(src: string) {
  const path = src.replace(/^\/images\/rajforce\//, photoRoot);
  if (path === photoRoot + "03-company-operations.webp") return aboutBriefing;
  return photoNames.some(name => path === photoRoot + name + ".webp") ? path : src;
}

export function normalizeCmsImages(data: Record<string, unknown>) {
  let result = data;
  for (const key of ["imageUrl", "coverImage", "featuredImage", "heroImage", "url"]) {
    const src = data[key];
    if (typeof src !== "string") continue;
    const canonical = canonicalPhotoUrl(src);
    if (src !== canonical) result = { ...result, [key]: canonical };
  }
  return result;
}

export const photoSizes = {
  hero: "100vw",
  card: "(min-width: 1280px) 376px, (min-width: 1024px) calc((100vw - 144px) / 3), (min-width: 768px) calc(50vw - 40px), (min-width: 640px) calc(50vw - 28px), calc(100vw - 32px)",
  panel: "(min-width: 1280px) 480px, (min-width: 1024px) calc(41.667vw - 56px), (min-width: 768px) calc(100vw - 56px), calc(100vw - 32px)",
  half: "(min-width: 1280px) 576px, (min-width: 1024px) calc(50vw - 64px), (min-width: 768px) calc(100vw - 56px), calc(100vw - 32px)",
  pair: "(min-width: 1280px) 280px, (min-width: 1024px) calc(25vw - 40px), (min-width: 768px) calc(50vw - 36px), (min-width: 640px) calc(50vw - 24px), calc(100vw - 32px)",
  article: "(min-width: 1280px) 780px, (min-width: 1024px) calc(66.667vw - 72px), (min-width: 768px) calc(100vw - 56px), calc(100vw - 32px)",
};

export function photoProps(src: string | undefined, sizes: string = photoSizes.card) {
  if (src) src = canonicalPhotoUrl(src);
  const name = photoNames.find(n => src === photoRoot + n + ".webp");
  if (!name) return {};
  const width = src === homeHero ? 1920 : 1200;
  const candidates = photoWidths(name).map(w => photoRoot + "responsive/" + name + "-" + w + ".webp " + w + "w");
  candidates.push(src + " " + width + "w");
  return { srcSet: candidates.join(", "), sizes, width, height: width === 1920 ? 1080 : 800 };
}

// Only known local assets can enter HTML. Omit href so older browsers skip the hint.
export function photoPreload(src: string | undefined, sizes: string) {
  const { srcSet } = photoProps(src, sizes);
  return srcSet ? `<link rel="preload" as="image" imagesrcset="${srcSet}" imagesizes="${sizes}" fetchpriority="high" />` : "";
}
