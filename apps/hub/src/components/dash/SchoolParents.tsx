import { useEffect, useState } from "react";
import { Ban, Eye, Link2, MailPlus, RefreshCw, Save, Send, Snowflake, Sun, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type ParentRow = {
  user_id?: number | null;
  membership_id?: number | null;
  full_name: string;
  email: string;
  phone?: string | null;
  is_active?: boolean;
  frozen?: boolean;
  children_count: number;
  children?: { id: number; full_name: string; year_label?: string | null; status?: string }[];
  via?: string;
};

type ParentDetail = {
  user_id?: number | null;
  full_name: string;
  email: string;
  phone?: string | null;
  is_active: boolean;
  frozen: boolean;
  has_account: boolean;
  can_edit?: boolean;
  login_locked?: boolean;
  year: number;
  children: { id: number; full_name: string; year_label?: string | null; status?: string }[];
  school_students?: { id: number; full_name: string; year_label?: string | null; guardian_email?: string | null; linked?: boolean }[];
  invoices: {
    id: number;
    invoice_no: string;
    description: string;
    student_name?: string | null;
    amount: number;
    currency: string;
    status: string;
    due_on?: string | null;
    paid_at?: string | null;
  }[];
  invoices_to_pay: {
    id: number;
    invoice_no: string;
    description: string;
    student_name?: string | null;
    amount: number;
    currency: string;
    status: string;
    due_on?: string | null;
  }[];
  invoices_to_pay_total: number;
};

type Invite = {
  id: number;
  email: string;
  parent_name?: string | null;
  short_code?: string | null;
  status: string;
  invite_url: string;
};

export function SchoolParents() {
  useLang();
  const [rows, setRows] = useState<ParentRow[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [detail, setDetail] = useState<ParentDetail | null>(null);
  const [msgOpen, setMsgOpen] = useState(false);
  const [msg, setMsg] = useState({ subject: "", body: "", send_email: true, send_push: true });
  const [inviteForm, setInviteForm] = useState({ email: "", parent_name: "", message: "" });
  const [edit, setEdit] = useState({ full_name: "", email: "", phone: "" });
  const [childNames, setChildNames] = useState<Record<number, string>>({});
  const [linkedIds, setLinkedIds] = useState<number[]>([]);
  const [linkStudentId, setLinkStudentId] = useState("");

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const [pRes, iRes] = await Promise.all([
      fetch(`${API_BASE}/modules/ops/school/parents`, { headers: headers() }),
      fetch(`${API_BASE}/modules/academic/parent-invites`, { headers: headers() }),
    ]);
    if (!pRes.ok) throw new Error(`${tx("Parents failed", "فشل تحميل أولياء الأمور")} (${pRes.status})`);
    setRows((await pRes.json()) as ParentRow[]);
    if (iRes.ok) setInvites((await iRes.json()) as Invite[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, []);

  const openParent = async (email: string) => {
    try {
      const res = await fetch(
        `${API_BASE}/modules/ops/school/parents/detail?email=${encodeURIComponent(email)}`,
        { headers: headers() },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `${tx("Failed", "فشل")} (${res.status})`);
      const next = data as ParentDetail;
      setDetail(next);
      setEdit({ full_name: next.full_name || "", email: next.email || "", phone: next.phone || "" });
      setChildNames(Object.fromEntries(next.children.map((c) => [c.id, c.full_name])));
      setLinkedIds(next.children.map((c) => c.id));
      setLinkStudentId("");
      setMsg({ subject: "", body: "", send_email: true, send_push: true });
      setMsgOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل"));
    }
  };

  const saveParent = async () => {
    if (!detail) return;
    if (!detail.login_locked && !edit.full_name.trim()) {
      toast.error(tx("Parent name is required", "اسم ولي الأمر مطلوب"));
      return;
    }
    if (!detail.login_locked && !edit.email.trim()) {
      toast.error(tx("Parent email is required", "بريد ولي الأمر مطلوب"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/parents`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({
          email: detail.email,
          ...(detail.login_locked
            ? {}
            : {
                full_name: edit.full_name.trim(),
                new_email: edit.email.trim(),
                phone: edit.phone.trim(),
              }),
          student_ids: linkedIds,
          students: linkedIds.map((id) => ({ id, full_name: (childNames[id] || "").trim() })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const detailMsg = typeof data.detail === "string"
          ? data.detail
          : Array.isArray(data.detail) && typeof data.detail[0]?.msg === "string"
            ? data.detail[0].msg
            : tx("Save failed", "فشل الحفظ");
        throw new Error(detailMsg);
      }
      toast.success(tx("Parent saved", "تم حفظ ولي الأمر"));
      await load();
      await openParent(String(data.email || edit.email || detail.email));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const freezeParent = async (freeze: boolean) => {
    if (!detail?.user_id && !detail?.email) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/parents/freeze`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          freeze,
          user_id: detail.user_id || undefined,
          email: detail.email,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Failed", "فشل"));
      toast.success(freeze ? tx("Parent frozen", "جُمّد ولي الأمر") : tx("Parent unfrozen", "أُلغي تجميد ولي الأمر"));
      await openParent(detail.email);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Failed", "فشل"));
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async () => {
    if (!detail) return;
    if (!msg.subject.trim() || !msg.body.trim()) {
      toast.error(tx("Subject and message required", "الموضوع والرسالة مطلوبان"));
      return;
    }
    if (!msg.send_email && !msg.send_push) {
      toast.error(tx("Choose email and/or push", "اختر البريد و/أو الإشعار"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/messages`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          recipient_email: detail.email,
          subject: msg.subject.trim(),
          body: msg.body.trim(),
          send_email: msg.send_email,
          send_push: msg.send_push,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `${tx("Send failed", "فشل الإرسال")} (${res.status})`);
      toast.success(data.message || tx("Message sent", "أُرسلت الرسالة"));
      setMsgOpen(false);
      setMsg({ subject: "", body: "", send_email: true, send_push: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Send failed", "فشل الإرسال"));
    } finally {
      setBusy(false);
    }
  };

  const createInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/parent-invites`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          email: inviteForm.email.trim(),
          parent_name: inviteForm.parent_name.trim() || undefined,
          message: inviteForm.message.trim() || undefined,
          send_email: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `${tx("Failed", "فشل")} (${res.status})`);
      toast.success(`${tx("Invite", "دعوة")} ${data.short_code}`);
      setInviteForm({ email: "", parent_name: "", message: "" });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tx("Create failed", "فشل الإنشاء"));
    } finally {
      setBusy(false);
    }
  };

  const resendInvite = async (id: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/parent-invites/${id}/resend`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `${tx("Resend failed", "فشل إعادة الإرسال")} (${res.status})`);
      toast.success(`${tx("Resent", "أُعيد الإرسال")} ${data.short_code || tx("invite", "الدعوة")}`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tx("Resend failed", "فشل إعادة الإرسال"));
    } finally {
      setBusy(false);
    }
  };

  const revokeInvite = async (id: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/parent-invites/${id}/revoke`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `${tx("Revoke failed", "فشل الإلغاء")} (${res.status})`);
      toast.success(tx("Invite revoked", "أُلغيت الدعوة"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tx("Revoke failed", "فشل الإلغاء"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Parents", "أولياء الأمور")}</h1>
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
        title={tx("Parents guide", "دليل أولياء الأمور")}
        description={tx("View and edit parents, freeze accounts, check invoices, and message families.", "اعرض أولياء الأمور وعدّل بياناتهم، جمّد الحسابات، راجع الفواتير، وراسل العائلات.")}
      >
        <ol className="list-decimal space-y-2 ps-4 text-sm text-muted-foreground">
          <li>{tx("Open a parent to edit the name, email, phone, and linked students.", "افتح ولي أمر لتعديل الاسم والبريد والهاتف والطلاب المرتبطين.")}</li>
          <li>{tx("The parent email is the sign-in and the link to each child.", "بريد ولي الأمر هو تسجيل الدخول ورابط كل طفل.")}</li>
          <li>{tx("Freeze blocks login. Unfreeze restores access.", "التجميد يمنع تسجيل الدخول. إلغاء التجميد يعيد الوصول.")}</li>
          <li>{tx("Send a message with email and/or push notification.", "أرسل رسالة بالبريد و/أو إشعار فوري.")}</li>
          <li>{tx("Use Invite for parents who are not on Madrasti yet.", "استخدم الدعوة لأولياء الأمور غير المسجّلين بعد في مدرستي.")}</li>
        </ol>
      </GuideDrawer>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">{tx("Parent", "ولي الأمر")}</th>
              <th className="px-3 py-2">{tx("Email", "البريد")}</th>
              <th className="px-3 py-2">{tx("Phone", "الهاتف")}</th>
              <th className="px-3 py-2">{tx("Children", "الأبناء")}</th>
              <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.email} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{r.full_name}</td>
                <td className="px-3 py-2">{r.email}</td>
                <td className="px-3 py-2">{r.phone || "—"}</td>
                <td className="px-3 py-2">{r.children_count}</td>
                <td className="px-3 py-2">
                  {r.frozen ? tx("Frozen", "مجمّد") : r.user_id ? tx("Active", "نشط") : tx("No account", "بدون حساب")}
                </td>
                <td className="px-3 py-2 text-end">
                  <Button size="sm" variant="outline" onClick={() => void openParent(r.email)}>
                    <Eye className="h-3.5 w-3.5" /> {tx("Open", "فتح")}
                  </Button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  {tx("No parents yet", "لا يوجد أولياء أمور بعد")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <form onSubmit={createInvite} className="grid gap-3 rounded-2xl border bg-card p-5 md:grid-cols-2">
        <h2 className="md:col-span-2 flex items-center gap-2 font-semibold">
          <MailPlus className="h-4 w-4 text-primary" /> {tx("Invite parent", "دعوة ولي أمر")}
        </h2>
        <input
          className="rounded-md border bg-background px-3 py-2"
          type="email"
          required
          placeholder={tx("Parent email *", "بريد ولي الأمر *")}
          value={inviteForm.email}
          onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))}
        />
        <input
          className="rounded-md border bg-background px-3 py-2"
          placeholder={tx("Parent name", "اسم ولي الأمر")}
          value={inviteForm.parent_name}
          onChange={(e) => setInviteForm((f) => ({ ...f, parent_name: e.target.value }))}
        />
        <textarea
          className="md:col-span-2 min-h-20 rounded-md border bg-background px-3 py-2"
          placeholder={tx("Optional message", "رسالة اختيارية")}
          value={inviteForm.message}
          onChange={(e) => setInviteForm((f) => ({ ...f, message: e.target.value }))}
        />
        <Button type="submit" disabled={busy} className="md:col-span-2">
          {tx("Send invite", "إرسال الدعوة")}
        </Button>
      </form>

      {invites.filter((i) => i.status === "pending").length ? (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">{tx("Pending invite", "دعوة معلّقة")}</th>
                <th className="px-3 py-2">{tx("Code", "الرمز")}</th>
                <th className="px-3 py-2">{tx("Actions", "الإجراءات")}</th>
              </tr>
            </thead>
            <tbody>
              {invites
                .filter((i) => i.status === "pending")
                .map((i) => (
                  <tr key={i.id} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <div className="font-medium">{i.parent_name || "—"}</div>
                      <div className="text-xs text-muted-foreground">{i.email}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{i.short_code || "—"}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void resendInvite(i.id)}>
                          <MailPlus className="h-3.5 w-3.5" /> {tx("Resend", "إعادة الإرسال")}
                        </Button>
                        <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => void revokeInvite(i.id)}>
                          <Ban className="h-3.5 w-3.5" /> {tx("Revoke", "إلغاء")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Sheet open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-xl">
          {detail ? (
            <>
              <SheetHeader className="text-start">
                <SheetTitle>{detail.full_name}</SheetTitle>
              </SheetHeader>
              {detail.can_edit ? (
                <div className="space-y-3 rounded-2xl border bg-card p-3">
                  <label className="block text-sm">
                    {tx("Parent name", "اسم ولي الأمر")}
                    <input
                      className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                      value={edit.full_name}
                      disabled={detail.login_locked}
                      onChange={(e) => setEdit((f) => ({ ...f, full_name: e.target.value }))}
                    />
                  </label>
                  <label className="block text-sm">
                    {tx("Email", "البريد")}
                    <input
                      type="email"
                      className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                      value={edit.email}
                      disabled={detail.login_locked}
                      onChange={(e) => setEdit((f) => ({ ...f, email: e.target.value }))}
                    />
                  </label>
                  <label className="block text-sm">
                    {tx("Phone", "الهاتف")}
                    <input
                      className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                      value={edit.phone}
                      disabled={detail.login_locked}
                      onChange={(e) => setEdit((f) => ({ ...f, phone: e.target.value }))}
                    />
                  </label>
                  {detail.login_locked ? (
                    <p className="text-xs text-muted-foreground">
                      {tx("This login is also a school, tutor, or admin account, so the name, email, and phone stay as they are. You can still change the linked students.", "هذا الدخول يخص أيضاً حساب مدرسة أو معلّم أو مشرف، لذلك يبقى الاسم والبريد والهاتف كما هي. يمكنك تعديل الطلاب المرتبطين.")}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {tx("Changing the email also changes the parent sign-in and moves the linked children to the new email.", "تغيير البريد يغيّر أيضاً تسجيل دخول ولي الأمر وينقل الأبناء المرتبطين إلى البريد الجديد.")}
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1 text-sm text-muted-foreground">
                  <div>{detail.email}</div>
                  <div>{detail.phone || tx("No phone", "لا يوجد هاتف")}</div>
                </div>
              )}
              <div className="text-sm text-muted-foreground">
                {detail.has_account
                  ? detail.frozen
                    ? tx("Account frozen", "الحساب مجمّد")
                    : tx("Account active", "الحساب نشط")
                  : tx("No Madrasti account yet", "لا يوجد حساب مدرستي بعد")}
              </div>

              <div className="flex flex-wrap gap-2">
                {detail.has_account ? (
                  detail.frozen ? (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void freezeParent(false)}>
                      <Sun className="h-3.5 w-3.5" /> {tx("Unfreeze", "إلغاء التجميد")}
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void freezeParent(true)}>
                      <Snowflake className="h-3.5 w-3.5" /> {tx("Freeze", "تجميد")}
                    </Button>
                  )
                ) : null}
                <Button size="sm" onClick={() => setMsgOpen((v) => !v)}>
                  <Send className="h-3.5 w-3.5" /> {tx("Message", "رسالة")}
                </Button>
              </div>

              {msgOpen ? (
                <div className="space-y-3 rounded-2xl border bg-card p-3">
                  <div className="text-sm font-semibold">{tx("Send a message", "إرسال رسالة")}</div>
                  <input
                    className="w-full rounded-md border px-3 py-2 text-sm"
                    placeholder={tx("Subject", "الموضوع")}
                    value={msg.subject}
                    onChange={(e) => setMsg((m) => ({ ...m, subject: e.target.value }))}
                  />
                  <textarea
                    className="min-h-24 w-full rounded-md border px-3 py-2 text-sm"
                    placeholder={tx("Write your message…", "اكتب رسالتك…")}
                    value={msg.body}
                    onChange={(e) => setMsg((m) => ({ ...m, body: e.target.value }))}
                  />
                  <div className="flex flex-wrap gap-4 text-sm">
                    <label className="flex items-center gap-2">
                      <Switch checked={msg.send_email} onCheckedChange={(v) => setMsg((m) => ({ ...m, send_email: v }))} />
                      {tx("Email", "البريد")}
                    </label>
                    <label className="flex items-center gap-2">
                      <Switch checked={msg.send_push} onCheckedChange={(v) => setMsg((m) => ({ ...m, send_push: v }))} />
                      {tx("Push", "إشعار")}
                    </label>
                  </div>
                  <Button disabled={busy} onClick={() => void sendMessage()}>
                    <Send className="h-4 w-4" /> {tx("Send", "إرسال")}
                  </Button>
                </div>
              ) : null}

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">{tx("Children", "الأبناء")}</h3>
                {linkedIds.length ? (
                  linkedIds.map((id) => {
                    const child = detail.children.find((c) => c.id === id) || detail.school_students?.find((s) => s.id === id);
                    return (
                      <div key={id} className="space-y-2 rounded-xl border px-3 py-2 text-sm">
                        {detail.can_edit ? (
                          <input
                            className="w-full rounded-md border bg-background px-3 py-2"
                            value={childNames[id] || ""}
                            onChange={(e) => setChildNames((prev) => ({ ...prev, [id]: e.target.value }))}
                          />
                        ) : (
                          <div className="font-medium">{child?.full_name}</div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-muted-foreground">
                            {[child?.year_label, "status" in (child || {}) ? (child as { status?: string }).status : null].filter(Boolean).join(" · ") || "—"}
                          </div>
                          {detail.can_edit ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setLinkedIds((ids) => ids.filter((x) => x !== id))}
                            >
                              <Unlink className="h-3.5 w-3.5" /> {tx("Unlink", "إلغاء الربط")}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-sm text-muted-foreground">{tx("No linked children", "لا يوجد أبناء مرتبطون")}</p>
                )}
                {detail.can_edit ? (
                  <div className="flex flex-wrap gap-2">
                    <select
                      className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
                      value={linkStudentId}
                      onChange={(e) => setLinkStudentId(e.target.value)}
                    >
                      <option value="">{tx("Link a student", "ربط طالب")}</option>
                      {(detail.school_students || [])
                        .filter((s) => !linkedIds.includes(s.id))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.full_name}
                            {s.guardian_email ? ` · ${s.guardian_email}` : ""}
                          </option>
                        ))}
                    </select>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!linkStudentId}
                      onClick={() => {
                        const id = Number(linkStudentId);
                        const student = detail.school_students?.find((s) => s.id === id);
                        if (!student) return;
                        setLinkedIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
                        setChildNames((prev) => ({ ...prev, [id]: prev[id] || student.full_name }));
                        setLinkStudentId("");
                      }}
                    >
                      <Link2 className="h-3.5 w-3.5" /> {tx("Link", "ربط")}
                    </Button>
                  </div>
                ) : null}
                {detail.can_edit ? (
                  <Button disabled={busy} onClick={() => void saveParent()}>
                    <Save className="h-4 w-4" /> {busy ? tx("Saving…", "جارٍ الحفظ…") : tx("Save parent", "حفظ ولي الأمر")}
                  </Button>
                ) : null}
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">{tx("Invoices to pay", "فواتير مستحقة")} · {detail.year}</h3>
                <div className="rounded-xl bg-muted/40 px-3 py-2 text-sm">
                  {tx("Outstanding", "المتبقي")}: <b>{detail.invoices_to_pay_total.toFixed(2)}</b>
                </div>
                {detail.invoices_to_pay.length ? (
                  detail.invoices_to_pay.map((inv) => (
                    <div key={inv.id} className="rounded-xl border px-3 py-2 text-sm">
                      <div className="flex justify-between gap-2">
                        <b>{inv.invoice_no}</b>
                        <span>
                          {inv.currency} {inv.amount.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-muted-foreground">
                        {inv.description}
                        {inv.student_name ? ` · ${inv.student_name}` : ""} · {inv.status === "paid" ? tx("paid", "مدفوع") : inv.status === "due" ? tx("due", "مستحق") : inv.status === "overdue" ? tx("overdue", "متأخر") : inv.status}
                        {inv.due_on ? ` · ${tx("due", "الاستحقاق")} ${inv.due_on}` : ""}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">{tx("No unpaid invoices this year", "لا توجد فواتير غير مدفوعة هذا العام")}</p>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">{tx("All invoices", "كل الفواتير")} · {detail.year}</h3>
                {detail.invoices.length ? (
                  detail.invoices.map((inv) => (
                    <div key={inv.id} className="rounded-xl border px-3 py-2 text-sm">
                      <div className="flex justify-between gap-2">
                        <b>{inv.invoice_no}</b>
                        <span>
                          {inv.currency} {inv.amount.toFixed(2)} · {inv.status === "paid" ? tx("paid", "مدفوع") : inv.status === "due" ? tx("due", "مستحق") : inv.status === "overdue" ? tx("overdue", "متأخر") : inv.status}
                        </span>
                      </div>
                      <div className="text-muted-foreground">{inv.description}</div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">{tx("No invoices this year", "لا توجد فواتير هذا العام")}</p>
                )}
              </section>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
