import { useEffect, useMemo, useState } from "react";
import { Eye, Inbox, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Enquiry = {
  id: number;
  requester_name: string;
  requester_email: string;
  requester_mobile: string;
  preferred_contact: string;
  status: string;
  note?: string | null;
  created_at?: string | null;
  resolved_at?: string | null;
};

type Filter = "all" | "new" | "done";

const CONTACT_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp",
  email: "Email",
  call: "Call",
};

export function SchoolEnquiries() {
  useLang();
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [detail, setDetail] = useState<Enquiry | null>(null);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/school/enrol-requests?limit=200`, {
      headers: headers(),
    });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setRows((await res.json()) as Enquiry[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const visible = useMemo(() => {
    if (filter === "all") return rows;
    return rows.filter((r) => r.status === filter);
  }, [rows, filter]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      new: rows.filter((r) => r.status === "new").length,
      done: rows.filter((r) => r.status === "done").length,
    }),
    [rows],
  );

  const setStatus = async (id: number, action: "done" | "reopen") => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/enrol-requests/${id}/${action}`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(action === "done" ? "Marked done" : "Reopened");
      await load();
      if (detail?.id === id) {
        const next = ((await (
          await fetch(`${API_BASE}/modules/ops/school/enrol-requests?limit=200`, { headers: headers() })
        ).json()) as Enquiry[]).find((r) => r.id === id);
        setDetail(next || null);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Enquiries", "الاستفسارات")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="Enquiries guide"
        description="Enrol interest from your public school page."
      >
        <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
          <li>Parents submit enrol requests from your public school page.</li>
          <li>Open a row to see full contact details and preferred contact method.</li>
          <li>Mark <strong>Done</strong> after you contact them. Reopen if needed.</li>
        </ol>
      </GuideDrawer>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", `All (${counts.all})`],
            ["new", `New (${counts.new})`],
            ["done", `Done (${counts.done})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
              filter === id ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Mobile</th>
              <th className="px-3 py-2">Prefer</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Received</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{r.requester_name}</td>
                <td className="px-3 py-2">{r.requester_email}</td>
                <td className="px-3 py-2">{r.requester_mobile}</td>
                <td className="px-3 py-2">{CONTACT_LABEL[r.preferred_contact] || r.preferred_contact}</td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      r.status === "new"
                        ? "bg-amber-100 text-amber-900"
                        : "bg-emerald-100 text-emerald-900"
                    }`}
                  >
                    {r.status === "new" ? "New" : "Done"}
                  </span>
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {r.created_at ? new Date(r.created_at).toLocaleString() : "—"}
                </td>
                <td className="px-3 py-2 text-end">
                  <Button size="sm" variant="outline" onClick={() => setDetail(r)}>
                    <Eye className="h-3.5 w-3.5" /> Open
                  </Button>
                </td>
              </tr>
            ))}
            {visible.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">
                  <div className="inline-flex items-center gap-2">
                    <Inbox className="h-4 w-4" /> No enquiries yet
                  </div>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Sheet open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-md">
          {detail ? (
            <>
              <SheetHeader className="text-start">
                <SheetTitle>{detail.requester_name}</SheetTitle>
              </SheetHeader>
              <div className="space-y-3 text-sm">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Email</div>
                  <a className="text-primary hover:underline" href={`mailto:${detail.requester_email}`}>
                    {detail.requester_email}
                  </a>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mobile</div>
                  <a className="text-primary hover:underline" href={`tel:${detail.requester_mobile}`}>
                    {detail.requester_mobile}
                  </a>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Preferred contact
                  </div>
                  <div>{CONTACT_LABEL[detail.preferred_contact] || detail.preferred_contact}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</div>
                  <div>{detail.status === "new" ? "New" : "Done"}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Received</div>
                  <div>{detail.created_at ? new Date(detail.created_at).toLocaleString() : "—"}</div>
                </div>
                {detail.resolved_at ? (
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Resolved</div>
                    <div>{new Date(detail.resolved_at).toLocaleString()}</div>
                  </div>
                ) : null}
                {detail.note ? (
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Note</div>
                    <p className="whitespace-pre-wrap">{detail.note}</p>
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {detail.status === "new" ? (
                  <Button disabled={busy} onClick={() => void setStatus(detail.id, "done")}>
                    Mark done
                  </Button>
                ) : (
                  <Button disabled={busy} variant="outline" onClick={() => void setStatus(detail.id, "reopen")}>
                    Reopen
                  </Button>
                )}
                {detail.preferred_contact === "whatsapp" ? (
                  <a
                    className="inline-flex items-center rounded-md border px-3 py-2 text-sm font-semibold hover:border-primary"
                    href={`https://wa.me/${detail.requester_mobile.replace(/[^\d+]/g, "").replace(/^\+/, "")}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    WhatsApp
                  </a>
                ) : null}
                {detail.preferred_contact === "call" ? (
                  <a
                    className="inline-flex items-center rounded-md border px-3 py-2 text-sm font-semibold hover:border-primary"
                    href={`tel:${detail.requester_mobile}`}
                  >
                    Call
                  </a>
                ) : null}
                {detail.preferred_contact === "email" ? (
                  <a
                    className="inline-flex items-center rounded-md border px-3 py-2 text-sm font-semibold hover:border-primary"
                    href={`mailto:${detail.requester_email}`}
                  >
                    Email
                  </a>
                ) : null}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
