import { Fragment, useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Download, History, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AdminPager } from "@/components/dash/AdminPager";
import { adminApi, downloadCsv, fmtDate, qs, type Paged } from "@/lib/admin-api";

type Entry = {
  id: number;
  at: string | null;
  actor_email: string | null;
  method: string;
  path: string;
  action: string;
  summary: string;
  target_type: string | null;
  target_id: string | null;
  ip: string | null;
  details: Record<string, unknown> | null;
};
type AuditPage = Paged<Entry> & { target_types: string[] };

const AREAS: { id: string; label: string }[] = [
  { id: "", label: "Everything" },
  { id: "user.", label: "Users" },
  { id: "membership.", label: "School roles" },
  { id: "school.", label: "Schools" },
  { id: "order.", label: "Orders" },
  { id: "email.", label: "Emails" },
  { id: "settings.", label: "Platform settings" },
  { id: "tutor", label: "Tutors & applications" },
  { id: "cashout.", label: "Cashouts" },
  { id: "package.", label: "Packages" },
  { id: "subscription.", label: "Subscriptions" },
];

export function AdminAudit() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [since, setSince] = useState("");
  const [until, setUntil] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditPage | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const pageSize = 50;
  const filters = { q, action, actor, since, until };

  const load = useCallback(async () => {
    try {
      setData(await adminApi<AuditPage>(`/admin/audit${qs({ q, action, actor, since, until, page, page_size: pageSize })}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the activity log");
    }
  }, [q, action, actor, since, until, page]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold">
            <History className="h-7 w-7" /> Activity log
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every change made by a Madrasti admin — who did it, when, and what changed. Passwords and keys are never stored.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() =>
              void downloadCsv(`/admin/audit/export.csv${qs(filters)}`, "madrasti-activity-log.csv").catch((e) =>
                toast.error(e instanceof Error ? e.message : "Export failed"),
              )
            }
          >
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
        <div className="flex items-center gap-2 rounded-xl border bg-card px-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            className="w-full bg-transparent py-2 text-sm outline-none"
            placeholder="Search (email, school, order #…)"
            value={q}
            onChange={(e) => reset(() => setQ(e.target.value))}
          />
        </div>
        <select className="rounded-xl border bg-card px-3 py-2 text-sm" value={action} onChange={(e) => reset(() => setAction(e.target.value))}>
          {AREAS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        <input
          className="rounded-xl border bg-card px-3 py-2 text-sm"
          placeholder="Admin email"
          value={actor}
          onChange={(e) => reset(() => setActor(e.target.value))}
        />
        <input type="date" className="rounded-xl border bg-card px-3 py-2 text-sm" value={since} onChange={(e) => reset(() => setSince(e.target.value))} />
        <input type="date" className="rounded-xl border bg-card px-3 py-2 text-sm" value={until} onChange={(e) => reset(() => setUntil(e.target.value))} />
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-8 px-3 py-2" />
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">Admin</th>
              <th className="px-3 py-2">What happened</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items || []).map((e) => (
              <Fragment key={e.id}>
                <tr className="cursor-pointer border-b hover:bg-muted/40" onClick={() => setOpen(open === e.id ? null : e.id)}>
                  <td className="px-3 py-2 text-muted-foreground">
                    {open === e.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">{fmtDate(e.at, true)}</td>
                  <td className="px-3 py-2 text-xs">{e.actor_email || "—"}</td>
                  <td className="px-3 py-2">
                    <div>{e.summary}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {e.action}
                      {e.target_type ? ` · ${e.target_type}${e.target_id ? ` #${e.target_id}` : ""}` : ""}
                    </div>
                  </td>
                </tr>
                {open === e.id ? (
                  <tr className="border-b bg-muted/20">
                    <td />
                    <td colSpan={3} className="px-3 py-3 text-xs">
                      <p className="mb-1 text-muted-foreground">
                        {e.method} {e.path}
                        {e.ip ? ` · IP ${e.ip}` : ""}
                      </p>
                      {e.details ? (
                        <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-background p-2 font-mono text-[11px]">
                          {JSON.stringify(e.details, null, 2)}
                        </pre>
                      ) : (
                        <p className="text-muted-foreground">No extra details.</p>
                      )}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
            {data && !data.items.length ? (
              <tr>
                <td colSpan={4} className="px-3 py-10 text-center text-muted-foreground">
                  Nothing recorded for these filters yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {data ? <AdminPager page={page} pageSize={pageSize} total={data.total} onPage={setPage} /> : null}
    </div>
  );
}
