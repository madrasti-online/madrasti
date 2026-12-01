import { useEffect, useMemo, useState } from "react";
import { icons, Circle, Search, TrendingUp, Download, Plus } from "lucide-react";
import { toast } from "sonner";
import type { PageSpec } from "@/data/dashboards";

export function DIcon({ name, className }: { name: string; className?: string }) {
  const map = icons as Record<string, React.ComponentType<{ className: string }>>;
  const alias: Record<string, string> = { CheckCircle2: "CircleCheck", PlayCircle: "CirclePlay", UserCircle: "CircleUser", AlertTriangle: "TriangleAlert", FileBarChart: "FileChartColumn", Undo2: "Undo2", Home: "House", BarChart: "ChartBar" };
  const I = map[name] ?? map[alias[name] ?? ""] ?? Circle;
  return <I className={className ?? ""} />;
}

const split = (s?: string, sep = ";") => (s ? s.split(sep).filter(Boolean) : []);

const tone = (v: string) => {
  const s = v.toLowerCase();
  if (/(active|paid|present|approved|published|issued|signed|healthy|live|succeeded|confirmed|completed|ok|on time|on|going|available|marked|taken|ready|resolved|enabled|refunded|delivered|registered|valid|full|sent|running|submitted)$/.test(s)) return "bg-primary/15 text-primary";
  if (/(pending|due|scheduled|draft|trial|waiting|open|in progress|upcoming|interview|new|unread|requested|marking|queued|interested|generating|offered|in use|review due|renewal due|needs info|low stock|investigating|under review|shipped|waiting list)$/.test(s)) return "bg-accent/20 text-accent-foreground";
  if (/(overdue|absent|late|at risk|failed|blocked|suspended|cancelled|out of stock|flagged|escalated|delayed|degraded|past due|warning|off|disabled|closed|read)$/.test(s)) return "bg-destructive/15 text-destructive";
  return "";
};

function Count({ value }: { value: string }) {
  const m = value.match(/^([^\d]*)([\d,.]+)(.*)$/);
  const target = m ? parseFloat(m[2]!.replace(/,/g, "")) : NaN;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (isNaN(target)) return;
    let raf = 0; const t0 = performance.now();
    const step = (t: number) => { const p = Math.min(1, (t - t0) / 900); setN(target * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!m || isNaN(target)) return <>{value}</>;
  const dec = (m[2]!.split(".")[1] ?? "").length;
  return <>{m[1]}{n.toLocaleString("en-GB", { minimumFractionDigits: dec, maximumFractionDigits: dec })}{m[3]}</>;
}

export function DashPage({ spec }: { spec: PageSpec }) {
  const [q, setQ] = useState("");
  const kpis = split(spec.kpis).map((k) => k.split("|"));
  const cols = split(spec.cols, ",");
  const rows = useMemo(() => split(spec.rows).map((r) => r.split(",")), [spec.rows]);
  const shown = rows.filter((r) => r.join(" ").toLowerCase().includes(q.toLowerCase()));
  const [chartTitle, chartData] = spec.chart ? spec.chart.split("|") : [];
  const bars = split(chartData, ",").map((b) => { const [l, v] = b.split(":"); return { l: l!, v: Number(v) }; });
  const max = Math.max(1, ...bars.map((b) => b.v));
  const feed = split(spec.feed).map((f) => f.split("|"));
  const actions = split(spec.actions, ",");

  return (
    <div key={spec.id} className="animate-in fade-in slide-in-from-bottom-2 space-y-6 duration-500">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-extrabold md:text-3xl">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/10 text-primary"><DIcon name={spec.icon} className="h-5 w-5" /></span>
            {spec.label}
          </h1>
          {spec.desc && <p className="mt-1 text-muted-foreground">{spec.desc}</p>}
        </div>
        <div className="flex gap-2">
          {actions.map((a, i) => (
            <button key={a} onClick={() => toast.success(`${a} — demo action`)} className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition hover:-translate-y-0.5 ${i === 0 ? "bg-primary text-primary-foreground shadow-[var(--shadow-soft)]" : "border bg-card"}`}>
              {i === 0 ? <Plus className="h-4 w-4" /> : <Download className="h-4 w-4" />}{a}
            </button>
          ))}
        </div>
      </div>

      {kpis.length > 0 && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {kpis.map(([l, v, t], i) => (
            <div key={l} style={{ animationDelay: `${i * 80}ms` }} className="animate-in fade-in zoom-in-95 fill-mode-both rounded-2xl border bg-card p-5 transition hover:-translate-y-1 hover:shadow-[var(--shadow-soft)]">
              <div className="text-sm text-muted-foreground">{l}</div>
              <div className="mt-1 text-2xl font-extrabold md:text-3xl"><Count value={v ?? ""} /></div>
              {t && <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary">{t.startsWith("+") && <TrendingUp className="h-3 w-3" />}{t}</div>}
            </div>
          ))}
        </div>
      )}

      {(bars.length > 0 || feed.length > 0) && (
        <div className={`grid gap-4 ${bars.length && feed.length ? "lg:grid-cols-3" : ""}`}>
          {bars.length > 0 && (
            <div className="rounded-2xl border bg-card p-5 lg:col-span-2">
              <div className="mb-4 font-bold">{chartTitle}</div>
              <div className="flex h-48 items-end gap-3">
                {bars.map((b, i) => (
                  <div key={b.l} className="flex flex-1 flex-col items-center gap-2">
                    <div className="text-xs font-semibold text-muted-foreground">{b.v}</div>
                    <div className="w-full origin-bottom animate-grow rounded-t-xl bg-gradient-to-t from-primary to-glow" style={{ height: `${(b.v / max) * 140}px`, animationDelay: `${i * 70}ms` }} />
                    <div className="text-xs text-muted-foreground">{b.l}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {feed.length > 0 && (
            <div className="rounded-2xl border bg-card p-5">
              <div className="mb-3 font-bold">{bars.length ? "Latest activity" : "Highlights"}</div>
              <ul className="space-y-3">
                {feed.map(([t, m], i) => (
                  <li key={i} style={{ animationDelay: `${i * 90}ms` }} className="animate-in fade-in slide-in-from-right-2 fill-mode-both flex gap-3 rounded-xl p-2 transition hover:bg-muted">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                    <div><div className="text-sm font-semibold">{t}</div><div className="text-xs text-muted-foreground">{m}</div></div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {cols.length > 0 && (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <div className="flex items-center justify-between gap-3 border-b p-4">
            <div className="font-bold">{rows.length} records</div>
            <label className="flex items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-sm">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="w-32 bg-transparent outline-none md:w-48" />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-start text-xs uppercase tracking-wide text-muted-foreground">
                <tr>{cols.map((c) => <th key={c} className="px-4 py-3 text-start font-semibold">{c}</th>)}</tr>
              </thead>
              <tbody>
                {shown.map((r, i) => (
                  <tr key={i} onClick={() => toast(`${r[0]}`, { description: r.slice(1).join(" · ") })} className="cursor-pointer border-t transition hover:bg-primary/5">
                    {cols.map((_, j) => {
                      const v = (r[j] ?? "").trim(); const t = tone(v);
                      return <td key={j} className={`whitespace-nowrap px-4 py-3 ${j === 0 ? "font-semibold" : ""}`}>{t && j > 0 ? <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${t}`}>{v}</span> : v}</td>;
                    })}
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan={cols.length} className="px-4 py-8 text-center text-muted-foreground">No matches</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
