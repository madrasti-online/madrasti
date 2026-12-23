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

function contactLabel(value: string): string {
  if (value === "whatsapp") return tx("WhatsApp", "واتساب");
  if (value === "email") return tx("Email", "البريد");
  if (value === "call") return tx("Call", "اتصال");
  return value;
}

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
    if (!res.ok) throw new Error(`${tx("Load failed", "فشل التحميل")} (${res.status})`);
    setRows((await res.json()) as Enquiry[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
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
      if (!res.ok) throw new Error(data.detail || `${tx("Failed", "فشل")} (${res.status})`);
      toast.success(action === "done" ? tx("Marked done", "وُسِم كمنجز") : tx("Reopened", "أُعيد فتحه"));
      await load();
      if (detail?.id === id) {
        const next = ((await (
          await fetch(`${API_BASE}/modules/ops/school/enrol-requests?limit=200`, { headers: headers() })
        ).json()) as Enquiry[]).find((r) => r.id === id);
        setDetail(next || null);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Update failed", "فشل التحديث"));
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
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
        </div>
      </div>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title={tx("Enquiries guide", "دليل الاستفسارات")}
        description={tx("Enrol interest from your public school page.", "طلبات التسجيل من صفحة مدرستك العامة.")}
      >
        <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
          <li>{tx("Parents submit enrol requests from your public school page.", "يقدّم أولياء الأمور طلبات التسجيل من صفحة مدرستك العامة.")}</li>
          <li>{tx("Open a row to see full contact details and preferred contact method.", "افتح صفاً لرؤية بيانات التواصل كاملة وطريقة التواصل المفضّلة.")}</li>
          <li>
            {tx("Mark", "وسم")} <strong>{tx("Done", "منجز")}</strong> {tx("after you contact them. Reopen if needed.", "بعد التواصل معهم. أعد الفتح عند الحاجة.")}
          </li>
        </ol>
      </GuideDrawer>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", `${tx("All", "الكل")} (${counts.all})`],
            ["new", `${tx("New", "جديد")} (${counts.new})`],
            ["done", `${tx("Done", "منجز")} (${counts.done})`],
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
              <th className="px-3 py-2">{tx("Name", "الاسم")}</th>
              <th className="px-3 py-2">{tx("Email", "البريد")}</th>
              <th className="px-3 py-2">{tx("Mobile", "الجوال")}</th>
              <th className="px-3 py-2">{tx("Prefer", "التفضيل")}</th>
              <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
              <th className="px-3 py-2">{tx("Received", "الاستلام")}</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{r.requester_name}</td>
                <td className="px-3 py-2">{r.requester_email}</td>
                <td className="px-3 py-2">{r.requester_mobile}</td>
                <td className="px-3 py-2">{contactLabel(r.preferred_contact)}</td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      r.status === "new"
                        ? "bg-amber-100 text-amber-900"
                        : "bg-emerald-100 text-emerald-900"
                    }`}
                  >
                    {r.status === "new" ? tx("New", "جديد") : tx("Done", "منجز")}
                  </span>
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {r.created_at ? new Date(r.created_at).toLocaleString() : "—"}
                </td>
                <td className="px-3 py-2 text-end">
                  <Button size="sm" variant="outline" onClick={() => setDetail(r)}>
                    <Eye className="h-3.5 w-3.5" /> {tx("Open", "فتح")}
                  </Button>
                </td>
              </tr>
            ))}
            {visible.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">
                  <div className="inline-flex items-center gap-2">
                    <Inbox className="h-4 w-4" /> {tx("No enquiries yet", "لا توجد استفسارات بعد")}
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
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tx("Email", "البريد")}</div>
                  <a className="text-primary hover:underline" href={`mailto:${detail.requester_email}`}>
                    {detail.requester_email}
                  </a>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tx("Mobile", "الجوال")}</div>
                  <a className="text-primary hover:underline" href={`tel:${detail.requester_mobile}`}>
                    {detail.requester_mobile}
                  </a>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {tx("Preferred contact", "طريقة التواصل المفضّلة")}
                  </div>
                  <div>{contactLabel(detail.preferred_contact)}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tx("Status", "الحالة")}</div>
                  <div>{detail.status === "new" ? tx("New", "جديد") : tx("Done", "منجز")}</div>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tx("Received", "الاستلام")}</div>
                  <div>{detail.created_at ? new Date(detail.created_at).toLocaleString() : "—"}</div>
                </div>
                {detail.resolved_at ? (
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tx("Resolved", "أُغلق")}</div>
                    <div>{new Date(detail.resolved_at).toLocaleString()}</div>
                  </div>
                ) : null}
                {detail.note ? (
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tx("Note", "ملاحظة")}</div>
                    <p className="whitespace-pre-wrap">{detail.note}</p>
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {detail.status === "new" ? (
                  <Button disabled={busy} onClick={() => void setStatus(detail.id, "done")}>
                    {tx("Mark done", "وسم كمنجز")}
                  </Button>
                ) : (
                  <Button disabled={busy} variant="outline" onClick={() => void setStatus(detail.id, "reopen")}>
                    {tx("Reopen", "إعادة الفتح")}
                  </Button>
                )}
                {detail.preferred_contact === "whatsapp" ? (
                  <a
                    className="inline-flex items-center rounded-md border px-3 py-2 text-sm font-semibold hover:border-primary"
                    href={`https://wa.me/${detail.requester_mobile.replace(/[^\d+]/g, "").replace(/^\+/, "")}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {tx("WhatsApp", "واتساب")}
                  </a>
                ) : null}
                {detail.preferred_contact === "call" ? (
                  <a
                    className="inline-flex items-center rounded-md border px-3 py-2 text-sm font-semibold hover:border-primary"
                    href={`tel:${detail.requester_mobile}`}
                  >
                    {tx("Call", "اتصال")}
                  </a>
                ) : null}
                {detail.preferred_contact === "email" ? (
                  <a
                    className="inline-flex items-center rounded-md border px-3 py-2 text-sm font-semibold hover:border-primary"
                    href={`mailto:${detail.requester_email}`}
                  >
                    {tx("Email", "البريد")}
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
