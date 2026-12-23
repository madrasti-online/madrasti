import { useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { apiMe, getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { ReportSafetyConcern } from "@/components/dash/ReportSafetyConcern";

type CaseRow = {
  id: number;
  ref_code: string;
  school_name?: string | null;
  student_name: string;
  category: string;
  category_label?: string;
  summary?: string;
  reported_by?: string | null;
  severity: string;
  status: string;
  jurisdiction?: string;
  assigned_officer_user_id?: number | null;
  immediate_danger?: boolean;
  follow_up_on?: string | null;
  created_at?: string | null;
  notes?: { id: number; body: string; created_at?: string | null }[];
  actions?: { id: number; action_type: string; body: string; created_at?: string | null }[];
  history?: { id: number; action: string; detail?: string | null; created_at?: string | null }[];
  closure_reason?: string | null;
  external_referral?: string | null;
};

type Officer = {
  id: number;
  role: string;
  full_name: string;
  position?: string | null;
  email: string;
  phone?: string | null;
  user_id?: number | null;
  confirmed: boolean;
  is_active: boolean;
};

type Meta = { can_manage_cases?: boolean; is_platform_officer?: boolean; school_safeguarding_ready?: boolean };

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

const emptyOfficerForm = {
  role: "dsl",
  full_name: "",
  position: "",
  email: "",
  phone: "",
  confirmed: true,
  link_current_user: true,
};

const CASE_STATUSES = ["New", "Under Review", "Action Required", "Monitoring", "Escalated", "Closed"] as const;
const CASE_SEVERITIES = ["Low", "Medium", "High", "Critical"] as const;

function caseStatusLabel(status: string) {
  if (status === "New") return tx("New", "جديدة");
  if (status === "Under Review") return tx("Under Review", "قيد المراجعة");
  if (status === "Action Required") return tx("Action Required", "إجراء مطلوب");
  if (status === "Monitoring") return tx("Monitoring", "متابعة");
  if (status === "Escalated") return tx("Escalated", "مصعّدة");
  if (status === "Closed") return tx("Closed", "مغلقة");
  return status;
}

function severityLabel(severity: string) {
  if (severity === "Low") return tx("Low", "منخفضة");
  if (severity === "Medium") return tx("Medium", "متوسطة");
  if (severity === "High") return tx("High", "مرتفعة");
  if (severity === "Critical") return tx("Critical", "حرجة");
  return severity;
}

function officerRoleLabel(role: string) {
  if (role === "dsl") return tx("Designated Safeguarding Lead", "مسؤول حماية الطفل المعيّن");
  if (role === "deputy") return tx("Deputy", "نائب");
  return role;
}

export function SafeguardingCases({ scope }: { scope: "school" | "admin" }) {
  useLang();
  const [rows, setRows] = useState<CaseRow[]>([]);
  const [filter, setFilter] = useState("");
  const [severity, setSeverity] = useState("");
  const [meta, setMeta] = useState<Meta | null>(null);
  const [stats, setStats] = useState<{ total?: number; open?: number } | null>(null);
  const [detail, setDetail] = useState<CaseRow | null>(null);
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [guide, setGuide] = useState(false);
  const [tab, setTab] = useState<"cases" | "report" | "officers">("officers");
  const [note, setNote] = useState("");
  const [actionBody, setActionBody] = useState("");
  const [closeReason, setCloseReason] = useState("");
  const [officerForm, setOfficerForm] = useState(emptyOfficerForm);
  const [appointing, setAppointing] = useState(false);

  const canManage = Boolean(meta?.can_manage_cases);
  const officerTitleEn = scope === "admin" ? "Madrasti safeguarding lead" : "School designated safeguarding lead";
  const officerTitle =
    scope === "admin"
      ? tx("Madrasti safeguarding lead", "مسؤول حماية الطفل في مدرستي")
      : tx("School designated safeguarding lead", "مسؤول حماية الطفل المعيّن في المدرسة");
  const appointMeLabel = tx(`Appoint me as ${officerTitleEn}`, `عيّنني ${officerTitle}`);

  const load = async () => {
    const q = new URLSearchParams();
    if (filter) q.set("status", filter);
    if (severity) q.set("severity", severity);
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding?${q}`, { headers: headers() });
    if (res.status === 403) {
      setRows([]);
      return;
    }
    if (!res.ok) throw new Error(`${tx("Load failed", "فشل التحميل")} (${res.status})`);
    setRows((await res.json()) as CaseRow[]);
  };

  const loadMeta = async () => {
    const [m, s, o] = await Promise.all([
      fetch(`${API_BASE}/modules/ops/safeguarding/meta`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/safeguarding/stats`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/safeguarding/officers`, { headers: headers() }),
    ]);
    if (m.ok) {
      const next = (await m.json()) as Meta;
      setMeta(next);
      if (next.can_manage_cases) setTab((t) => (t === "officers" && !rows.length ? "cases" : t));
    }
    if (s.ok) setStats((await s.json()) as { total?: number; open?: number });
    if (o.ok) setOfficers((await o.json()) as Officer[]);
  };

  useEffect(() => {
    void (async () => {
      try {
        const me = await apiMe();
        if (me) {
          setOfficerForm((f) => ({
            ...f,
            full_name: f.full_name || me.full_name || "",
            email: f.email || me.email || "",
            position: f.position || officerTitleEn,
          }));
        }
      } catch {
        /* ignore */
      }
    })();
  }, [officerTitleEn]);

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
    void loadMeta().catch(() => undefined);
  }, [filter, severity]);

  const openCase = async (id: number) => {
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${id}`, { headers: headers() });
    if (!res.ok) throw new Error((await res.json()).detail || tx("Cannot open case", "تعذّر فتح الحالة"));
    setDetail((await res.json()) as CaseRow);
    setTab("cases");
  };

  const patch = async (id: number, body: Record<string, unknown>) => {
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error((await res.json()).detail || tx("Update failed", "فشل التحديث"));
    toast.success(tx("Updated", "تم التحديث"));
    await load();
    await openCase(id);
  };

  const addNote = async () => {
    if (!detail || !note.trim()) return;
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${detail.id}/notes`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ body: note.trim() }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || tx("Note failed", "فشل حفظ الملاحظة"));
    setNote("");
    toast.success(tx("Note saved on the case", "حُفظت الملاحظة على الحالة"));
    await openCase(detail.id);
  };

  const addAction = async () => {
    if (!detail || !actionBody.trim()) return;
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${detail.id}/actions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ action_type: "update", body: actionBody.trim() }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || tx("Action failed", "فشل تسجيل الإجراء"));
    setActionBody("");
    toast.success(tx("Action recorded", "سُجّل الإجراء"));
    await openCase(detail.id);
  };

  const escalate = async () => {
    if (!detail) return;
    const reason = window.prompt(tx("Reason for escalating to Madrasti?", "سبب التصعيد إلى مدرستي؟"));
    if (!reason?.trim()) return;
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${detail.id}/escalate`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ reason }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || tx("Escalate failed", "فشل التصعيد"));
    toast.success(tx("Escalated", "تم التصعيد"));
    await load();
    await openCase(detail.id);
  };

  const saveOfficer = async (payload: typeof officerForm) => {
    if (!payload.full_name.trim() || !payload.email.trim()) throw new Error(tx("Name and email are required", "الاسم والبريد الإلكتروني مطلوبان"));
    if (!payload.confirmed) throw new Error(tx("Confirm safeguarding responsibilities first", "أكّد مسؤوليات حماية الطفل أولاً"));
    const res = await fetch(
      `${API_BASE}/modules/ops/safeguarding/officers?scope=${scope === "admin" ? "platform" : "school"}`,
      {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(payload),
      },
    );
    if (!res.ok) throw new Error((await res.json()).detail || tx("Could not save officer", "تعذّر حفظ المسؤول"));
    toast.success(tx("You can now open safeguarding cases", "يمكنك الآن فتح حالات حماية الطفل"));
    await loadMeta();
    await load();
    setTab("cases");
  };

  const appointMe = async () => {
    setAppointing(true);
    try {
      const me = await apiMe();
      if (!me) throw new Error(tx("Sign in again", "سجّل الدخول مرة أخرى"));
      await saveOfficer({
        role: "dsl",
        full_name: me.full_name || officerForm.full_name,
        position: officerTitleEn,
        email: me.email,
        phone: officerForm.phone,
        confirmed: true,
        link_current_user: true,
      });
    } finally {
      setAppointing(false);
    }
  };

  const lockedPanel = (
    <div className="space-y-4 rounded-2xl border bg-card p-5">
      <h2 className="text-lg font-semibold">{tx("Open the case desk", "افتح مكتب الحالات")}</h2>
      <p className="text-sm text-muted-foreground">
        {scope === "admin"
          ? tx(
              "This page is the Madrasti safeguarding desk. Ordinary platform admin logins cannot read case files until you appoint yourself (or another person) as the Madrasti safeguarding lead. That is intentional — it keeps children’s records off general admin accounts.",
              "هذه الصفحة هي مكتب حماية الطفل في مدرستي. لا يمكن لحسابات مشرفي المنصة العادية قراءة ملفات الحالات حتى تعيّن نفسك (أو شخصاً آخر) مسؤولاً لحماية الطفل في مدرستي. هذا مقصود — لإبقاء سجلات الأطفال بعيداً عن حسابات الإدارة العامة.",
            )
          : tx(
              "School administrators appoint a designated safeguarding lead. Case files then open for that linked login, not for every staff member.",
              "يعيّن مديرو المدرسة مسؤولاً لحماية الطفل. تُفتح ملفات الحالات لذلك الحساب المرتبط، وليس لكل موظف.",
            )}
      </p>
      <Button disabled={appointing} onClick={() => void appointMe().catch((e) => toast.error(String(e)))}>
        {appointing ? tx("Appointing…", "جارٍ التعيين…") : appointMeLabel}
      </Button>
      <p className="text-xs text-muted-foreground">{tx("Or fill the Officers tab if the lead is someone else.", "أو املأ تبويب المسؤولين إذا كان المسؤول شخصاً آخر.")}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{scope === "admin" ? tx("Madrasti safeguarding desk", "مكتب حماية الطفل في مدرستي") : tx("School safeguarding desk", "مكتب حماية الطفل في المدرسة")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {canManage
              ? tx("Open a case to read the report, add notes, record actions, assign an officer, or close it.", "افتح حالة لقراءة البلاغ وإضافة ملاحظات وتسجيل إجراءات وتعيين مسؤول أو إغلاقها.")
              : tx("Appoint a safeguarding lead with a linked login to read and work cases.", "عيّن مسؤولاً لحماية الطفل بحساب مرتبط لقراءة الحالات والعمل عليها.")}
          </p>
          {stats && canManage ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {tx(`${stats.open ?? 0} open · ${stats.total ?? 0} total`, `${stats.open ?? 0} مفتوحة · ${stats.total ?? 0} الإجمالي`)}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuide(true)} />
          <Button variant={tab === "cases" ? "default" : "outline"} onClick={() => setTab("cases")}>
            {tx("Cases", "الحالات")}
          </Button>
          <Button variant={tab === "report" ? "default" : "outline"} onClick={() => setTab("report")}>
            {tx("Report", "بلاغ")}
          </Button>
          <Button variant={tab === "officers" ? "default" : "outline"} onClick={() => setTab("officers")}>
            {tx("Officers", "المسؤولون")}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void load().catch((e) => toast.error(String(e)));
              void loadMeta();
            }}
          >
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
        </div>
      </div>

      {meta && meta.school_safeguarding_ready === false && scope === "school" ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {tx("Appoint a Designated Safeguarding Lead and confirm their details. Reporting stays available.", "عيّن مسؤولاً لحماية الطفل وأكّد بياناته. يبقى الإبلاغ متاحاً.")}
        </div>
      ) : null}

      {tab === "report" ? <ReportSafetyConcern /> : null}

      {tab === "officers" ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {scope === "admin"
              ? tx(
                  "Appoint the Madrasti safeguarding lead (and optional deputy). Use “Appoint me” if you will work the cases yourself.",
                  "عيّن مسؤول حماية الطفل في مدرستي (ونائباً اختيارياً). استخدم «عيّنني» إذا كنت ستعمل على الحالات بنفسك.",
                )
              : tx(
                  "Appoint the school designated safeguarding lead. Case files stay with those linked accounts.",
                  "عيّن مسؤول حماية الطفل المعيّن في المدرسة. تبقى ملفات الحالات مع تلك الحسابات المرتبطة.",
                )}
          </p>
          <Button variant="secondary" disabled={appointing} onClick={() => void appointMe().catch((e) => toast.error(String(e)))}>
            {appointing ? tx("Appointing…", "جارٍ التعيين…") : appointMeLabel}
          </Button>
          <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-2">
            <select className="rounded-md border px-3 py-2 text-sm" value={officerForm.role} onChange={(e) => setOfficerForm({ ...officerForm, role: e.target.value })}>
              <option value="dsl">{tx("Designated Safeguarding Lead", "مسؤول حماية الطفل المعيّن")}</option>
              <option value="deputy">{tx("Deputy", "نائب")}</option>
            </select>
            <input className="rounded-md border px-3 py-2 text-sm" placeholder={tx("Full name", "الاسم الكامل")} value={officerForm.full_name} onChange={(e) => setOfficerForm({ ...officerForm, full_name: e.target.value })} />
            <input className="rounded-md border px-3 py-2 text-sm" placeholder={tx("Position", "المنصب")} value={officerForm.position} onChange={(e) => setOfficerForm({ ...officerForm, position: e.target.value })} />
            <input className="rounded-md border px-3 py-2 text-sm" placeholder={tx("Email (same as their Madrasti login)", "البريد الإلكتروني (نفس حساب مدرستي)")} value={officerForm.email} onChange={(e) => setOfficerForm({ ...officerForm, email: e.target.value })} />
            <input className="rounded-md border px-3 py-2 text-sm" placeholder={tx("Telephone", "الهاتف")} value={officerForm.phone} onChange={(e) => setOfficerForm({ ...officerForm, phone: e.target.value })} />
            <label className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
              {tx("Confirm safeguarding responsibilities", "أكّد مسؤوليات حماية الطفل")}
              <Switch checked={officerForm.confirmed} onCheckedChange={(v) => setOfficerForm({ ...officerForm, confirmed: v })} />
            </label>
            <label className="flex items-center justify-between rounded-md border px-3 py-2 text-sm md:col-span-2">
              {tx("Link my signed-in account so I can open cases", "اربط حسابي المسجّل حتى أتمكن من فتح الحالات")}
              <Switch checked={officerForm.link_current_user} onCheckedChange={(v) => setOfficerForm({ ...officerForm, link_current_user: v })} />
            </label>
            <Button className="md:col-span-2" onClick={() => void saveOfficer(officerForm).catch((e) => toast.error(String(e)))}>
              {tx("Save officer", "حفظ المسؤول")}
            </Button>
          </div>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-start">{tx("Role", "الدور")}</th>
                  <th className="px-3 py-2 text-start">{tx("Name", "الاسم")}</th>
                  <th className="px-3 py-2 text-start">{tx("Email", "البريد الإلكتروني")}</th>
                  <th className="px-3 py-2 text-start">{tx("Login linked", "الحساب مرتبط")}</th>
                </tr>
              </thead>
              <tbody>
                {officers.map((o) => (
                  <tr key={o.id} className="border-b last:border-0">
                    <td className="px-3 py-2">{officerRoleLabel(o.role)}</td>
                    <td className="px-3 py-2">{o.full_name}</td>
                    <td className="px-3 py-2">{o.email}</td>
                    <td className="px-3 py-2">{o.user_id && o.confirmed && o.is_active ? tx("Yes — can open cases", "نعم — يمكنه فتح الحالات") : tx("No — cannot open cases yet", "لا — لا يمكنه فتح الحالات بعد")}</td>
                  </tr>
                ))}
                {!officers.length ? (
                  <tr>
                    <td className="px-3 py-6 text-center text-muted-foreground" colSpan={4}>
                      {tx("No officers appointed yet.", "لم يُعيَّن مسؤولون بعد.")}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === "cases" ? (
        !canManage ? (
          lockedPanel
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <select className="rounded-md border px-3 py-2 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">{tx("All statuses", "كل الحالات")}</option>
                {CASE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {caseStatusLabel(s)}
                  </option>
                ))}
              </select>
              <select className="rounded-md border px-3 py-2 text-sm" value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="">{tx("All severity", "كل درجات الخطورة")}</option>
                {CASE_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {severityLabel(s)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="overflow-x-auto rounded-2xl border bg-card">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">{tx("Ref", "المرجع")}</th>
                      {scope === "admin" && <th className="px-3 py-2">{tx("School", "المدرسة")}</th>}
                      <th className="px-3 py-2">{tx("Category", "الفئة")}</th>
                      <th className="px-3 py-2">{tx("Severity", "الخطورة")}</th>
                      <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr
                        key={r.id}
                        className={`cursor-pointer border-b last:border-0 hover:bg-muted/40 ${detail?.id === r.id ? "bg-muted/50" : ""}`}
                        onClick={() => void openCase(r.id).catch((e) => toast.error(String(e)))}
                      >
                        <td className="px-3 py-2 font-medium">{r.ref_code}</td>
                        {scope === "admin" && <td className="px-3 py-2">{r.school_name || tx("Platform", "المنصة")}</td>}
                        <td className="px-3 py-2">{r.category_label || r.category}</td>
                        <td className="px-3 py-2">{severityLabel(r.severity)}</td>
                        <td className="px-3 py-2">{caseStatusLabel(r.status)}</td>
                      </tr>
                    ))}
                    {!rows.length ? (
                      <tr>
                        <td className="px-3 py-8 text-center text-muted-foreground" colSpan={scope === "admin" ? 5 : 4}>
                          {tx("No cases in this view yet. New reports appear here after they are routed to Madrasti or escalated by a school.", "لا توجد حالات في هذا العرض بعد. تظهر البلاغات الجديدة هنا بعد توجيهها إلى مدرستي أو تصعيدها من مدرسة.")}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                {!detail ? (
                  <p className="text-sm text-muted-foreground">{tx("Select a case on the left to read it and record your response.", "اختر حالة من القائمة لقراءتها وتسجيل ردك.")}</p>
                ) : (
                  <div className="space-y-3 text-sm">
                    <div className="font-mono text-xs">{detail.ref_code}</div>
                    <div className="text-lg font-semibold">{detail.student_name || detail.reported_by || tx("Case", "حالة")}</div>
                    <p className="whitespace-pre-wrap">{detail.summary}</p>
                    <p className="text-muted-foreground">
                      {detail.category_label} · {severityLabel(detail.severity)} · {caseStatusLabel(detail.status)}
                      {detail.reported_by ? ` · ${tx("reported by", "أبلغ عنها")} ${detail.reported_by}` : ""}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {["Under Review", "Action Required", "Monitoring"].map((s) => (
                        <Button key={s} size="sm" variant="outline" onClick={() => void patch(detail.id, { status: s }).catch((e) => toast.error(String(e)))}>
                          {caseStatusLabel(s)}
                        </Button>
                      ))}
                      {officers.some((o) => o.user_id) ? (
                        <select
                          className="rounded-md border px-3 py-1 text-sm"
                          value={detail.assigned_officer_user_id || ""}
                          onChange={(e) =>
                            void patch(detail.id, {
                              assigned_officer_user_id: e.target.value ? Number(e.target.value) : null,
                            }).catch((err) => toast.error(String(err)))
                          }
                        >
                          <option value="">{tx("Assign officer", "تعيين مسؤول")}</option>
                          {officers
                            .filter((o) => o.user_id && o.is_active)
                            .map((o) => (
                              <option key={o.id} value={o.user_id!}>
                                {o.full_name} ({officerRoleLabel(o.role)})
                              </option>
                            ))}
                        </select>
                      ) : null}
                      {scope === "school" ? (
                        <Button size="sm" variant="outline" onClick={() => void escalate().catch((e) => toast.error(String(e)))}>
                          {tx("Escalate to Madrasti", "التصعيد إلى مدرستي")}
                        </Button>
                      ) : null}
                    </div>
                    <textarea className="min-h-[80px] w-full rounded-md border px-3 py-2" placeholder={tx("Confidential note (internal — not sent to the reporter)", "ملاحظة سرية (داخلية — لا تُرسل إلى المبلّغ)")} value={note} onChange={(e) => setNote(e.target.value)} />
                    <Button size="sm" onClick={() => void addNote().catch((e) => toast.error(String(e)))}>
                      <Plus className="h-4 w-4" /> {tx("Save note", "حفظ الملاحظة")}
                    </Button>
                    <textarea className="min-h-[80px] w-full rounded-md border px-3 py-2" placeholder={tx("Record the action you took (contact, follow-up, decision)", "سجّل الإجراء الذي اتخذته (تواصل، متابعة، قرار)")} value={actionBody} onChange={(e) => setActionBody(e.target.value)} />
                    <Button size="sm" variant="outline" onClick={() => void addAction().catch((e) => toast.error(String(e)))}>
                      {tx("Record action", "تسجيل الإجراء")}
                    </Button>
                    <input className="w-full rounded-md border px-3 py-2" placeholder={tx("External referral (authority / date)", "إحالة خارجية (الجهة / التاريخ)")} value={detail.external_referral || ""} onChange={(e) => setDetail({ ...detail, external_referral: e.target.value })} />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void patch(detail.id, { external_referral: detail.external_referral }).catch((e) => toast.error(String(e)))}
                    >
                      {tx("Save referral", "حفظ الإحالة")}
                    </Button>
                    <input className="w-full rounded-md border px-3 py-2" placeholder={tx("Closure or reopen reason (required)", "سبب الإغلاق أو إعادة الفتح (مطلوب)")} value={closeReason} onChange={(e) => setCloseReason(e.target.value)} />
                    {detail.status !== "Closed" ? (
                      <Button size="sm" variant="ghost" onClick={() => void patch(detail.id, { status: "Closed", closure_reason: closeReason }).catch((e) => toast.error(String(e)))}>
                        {tx("Close case", "إغلاق الحالة")}
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => void patch(detail.id, { status: "Under Review", reopen_reason: closeReason }).catch((e) => toast.error(String(e)))}>
                        {tx("Reopen", "إعادة الفتح")}
                      </Button>
                    )}
                    <div>
                      <div className="text-xs font-semibold uppercase text-muted-foreground">{tx("History", "السجل")}</div>
                      <ul className="mt-1 space-y-1">
                        {(detail.notes || []).map((n) => (
                          <li key={`n${n.id}`}>
                            {tx("Note", "ملاحظة")} · {n.body}
                          </li>
                        ))}
                        {(detail.actions || []).map((a) => (
                          <li key={`a${a.id}`}>
                            {a.action_type === "update" ? tx("update", "تحديث") : a.action_type} · {a.body}
                          </li>
                        ))}
                        {(detail.history || []).map((h) => (
                          <li key={`h${h.id}`} className="text-muted-foreground">
                            {h.action} {h.detail ? `· ${h.detail}` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )
      ) : null}

      <GuideDrawer open={guide} onOpenChange={setGuide} title={tx("Safeguarding", "حماية الطفل")}>
        <p>{tx("Click Appoint me as Madrasti safeguarding lead (admin) or school designated safeguarding lead (school), then open Cases. Click a row to read the report. Use notes and Record action for your response. Notes are internal and are not emailed to the reporter.", "انقر «عيّنني مسؤولاً لحماية الطفل في مدرستي» (المشرف) أو «مسؤول حماية الطفل المعيّن في المدرسة» (المدرسة)، ثم افتح الحالات. انقر صفاً لقراءة البلاغ. استخدم الملاحظات وتسجيل الإجراء لردك. الملاحظات داخلية ولا تُرسل بالبريد إلى المبلّغ.")}</p>
        <p>{tx("School DSLs handle their students and staff. Madrasti handles independent tutors, self-study, escalations, and reports about school officers or management.", "يتولى مسؤولو حماية الطفل في المدرسة طلابها وموظفيها. تتولى مدرستي المعلمين المستقلين والتعلم الذاتي والتصعيدات والبلاغات عن مسؤولي المدرسة أو إدارتها.")}</p>
        <p>{tx("If a child is in immediate danger, call emergency services. Madrasti is not an emergency service.", "إذا كان الطفل في خطر فوري فاتصل بخدمات الطوارئ. مدرستي ليست خدمة طوارئ.")}</p>
      </GuideDrawer>
    </div>
  );
}
