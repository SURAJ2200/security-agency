import { ChevronRight } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { Link } from "react-router-dom";

const EmbeddedHeaderContext = createContext(false);

export function EmbeddedSection({ children }: { children: ReactNode }) {
  return (
    <EmbeddedHeaderContext.Provider value={true}>
      {children}
    </EmbeddedHeaderContext.Provider>
  );
}

export type Breadcrumb = {
  label: string;
  to?: string;
};

export function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
}: {
  title: string;
  description?: string;
  breadcrumbs?: Breadcrumb[];
  actions?: ReactNode;
}) {
  const isEmbedded = useContext(EmbeddedHeaderContext);
  if (isEmbedded) {
    return actions ? (
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        {actions}
      </div>
    ) : null;
  }

  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-[#E2E5E9] pb-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-slategray">
            <Link to="/app/admin/dashboard" className="hover:text-royal">
              Admin
            </Link>
            {breadcrumbs.map((b, i) => (
              <span key={`${b.label}-${i}`} className="inline-flex items-center gap-1">
                <ChevronRight className="h-3 w-3" />
                {b.to ? (
                  <Link to={b.to} className="hover:text-royal">
                    {b.label}
                  </Link>
                ) : (
                  <span className="font-medium text-navy">{b.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 className="font-display text-[24px] font-semibold tracking-tight text-[#222222] sm:text-[26px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-[#555555]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
