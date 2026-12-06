import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { tx } from "@/lib/i18n";

type Icon = ComponentType<{ className?: string }>;

export type Tone = "emerald" | "blue" | "amber" | "rose" | "violet" | "teal" | "slate";

const TONES: Record<Tone, { chip: string; soft: string; icon: string; ring: string }> = {
  emerald: { chip: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300", soft: "from-emerald-500/15 via-emerald-500/5", icon: "bg-emerald-500 text-white", ring: "border-emerald-200 dark:border-emerald-500/30" },
  blue: { chip: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300", soft: "from-sky-500/15 via-sky-500/5", icon: "bg-sky-500 text-white", ring: "border-sky-200 dark:border-sky-500/30" },
  amber: { chip: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300", soft: "from-amber-500/15 via-amber-500/5", icon: "bg-amber-500 text-white", ring: "border-amber-200 dark:border-amber-500/30" },
  rose: { chip: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300", soft: "from-rose-500/15 via-rose-500/5", icon: "bg-rose-500 text-white", ring: "border-rose-200 dark:border-rose-500/30" },
  violet: { chip: "bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300", soft: "from-violet-500/15 via-violet-500/5", icon: "bg-violet-500 text-white", ring: "border-violet-200 dark:border-violet-500/30" },
  teal: { chip: "bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300", soft: "from-teal-500/15 via-teal-500/5", icon: "bg-teal-600 text-white", ring: "border-teal-200 dark:border-teal-500/30" },
  slate: { chip: "bg-muted text-muted-foreground", soft: "from-slate-500/10 via-slate-500/5", icon: "bg-slate-600 text-white", ring: "border-border" },
};

export const toneClasses = (t: Tone) => TONES[t];

export function PageHero({
  icon: I,
  title,
  subtitle,
  actions,
  tone = "emerald",
  children,
}: {
  icon: Icon;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  tone?: Tone;
  children?: ReactNode;
}) {
  const t = TONES[tone];
  return (
    <div className={cn("relative overflow-hidden rounded-3xl border bg-gradient-to-br to-transparent p-5 shadow-sm sm:p-6", t.soft, t.ring)}>
      <div className="pointer-events-none absolute -end-10 -top-10 h-40 w-40 rounded-full bg-white/40 blur-2xl dark:bg-white/5" />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl shadow-sm", t.icon)}>
            <I className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
            {subtitle ? <div className="mt-1 text-sm text-muted-foreground">{subtitle}</div> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children ? <div className="relative mt-5">{children}</div> : null}
    </div>
  );
}

export function Panel({
  title,
  icon: I,
  action,
  children,
  className,
  hint,
}: {
  title?: ReactNode;
  icon?: Icon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  hint?: ReactNode;
}) {
  return (
    <section className={cn("rounded-2xl border bg-card p-4 shadow-sm sm:p-5", className)}>
      {title || action ? (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-base font-semibold">
              {I ? <I className="h-4 w-4 text-primary" /> : null}
              {title}
            </div>
            {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Chip({ tone = "slate", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", TONES[tone].chip, className)}>
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  tone = "slate",
  icon: I,
  to,
  onClick,
  active,
}: {
  label: string;
  value: ReactNode;
  tone?: Tone;
  icon?: Icon;
  to?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const body = (
    <div
      className={cn(
        "flex h-full items-center gap-3 rounded-2xl border bg-card/80 p-3 text-start shadow-sm backdrop-blur transition",
        (to || onClick) && "hover:-translate-y-0.5 hover:border-primary hover:shadow",
        active && "border-primary ring-2 ring-primary/20",
      )}
    >
      {I ? (
        <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", TONES[tone].chip)}>
          <I className="h-4 w-4" />
        </div>
      ) : null}
      <div className="min-w-0">
        <div className="text-xl font-bold tabular-nums leading-tight">{value}</div>
        <div className="truncate text-xs text-muted-foreground">{label}</div>
      </div>
    </div>
  );
  if (to)
    return (
      <Link to="/dashboard/$page" params={{ page: to }} className="block">
        {body}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className="block w-full">
        {body}
      </button>
    );
  return body;
}

export function Empty({ icon: I, title, hint, action }: { icon: Icon; title: string; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-10 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-muted">
        <I className="h-6 w-6 text-muted-foreground" />
      </div>
      <div className="font-semibold">{title}</div>
      {hint ? <div className="max-w-md text-sm text-muted-foreground">{hint}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> {tx("Loading…", "جارٍ التحميل…")}
    </div>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">{children}</div>;
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

export const selectCls =
  "h-9 rounded-md border border-input bg-background px-2 text-sm shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

/** Small data loader: `{ data, loading, error, reload }`. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await run());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [run]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, loading, error, reload, setData };
}

export const fmtDate = (d?: string | null, lang: string = "en") =>
  d ? new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString(lang === "ar" ? "ar" : "en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "\ufeff" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Minimal CSV/TSV parser (quoted fields, commas, tabs or semicolons). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\ufeff/, "");
  const first = clean.split(/\r?\n/, 1)[0] ?? "";
  const delim = first.includes("\t") ? "\t" : first.split(";").length > first.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (q) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c)) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c)) rows.push(row);
  return rows;
}

export const WEEKDAYS: [string, string][] = [
  ["Monday", "الاثنين"],
  ["Tuesday", "الثلاثاء"],
  ["Wednesday", "الأربعاء"],
  ["Thursday", "الخميس"],
  ["Friday", "الجمعة"],
  ["Saturday", "السبت"],
  ["Sunday", "الأحد"],
];

export const weekday = (i: number) => tx(WEEKDAYS[i]?.[0] ?? "", WEEKDAYS[i]?.[1] ?? "");

export function gradeBand(pct: number | null | undefined): { label: string; tone: Tone } {
  if (pct == null) return { label: "—", tone: "slate" };
  if (pct >= 90) return { label: tx("Excellent", "ممتاز"), tone: "emerald" };
  if (pct >= 80) return { label: tx("Very good", "جيد جدًا"), tone: "teal" };
  if (pct >= 65) return { label: tx("Good", "جيد"), tone: "blue" };
  if (pct >= 50) return { label: tx("Pass", "مقبول"), tone: "amber" };
  return { label: tx("Needs support", "يحتاج دعمًا"), tone: "rose" };
}
