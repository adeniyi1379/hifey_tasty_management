import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { statusMeta, type StockStatus } from "@/lib/status";

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:mb-7 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="display-title">{title}</h1>
        {description && (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-600">{description}</p>
        )}
      </div>
      {action && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
          {action}
        </div>
      )}
    </header>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("panel p-4 sm:p-5", className)}>{children}</section>;
}

const statTones = {
  brand: {
    icon: "bg-brand-50 text-brand-700",
  },
  palm: {
    icon: "bg-palm-50 text-palm-700",
  },
  gold: {
    icon: "bg-gold-50 text-gold-700",
  },
  red: {
    icon: "bg-red-50 text-red-700",
  },
  plain: {
    icon: "bg-stone-100 text-stone-600",
  },
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "plain",
  compact = false,
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: keyof typeof statTones;
  compact?: boolean;
  className?: string;
}) {
  const styles = statTones[tone];
  return (
    <Card className={cn("relative overflow-hidden", compact ? "p-3.5 sm:p-4" : undefined, className)}>
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] text-stone-500 sm:text-[11px] sm:tracking-[0.14em]">
          {label}
        </p>
        {Icon && (
          <span
            className={cn(
              "grid shrink-0 place-items-center rounded-xl",
              compact ? "h-8 w-8" : "h-9 w-9",
              styles.icon,
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
          </span>
        )}
      </div>
      <p
        className={cn(
          "stat-value break-words",
          compact ? "mt-2.5 text-[1.3rem] sm:text-[1.7rem]" : "mt-3 text-[1.35rem] sm:text-[2rem]",
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-1.5 text-[11px] leading-relaxed text-stone-500 sm:mt-2 sm:text-xs">{hint}</p>}
    </Card>
  );
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("chip", className)}>{children}</span>;
}

export function StockBadge({ status }: { status: StockStatus }) {
  const meta = statusMeta[status];
  return (
    <Badge className={meta.badge}>
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} aria-hidden />
      {meta.label}
    </Badge>
  );
}

export function EmptyState({
  title,
  hint,
  icon: Icon,
  action,
}: {
  title: string;
  hint?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-stone-300 bg-stone-50/60 px-6 py-10 text-center">
      {Icon && (
        <span className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-white text-stone-500 shadow-sm">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
      )}
      <p className="font-semibold text-stone-700">{title}</p>
      {hint && <p className="mt-1 max-w-md text-sm leading-relaxed text-stone-500">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

type Column = string | { label: string; className?: string };

export function DataTable({
  headers,
  children,
  className,
}: {
  headers: Column[];
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-line bg-white shadow-card", className)}>
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              {headers.map((header) => {
                const label = typeof header === "string" ? header : header.label;
                const hidden = typeof header === "string" ? undefined : header.className;
                return (
                  <th key={label} scope="col" className={hidden}>
                    {label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Progressive disclosure for long history tables. Lists fetch a bounded first
 * page and grow only when asked, so no screen renders thousands of rows.
 */
export function LoadMore({
  shown,
  hasMore,
  isLoading,
  onClick,
}: {
  shown: number;
  hasMore: boolean;
  isLoading?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="mt-4 flex flex-col items-center gap-1.5">
      {hasMore && (
        <button
          type="button"
          onClick={onClick}
          disabled={isLoading}
          className="btn btn-secondary btn-sm"
        >
          {isLoading ? "Loading…" : "Show more"}
        </button>
      )}
      <p className="text-xs text-stone-500">
        Showing {shown} most recent{hasMore ? "" : " · end of list"}
      </p>
    </div>
  );
}
