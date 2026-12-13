import { ArticleMarkdown } from "@/components/public/ArticleMarkdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { calculateReadingStats, sanitizeSafeUrl } from "@/lib/blog-utils";
import {
  Bold,
  Eraser,
  Eye,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Monitor,
  Quote,
  Redo2,
  Smartphone,
  Table2,
  Undo2,
} from "lucide-react";
import { type ClipboardEvent, useRef, useState } from "react";

type MediaOption = {
  id: string;
  slug: string;
  title: string;
  url: string;
  alt: string;
};

type BlogMetaState = {
  category: string;
  author: string;
  tags: string;
  seoTitle: string;
  metaDescription: string;
  featured: boolean;
};

type BlogEditorPanelProps = {
  title: string;
  excerpt: string;
  imageUrl: string;
  imageAlt: string;
  body: string;
  meta: BlogMetaState;
  mediaOptions: MediaOption[];
  onBodyChange: (nextBody: string) => void;
  onMetaChange: (nextMeta: BlogMetaState) => void;
};

function htmlToSafeMarkdown(html: string): string | null {
  if (!html || typeof DOMParser === "undefined") return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || "";
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(walk).join("");
    switch (tag) {
      case "h1":
      case "h2":
        return `\n\n## ${inner.trim()}\n\n`;
      case "h3":
        return `\n\n### ${inner.trim()}\n\n`;
      case "h4":
        return `\n\n#### ${inner.trim()}\n\n`;
      case "strong":
      case "b":
        return inner.trim() ? `**${inner.trim()}**` : "";
      case "em":
      case "i":
        return inner.trim() ? `*${inner.trim()}*` : "";
      case "blockquote":
        return `\n\n> ${inner.trim().replace(/\n+/g, "\n> ")}\n\n`;
      case "a": {
        const safeHref = sanitizeSafeUrl(el.getAttribute("href"), "link");
        return safeHref ? `[${inner.trim() || safeHref}](${safeHref})` : inner;
      }
      case "ul":
        return `\n\n${Array.from(el.children)
          .map((li) => `- ${walk(li).trim()}`)
          .join("\n")}\n\n`;
      case "ol":
        return `\n\n${Array.from(el.children)
          .map((li, i) => `${i + 1}. ${walk(li).trim()}`)
          .join("\n")}\n\n`;
      case "li":
        return inner;
      case "br":
        return "\n";
      case "p":
      case "div":
        return inner.trim() ? `\n\n${inner.trim()}\n\n` : "";
      default:
        return inner;
    }
  };
  const converted = walk(doc.body).replace(/\n{3,}/g, "\n\n").trim();
  return converted || null;
}

export function BlogEditorPanel({
  title,
  excerpt,
  imageUrl,
  imageAlt,
  body,
  meta,
  mediaOptions,
  onBodyChange,
  onMetaChange,
}: BlogEditorPanelProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [viewMode, setViewMode] = useState<"edit" | "split" | "preview">("split");
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [showImageInsert, setShowImageInsert] = useState(false);
  const [inlineImgUrl, setInlineImgUrl] = useState("");
  const [inlineImgAlt, setInlineImgAlt] = useState("");

  const stats = calculateReadingStats(body);
  const safeCoverUrl = sanitizeSafeUrl(imageUrl, "image");

  const commitBody = (next: string) => {
    setUndoStack((prev) => [...prev.slice(-24), body]);
    setRedoStack([]);
    onBodyChange(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, body]);
    onBodyChange(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, body]);
    onBodyChange(next);
  };

  const wrapSelection = (before: string, after: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      commitBody(`${body}${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const selected = body.slice(start, end) || fallbackText;
    const next = `${body.slice(0, start)}${before}${selected}${after}${body.slice(end)}`;
    commitBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const insertAtLineStart = (prefix: string, fallbackText: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const selected = body.slice(start, end) || fallbackText;
    const needsLeadingNewline = start > 0 && body[start - 1] !== "\n" ? "\n" : "";
    const formatted = selected
      .split("\n")
      .map((line) => `${prefix}${line}`)
      .join("\n");
    const next = `${body.slice(0, start)}${needsLeadingNewline}${formatted}${body.slice(end)}`;
    commitBody(next);
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const html = e.clipboardData?.getData("text/html");
    if (!html || !/<(h[1-4]|strong|b|em|i|ul|ol|li|blockquote|a)\b/i.test(html)) {
      return;
    }
    const md = htmlToSafeMarkdown(html);
    if (!md) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    commitBody(`${body.slice(0, start)}${md}${body.slice(end)}`);
  };

  return (
    <div className="space-y-4 md:col-span-2">
      {/* Blog Metadata & SEO Fields */}
      <div className="grid gap-3 rounded-lg border border-navy/15 bg-slate-50/70 p-3 md:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy">Category</label>
          <Input
            placeholder="e.g. Security Services"
            value={meta.category}
            onChange={(e) => onMetaChange({ ...meta, category: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy">Author</label>
          <Input
            placeholder="e.g. RajCommando Security Services"
            value={meta.author}
            onChange={(e) => onMetaChange({ ...meta, author: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy">Tags (comma-separated)</label>
          <Input
            placeholder="Security Guards, Corporate Security"
            value={meta.tags}
            onChange={(e) => onMetaChange({ ...meta, tags: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy">SEO Title</label>
          <Input
            placeholder="Optional SEO title"
            value={meta.seoTitle}
            onChange={(e) => onMetaChange({ ...meta, seoTitle: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-navy">SEO Meta Description</label>
          <Input
            placeholder="Optional meta description"
            value={meta.metaDescription}
            onChange={(e) => onMetaChange({ ...meta, metaDescription: e.target.value })}
          />
        </div>
        <div className="flex items-end pb-2">
          <label className="flex items-center gap-2 text-xs font-medium text-navy">
            <input
              type="checkbox"
              checked={meta.featured}
              onChange={(e) => onMetaChange({ ...meta, featured: e.target.checked })}
            />
            Featured Article on Blog Listing
          </label>
        </div>
      </div>

      {/* Editor Mode Bar + Stats */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-lg border border-navy/15 bg-slate-50 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" size="sm" variant="outline" title="Heading 2" onClick={() => insertAtLineStart("## ", "Section Heading")}>
            <Heading2 className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" title="Heading 3" onClick={() => insertAtLineStart("### ", "Subsection Heading")}>
            <Heading3 className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" title="Bold" onClick={() => wrapSelection("**", "**", "bold text")}>
            <Bold className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" title="Italic" onClick={() => wrapSelection("*", "*", "italic text")}>
            <Italic className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" title="Bullet List" onClick={() => insertAtLineStart("- ", "List item")}>
            <List className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" title="Numbered List" onClick={() => insertAtLineStart("1. ", "First item")}>
            <ListOrdered className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" title="Blockquote" onClick={() => insertAtLineStart("> ", "Key takeaway")}>
            <Quote className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            title="Insert Link"
            onClick={() => wrapSelection("[", "](https://)", "link text")}
          >
            <Link2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            title="Insert Table"
            onClick={() =>
              commitBody(
                `${body}\n\n| Requirement | Details |\n| --- | --- |\n| Shift Coverage | 24x7 Rotational |\n`,
              )
            }
          >
            <Table2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            title="Insert Inline Image"
            onClick={() => setShowImageInsert((v) => !v)}
          >
            <ImagePlus className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" title="Undo" disabled={undoStack.length === 0} onClick={handleUndo}>
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" title="Redo" disabled={redoStack.length === 0} onClick={handleRedo}>
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            title="Clear Markdown formatting in selection"
            onClick={() => {
              const el = textareaRef.current;
              if (!el) return;
              const s = el.selectionStart ?? 0;
              const e = el.selectionEnd ?? 0;
              if (s === e) return;
              const cleaned = body.slice(s, e).replace(/[*_`>#]/g, "");
              commitBody(`${body.slice(0, s)}${cleaned}${body.slice(e)}`);
            }}
          >
            <Eraser className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex items-center gap-2 text-xs text-slategray">
          <span>
            {stats.words} words · {stats.label}
          </span>
          <div className="flex rounded border border-navy/15 bg-white p-0.5">
            {(["edit", "split", "preview"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`rounded px-2 py-1 text-xs font-medium capitalize ${
                  viewMode === mode ? "bg-[#86242A] text-white" : "text-navy hover:bg-slate-100"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
          {viewMode !== "edit" && (
            <div className="flex rounded border border-navy/15 bg-white p-0.5">
              <button
                type="button"
                aria-label="Desktop preview"
                onClick={() => setPreviewDevice("desktop")}
                className={`rounded p-1 ${previewDevice === "desktop" ? "bg-slate-200 text-navy" : "text-slategray"}`}
              >
                <Monitor className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Mobile preview"
                onClick={() => setPreviewDevice("mobile")}
                className={`rounded p-1 ${previewDevice === "mobile" ? "bg-slate-200 text-navy" : "text-slategray"}`}
              >
                <Smartphone className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {showImageInsert && (
        <div className="grid gap-2 rounded border border-navy/15 bg-slate-50 p-3 md:grid-cols-4">
          <Input
            placeholder="Image URL (/images/rajcommando/... or https://...)"
            value={inlineImgUrl}
            onChange={(e) => setInlineImgUrl(e.target.value)}
          />
          <Input
            placeholder="Image caption / alt text"
            value={inlineImgAlt}
            onChange={(e) => setInlineImgAlt(e.target.value)}
          />
          {mediaOptions.length > 0 && (
            <select
              aria-label="Insert image from Media Library"
              className="h-9 rounded border border-navy/15 bg-white px-2 text-xs"
              value=""
              onChange={(e) => {
                const m = mediaOptions.find((opt) => opt.id === e.target.value);
                if (m) {
                  setInlineImgUrl(m.url);
                  setInlineImgAlt(m.alt || m.title);
                }
              }}
            >
              <option value="">Pick from Media Library...</option>
              {mediaOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => {
              const safe = sanitizeSafeUrl(inlineImgUrl, "image");
              if (!safe) return;
              commitBody(`${body}\n\n![${inlineImgAlt || "Security operations"}](${safe})\n`);
              setInlineImgUrl("");
              setInlineImgAlt("");
              setShowImageInsert(false);
            }}
          >
            Insert into Article
          </Button>
        </div>
      )}

      {/* Editor & Live Preview Grid */}
      <div className={`grid gap-4 ${viewMode === "split" ? "lg:grid-cols-2" : "grid-cols-1"}`}>
        {viewMode !== "preview" && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-navy">
              Article Body (Markdown supported — paste from Word, Docs or ChatGPT)
            </label>
            <textarea
              ref={textareaRef}
              rows={14}
              placeholder="Write or paste Markdown article content (## Headings, - Bullet points, **bold**, ![alt](url))..."
              value={body}
              onPaste={handlePaste}
              onChange={(e) => onBodyChange(e.target.value)}
              className="w-full rounded-md border border-navy/15 bg-white px-3 py-2 font-mono text-[13px] leading-relaxed text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#86242A]"
            />
          </div>
        )}

        {viewMode !== "edit" && (
          <div className="rounded-lg border border-navy/15 bg-white p-4">
            <div className="mb-3 flex items-center gap-1.5 border-b border-slate-200 pb-2 text-xs font-semibold text-navy">
              <Eye className="h-3.5 w-3.5 text-[#86242A]" />
              <span>Live Public Article Preview ({previewDevice})</span>
            </div>
            <div
              className={`max-h-[460px] overflow-y-auto pr-1 ${
                previewDevice === "mobile" ? "mx-auto max-w-[360px] rounded border border-slate-200 p-3" : ""
              }`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#86242A]">
                {meta.category || "Security Insights"} · {stats.label}
              </p>
              <h2 className="mt-1 text-[22px] font-semibold leading-tight text-[#222222]">
                {title || "Untitled Article"}
              </h2>
              {excerpt && <p className="mt-2 text-[14px] text-[#555555]">{excerpt}</p>}
              {safeCoverUrl && (
                <img
                  src={safeCoverUrl}
                  alt={imageAlt || title || "Cover preview"}
                  className="my-4 aspect-[16/9] h-auto w-full rounded border border-[#DEDEDA] bg-[#F5F4F0] object-contain object-center"
                />
              )}
              {body ? (
                <ArticleMarkdown content={body} />
              ) : (
                <p className="mt-4 text-xs text-slategray">Start typing to preview formatted headings, lists and paragraphs.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
