import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  icons,
  Building2,
  GraduationCap,
  Users,
  Radio,
  BookOpen,
  Wallet,
  PoundSterling,
  CircleCheck,
  CircleAlert,
  ShoppingBag,
  Bell,
  ClipboardList,
  UserCog,
  TrendingUp,
  Banknote,
  Clock,
  type LucideIcon,
} from "lucide-react";

export type KpiTone = "emerald" | "blue" | "amber" | "teal" | "rose" | "violet" | "slate" | "gold";

const TONE: Record<
  KpiTone,
  { card: string; bubble: string; iconWrap: string; icon: string; accent: string }
> = {
  emerald: {
    card: "bg-[#e8f6ee]",
    bubble: "bg-[#cfead9]",
    iconWrap: "bg-[#d7efe2]",
    icon: "text-[#2f6b4f]",
    accent: "text-[#2f6b4f]",
  },
  blue: {
    card: "bg-[#e8f0fb]",
    bubble: "bg-[#d3e2f6]",
    iconWrap: "bg-[#dbe7f8]",
    icon: "text-[#3b5f8a]",
    accent: "text-[#3b5f8a]",
  },
  amber: {
    card: "bg-[#f7efe4]",
    bubble: "bg-[#ecdcc8]",
    iconWrap: "bg-[#f0e4d4]",
    icon: "text-[#8a5a2b]",
    accent: "text-[#8a5a2b]",
  },
  teal: {
    card: "bg-[#e6f4f4]",
    bubble: "bg-[#cfe7e7]",
    iconWrap: "bg-[#d7ecec]",
    icon: "text-[#2f6b6b]",
    accent: "text-[#2f6b6b]",
  },
  rose: {
    card: "bg-[#f8ebee]",
    bubble: "bg-[#efd5db]",
    iconWrap: "bg-[#f2dde3]",
    icon: "text-[#8a3f52]",
    accent: "text-[#8a3f52]",
  },
  violet: {
    card: "bg-[#efeaf8]",
    bubble: "bg-[#ddd2f0]",
    iconWrap: "bg-[#e6ddf4]",
    icon: "text-[#5b458a]",
    accent: "text-[#5b458a]",
  },
  slate: {
    card: "bg-[#eef1f4]",
    bubble: "bg-[#dde3ea]",
    iconWrap: "bg-[#e5eaef]",
    icon: "text-[#445466]",
    accent: "text-[#445466]",
  },
  gold: {
    card: "bg-[#f8f1df]",
    bubble: "bg-[#efe2c0]",
    iconWrap: "bg-[#f3e9cd]",
    icon: "text-[#8a6a22]",
    accent: "text-[#8a6a22]",
  },
};

const LABEL_ICON: { match: RegExp; icon: LucideIcon; tone: KpiTone }[] = [
  { match: /school/i, icon: Building2, tone: "teal" },
  { match: /tutor|teacher/i, icon: GraduationCap, tone: "violet" },
  { match: /user|staff|team|membership/i, icon: Users, tone: "blue" },
  { match: /live now|session/i, icon: Radio, tone: "emerald" },
  { match: /live class|class|offering|lesson/i, icon: BookOpen, tone: "teal" },
  { match: /cashout|payout|held|pending cash/i, icon: Banknote, tone: "amber" },
  { match: /profit|earning|net|gross|wallet|available/i, icon: Wallet, tone: "emerald" },
  { match: /paid student|paid amount|fees paid|collected/i, icon: CircleCheck, tone: "emerald" },
  { match: /unpaid|due|overdue|attention|pending/i, icon: CircleAlert, tone: "amber" },
  { match: /marketplace|order|shop/i, icon: ShoppingBag, tone: "gold" },
  { match: /fee|invoice|pound|amount|admin charge/i, icon: PoundSterling, tone: "gold" },
  { match: /student|child|enrol/i, icon: Users, tone: "emerald" },
  { match: /booking|request/i, icon: ClipboardList, tone: "blue" },
  { match: /notif|bell/i, icon: Bell, tone: "amber" },
  { match: /staff|cog/i, icon: UserCog, tone: "slate" },
  { match: /trend|growth/i, icon: TrendingUp, tone: "emerald" },
  { match: /time|clock|hour/i, icon: Clock, tone: "slate" },
];

export function resolveKpiMeta(label: string): { icon: LucideIcon; tone: KpiTone } {
  for (const row of LABEL_ICON) {
    if (row.match.test(label)) return { icon: row.icon, tone: row.tone };
  }
  return { icon: TrendingUp, tone: "slate" };
}

/** Pull leading currency off money strings so the big number stays short. */
export function splitKpiMoney(value: string): { currency: string | null; amount: string } {
  const v = value.trim();
  if (!v || v.includes("…")) return { currency: null, amount: value };
  // e.g. "GBP 136.00", "USD 1,200.50"
  let m = v.match(/^([A-Z]{3})\s+([\d,.]+.*)$/);
  if (m) return { currency: m[1]!, amount: m[2]! };
  // e.g. "£136.00", "$40", "€12.5"
  m = v.match(/^([£$€¥₹])\s*([\d,.]+.*)$/);
  if (m) return { currency: m[1]!, amount: m[2]! };
  return { currency: null, amount: value };
}

/** Count-up for values like `1,234.50`, `12 · £40.00`, or plain numbers. */
export function AnimatedValue({
  value,
  className,
  prefix = "",
  suffix = "",
}: {
  value: string;
  className?: string;
  prefix?: string;
  suffix?: string;
}) {
  const m = value.match(/^([^\d]*)([\d,.]+)(.*)$/);
  const target = m ? parseFloat(m[2]!.replace(/,/g, "")) : NaN;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (isNaN(target)) {
      setN(0);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 900);
      setN(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, value]);
  if (!m || isNaN(target) || value.includes("…")) {
    return (
      <span className={className}>
        {prefix}
        {value}
        {suffix}
      </span>
    );
  }
  const dec = (m[2]!.split(".")[1] ?? "").length;
  const formatted = n.toLocaleString("en-GB", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
  return (
    <span className={className}>
      {prefix}
      {m[1]}
      {formatted}
      {m[3]}
      {suffix}
    </span>
  );
}

export type KpiItem = {
  key?: string;
  label: string;
  value: string;
  hint?: string;
  /** Shown next to the icon (e.g. GBP / £) instead of inside the big number. */
  currency?: string;
  tone?: KpiTone;
  icon?: LucideIcon | string;
  trend?: string;
  /** Dashboard page id — makes the card open `/dashboard/$page`. */
  to?: string;
};

function IconNode({ icon, className }: { icon?: LucideIcon | string; className?: string }) {
  if (!icon) return null;
  if (typeof icon === "string") {
    const map = icons as Record<string, LucideIcon>;
    const I = map[icon] || TrendingUp;
    return <I className={className} />;
  }
  const I = icon;
  return <I className={className} />;
}

export function KpiCard({
  label,
  value,
  hint,
  currency,
  tone,
  icon,
  trend,
  to,
  index = 0,
  size = "md",
  className = "",
}: KpiItem & { index?: number; size?: "md" | "sm"; className?: string }) {
  const meta = resolveKpiMeta(label);
  const t = TONE[tone || meta.tone];
  const compact = size === "sm";
  const parsed = splitKpiMoney(value);
  const cur = (currency || parsed.currency || "").trim() || null;
  const displayAmount = parsed.currency ? parsed.amount : value;
  const style = { animationDelay: `${index * 50}ms`, animationDuration: "420ms" } as CSSProperties;
  const body = (
    <div
      className={`relative overflow-hidden rounded-2xl ${t.card} shadow-sm transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)] animate-in fade-in zoom-in-95 fill-mode-both ${
        compact ? "p-2.5" : "p-4"
      } ${to ? "cursor-pointer ring-offset-2 hover:ring-2 hover:ring-primary/30" : ""} ${className}`}
      style={style}
    >
      <div
        className={`pointer-events-none absolute rounded-full ${t.bubble} ${
          compact ? "-end-6 -top-8 h-16 w-16" : "-end-8 -top-10 h-28 w-28"
        }`}
        aria-hidden
      />
      {/* Line 1: icon + currency. Line 2: amount. Then label. */}
      <div className={`relative flex items-center justify-between gap-1.5 ${compact ? "mb-1" : ""}`}>
        <div className="flex min-w-0 items-center gap-1.5">
          <div
            className={`grid shrink-0 place-items-center rounded-xl ${t.iconWrap} ${
              compact ? "h-7 w-7" : "h-9 w-9"
            }`}
          >
            <IconNode icon={icon || meta.icon} className={`${compact ? "h-3.5 w-3.5" : "h-4 w-4"} ${t.icon}`} />
          </div>
          {cur ? (
            <span
              className={`shrink-0 font-bold uppercase tracking-wide ${t.accent} ${
                compact ? "text-[10px]" : "text-xs"
              }`}
            >
              {cur}
            </span>
          ) : null}
        </div>
        {trend ? (
          <span className={`inline-flex shrink-0 items-center gap-1 font-semibold ${t.accent} ${compact ? "text-[10px]" : "text-[11px]"}`}>
            <TrendingUp className="h-3 w-3" />
            {trend}
          </span>
        ) : null}
      </div>
      <AnimatedValue
        value={displayAmount}
        className={`relative mt-1.5 block truncate font-extrabold tracking-tight tabular-nums text-foreground ${
          compact
            ? displayAmount.replace(/\s/g, "").length >= 8
              ? "text-sm"
              : "text-base"
            : displayAmount.replace(/\s/g, "").length >= 10
              ? "text-lg"
              : displayAmount.replace(/\s/g, "").length >= 8
                ? "text-xl"
                : "text-2xl"
        }`}
      />
      <div
        className={`relative font-semibold uppercase tracking-wide text-muted-foreground ${
          compact ? "mt-1 text-[10px] leading-tight" : "mt-1.5 text-xs"
        }`}
      >
        {label}
      </div>
      {hint ? (
        <div className={`relative text-muted-foreground ${compact ? "mt-1 text-[10px] leading-snug line-clamp-2" : "mt-1.5 text-xs"}`}>
          {hint}
        </div>
      ) : null}
    </div>
  );
  if (to) {
    return (
      <Link to="/dashboard/$page" params={{ page: to }} className="block outline-none focus-visible:rounded-2xl focus-visible:ring-2 focus-visible:ring-primary">
        {body}
      </Link>
    );
  }
  return body;
}

export function KpiGrid({
  items,
  columns = "sm:grid-cols-2 xl:grid-cols-4",
  size = "md",
  empty,
  loading,
}: {
  items: KpiItem[];
  columns?: string;
  size?: "md" | "sm";
  empty?: ReactNode;
  loading?: boolean;
}) {
  const gap = size === "sm" ? "gap-2" : "gap-3";
  if (loading && !items.length) {
    return (
      <div className={`grid ${gap} ${columns}`}>
        {Array.from({ length: size === "sm" ? 7 : 4 }).map((_, i) => (
          <div key={i} className={`animate-pulse rounded-2xl bg-muted/60 ${size === "sm" ? "h-20" : "h-32"}`} />
        ))}
      </div>
    );
  }
  if (!items.length) {
    return empty ? <>{empty}</> : null;
  }
  return (
    <div className={`grid ${gap} ${columns}`}>
      {items.map((item, i) => (
        <KpiCard key={item.key || item.label} {...item} index={i} size={size} />
      ))}
    </div>
  );
}
