import { useEffect, useState } from "react";
import { Pencil, Plus, RefreshCw, Save, Trash2, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  CATEGORIES,
  categoryLabel,
  statusLabel,
  statusTone,
  type Activity,
} from "@/components/dash/activity-shared";
import { TutorMessageButton } from "@/components/dash/TutorMessageButton";
import { tx, useLang } from "@/lib/i18n";
import { ft } from "@/lib/tutor-tools-api";

type Reg = {
  id: number;
  student_name: string;
  year_label?: string | null;
  guardian_name?: string | null;
  guardian_email?: string | null;
  guardian_phone?: string | null;
  status: string;
  note?: string | null;
  response_note?: string | null;
  created_at?: string | null;
};

const empty = {
  title: "",
  title_ar: "",
  category: "club",
  description: "",
  description_ar: "",
  schedule: "",
  location: "",
  starts_on: "",
  ends_on: "",
  deadline: "",
  price: "",
  capacity: "",
  min_age: "",
  max_age: "",
};

const inputCls = "mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm";

/** School staff: create clubs & activities, open/close registration and handle registrations. */
export function SchoolActivities() {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const [rows, setRows] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [regsFor, setRegsFor] = useState<Activity | null>(null);
  const [regs, setRegs] = useState<Reg[]>([]);
  const [regNotes, setRegNotes] = useState<Record<number, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      setRows(await ft<Activity[]>("/school/activities"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل"));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const openNew = () => {
    setEditing(null);
    setForm(empty);
    setFormOpen(true);
  };
  const openEdit = (a: Activity) => {
    setEditing(a);
    setForm({
      title: a.title || "",
      title_ar: a.title_ar || "",
      category: a.category || "club",
      description: a.description || "",
      description_ar: a.description_ar || "",
      schedule: a.schedule || "",
      location: a.location || "",
      starts_on: a.starts_on || "",
      ends_on: a.ends_on || "",
      deadline: a.deadline || "",
      price: a.price != null ? String(a.price) : "",
      capacity: a.capacity != null ? String(a.capacity) : "",
      min_age: a.min_age != null ? String(a.min_age) : "",
      max_age: a.max_age != null ? String(a.max_age) : "",
    });
    setFormOpen(true);
  };

  const payload = () => ({
    title: form.title.trim(),
    title_ar: form.title_ar.trim() || null,
    category: form.category,
    description: form.description.trim() || null,
    description_ar: form.description_ar.trim() || null,
    schedule: form.schedule.trim() || null,
    location: form.location.trim() || null,
    starts_on: form.starts_on || null,
    ends_on: form.ends_on || null,
    deadline: form.deadline || null,
    price: form.price.trim() === "" ? null : Number(form.price),
    capacity: form.capacity.trim() === "" ? null : Number(form.capacity),
    min_age: form.min_age.trim() === "" ? null : Number(form.min_age),
    max_age: form.max_age.trim() === "" ? null : Number(form.max_age),
  });

  const save = async () => {
    if (form.title.trim().length < 2) {
      toast.error(tx("Give the activity a title", "أعطِ النشاط عنوانًا"));
      return;
    }
    setBusy(true);
    try {
      if (editing) await ft(`/school/activities/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload()) });
      else await ft("/school/activities", { method: "POST", body: JSON.stringify(payload()) });
      toast.success(editing ? tx("Activity updated", "تم تحديث النشاط") : tx("Activity published — parents can now register", "تم نشر النشاط — يمكن لأولياء الأمور التسجيل الآن"));
      setFormOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "تعذّر الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (a: Activity) => {
    try {
      await ft(`/school/activities/${a.id}`, { method: "PATCH", body: JSON.stringify({ status: a.status === "open" ? "closed" : "open" }) });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const remove = async (a: Activity) => {
    if (!window.confirm(tx("Delete this activity? If it has registrations it will be closed instead.", "حذف هذا النشاط؟ إذا كانت عليه تسجيلات فسيُغلق بدلًا من حذفه."))) return;
    try {
      const out = await ft<{ deleted: boolean }>(`/school/activities/${a.id}`, { method: "DELETE" });
      toast.success(out.deleted ? tx("Activity deleted", "تم حذف النشاط") : tx("Activity closed (it has registrations)", "تم إغلاق النشاط (عليه تسجيلات)"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const openRegs = async (a: Activity) => {
    setRegsFor(a);
    setRegs([]);
    try {
      setRegs(await ft<Reg[]>(`/school/activities/${a.id}/registrations`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const setStatus = async (r: Reg, status: string) => {
    try {
      await ft(`/school/registrations/${r.id}`, { method: "PATCH", body: JSON.stringify({ status, note: regNotes[r.id] || null }) });
      toast.success(tx("Saved — the parent has been notified", "تم الحفظ — تم إخبار ولي الأمر"));
      if (regsFor) setRegs(await ft<Reg[]>(`/school/activities/${regsFor.id}/registrations`));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const title = (a: Activity) => (isAr && a.title_ar) || a.title;
  const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString(isAr ? "ar" : undefined) : "—");

  return (
    <div className="mx-auto max-w-6xl space-y-5" dir={isAr ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{tx("Clubs & activities", "الأندية والأنشطة")}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {tx(
              "Publish clubs, sports, trips and activities. Parents of your students see them under School → Activities and register their child; you confirm, put on a waiting list or decline, and the parent is told.",
              "انشر الأندية والرياضات والرحلات والأنشطة. يراها أولياء أمور طلابك ضمن «الأنشطة» ويسجلون أطفالهم؛ وأنت تؤكد أو تضع في قائمة الانتظار أو ترفض ويُخبَر ولي الأمر.",
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> {tx("New activity", "نشاط جديد")}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((a) => (
          <article key={a.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wide text-primary">{categoryLabel(a.category)}</div>
                <h3 className="text-lg font-bold leading-tight">{title(a)}</h3>
                <div className="text-xs text-muted-foreground">
                  {a.schedule || "—"} {a.price ? `· £${a.price}` : `· ${tx("Free", "مجاني")}`}
                </div>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${a.status === "open" ? "bg-emerald-100 text-emerald-900" : "bg-muted text-muted-foreground"}`}>
                {a.status === "open" ? tx("Open", "مفتوح") : tx("Closed", "مغلق")}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-amber-50 p-2">
                <div className="text-lg font-bold text-amber-900">{a.counts?.pending ?? 0}</div>
                {tx("To review", "للمراجعة")}
              </div>
              <div className="rounded-xl bg-emerald-50 p-2">
                <div className="text-lg font-bold text-emerald-900">
                  {a.counts?.confirmed ?? 0}
                  {a.capacity ? `/${a.capacity}` : ""}
                </div>
                {tx("Confirmed", "مؤكد")}
              </div>
              <div className="rounded-xl bg-sky-50 p-2">
                <div className="text-lg font-bold text-sky-900">{a.counts?.waitlist ?? 0}</div>
                {tx("Waiting", "انتظار")}
              </div>
            </div>
            <div className="mt-auto flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void openRegs(a)}>
                <Users className="h-3.5 w-3.5" /> {tx("Registrations", "التسجيلات")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => openEdit(a)}>
                <Pencil className="h-3.5 w-3.5" /> {tx("Edit", "تعديل")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => void toggle(a)}>
                {a.status === "open" ? tx("Close registration", "إغلاق التسجيل") : tx("Re-open", "إعادة فتح")}
              </Button>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void remove(a)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </article>
        ))}
        {!rows.length ? (
          <div className="rounded-2xl border bg-card p-10 text-center text-sm text-muted-foreground md:col-span-2">
            <Trophy className="mx-auto mb-2 h-6 w-6" />
            {loading ? tx("Loading…", "جارٍ التحميل…") : tx("No activities yet — press “New activity” to publish the first one.", "لا توجد أنشطة بعد — اضغط «نشاط جديد» لنشر أول نشاط.")}
          </div>
        ) : null}
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? tx("Edit activity", "تعديل النشاط") : tx("New club or activity", "نادٍ أو نشاط جديد")}</DialogTitle>
            <DialogDescription>{tx("Parents see this in English or Arabic depending on their language.", "يراه أولياء الأمور بالإنجليزية أو العربية حسب لغتهم.")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <label>
              {tx("Title (English)", "العنوان (إنجليزي)")}
              <input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>
            <label>
              {tx("Title (Arabic)", "العنوان (عربي)")}
              <input className={inputCls} dir="rtl" value={form.title_ar} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} />
            </label>
            <label>
              {tx("Type", "النوع")}
              <select className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tx("When (e.g. Wed 3:30–4:30pm)", "الموعد (مثال: الأربعاء 3:30–4:30)")}
              <input className={inputCls} value={form.schedule} onChange={(e) => setForm({ ...form, schedule: e.target.value })} />
            </label>
            <label>
              {tx("Where", "المكان")}
              <input className={inputCls} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </label>
            <label>
              {tx("Price (£, empty = free)", "السعر (£، فارغ = مجاني)")}
              <input className={inputCls} inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </label>
            <label>
              {tx("Starts", "يبدأ")}
              <input className={inputCls} type="date" value={form.starts_on} onChange={(e) => setForm({ ...form, starts_on: e.target.value })} />
            </label>
            <label>
              {tx("Ends", "ينتهي")}
              <input className={inputCls} type="date" value={form.ends_on} onChange={(e) => setForm({ ...form, ends_on: e.target.value })} />
            </label>
            <label>
              {tx("Register by", "التسجيل حتى")}
              <input className={inputCls} type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
            </label>
            <label>
              {tx("Places (empty = unlimited)", "المقاعد (فارغ = غير محدود)")}
              <input className={inputCls} inputMode="numeric" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
            </label>
            <label>
              {tx("Minimum age", "الحد الأدنى للعمر")}
              <input className={inputCls} inputMode="numeric" value={form.min_age} onChange={(e) => setForm({ ...form, min_age: e.target.value })} />
            </label>
            <label>
              {tx("Maximum age", "الحد الأقصى للعمر")}
              <input className={inputCls} inputMode="numeric" value={form.max_age} onChange={(e) => setForm({ ...form, max_age: e.target.value })} />
            </label>
            <label className="sm:col-span-2">
              {tx("Description (English)", "الوصف (إنجليزي)")}
              <textarea className={inputCls} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
            <label className="sm:col-span-2">
              {tx("Description (Arabic)", "الوصف (عربي)")}
              <textarea className={inputCls} rows={3} dir="rtl" value={form.description_ar} onChange={(e) => setForm({ ...form, description_ar: e.target.value })} />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setFormOpen(false)}>
              {tx("Cancel", "إلغاء")}
            </Button>
            <Button disabled={busy} onClick={() => void save()}>
              <Save className="h-4 w-4" /> {busy ? tx("Saving…", "جارٍ الحفظ…") : editing ? tx("Save changes", "حفظ التعديلات") : tx("Publish", "نشر")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Sheet open={!!regsFor} onOpenChange={(o) => !o && setRegsFor(null)}>
        <SheetContent side={isAr ? "left" : "right"} className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
          {regsFor ? (
            <>
              <SheetHeader className="text-start">
                <SheetTitle>
                  {tx("Registrations", "التسجيلات")} — {title(regsFor)}
                </SheetTitle>
                <p className="text-sm text-muted-foreground">
                  {regsFor.capacity ? `${regsFor.counts?.confirmed ?? 0}/${regsFor.capacity} ${tx("places taken", "مقعد مشغول")}` : tx("Unlimited places", "مقاعد غير محدودة")}
                </p>
              </SheetHeader>
              {regs.map((r) => (
                <div key={r.id} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold">
                        {r.student_name} {r.year_label ? <span className="font-normal text-muted-foreground">· {r.year_label}</span> : null}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {r.guardian_name || "—"} · <span dir="ltr">{r.guardian_email || ""}</span>
                        {r.guardian_phone ? <> · <span dir="ltr">{r.guardian_phone}</span></> : null}
                      </div>
                      <div className="text-xs text-muted-foreground">{fmtDate(r.created_at)}</div>
                      {r.note ? <div className="mt-1 rounded-md bg-muted px-2 py-1 text-xs">{r.note}</div> : null}
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusTone(r.status)}`}>{statusLabel(r.status)}</span>
                  </div>
                  <input
                    className="w-full rounded-md border bg-background px-2 py-1 text-xs"
                    placeholder={tx("Note to the parent (optional)", "ملاحظة لولي الأمر (اختياري)")}
                    value={regNotes[r.id] || ""}
                    onChange={(e) => setRegNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {r.status !== "Confirmed" ? (
                      <Button size="sm" onClick={() => void setStatus(r, "Confirmed")}>{tx("Confirm", "تأكيد")}</Button>
                    ) : null}
                    {r.status !== "Waitlist" ? (
                      <Button size="sm" variant="outline" onClick={() => void setStatus(r, "Waitlist")}>{tx("Waiting list", "قائمة الانتظار")}</Button>
                    ) : null}
                    {r.status !== "Declined" ? (
                      <Button size="sm" variant="outline" className="text-destructive" onClick={() => void setStatus(r, "Declined")}>{tx("Decline", "رفض")}</Button>
                    ) : null}
                    <TutorMessageButton email={r.guardian_email ?? null} studentName={r.student_name} defaultSubject={`${tx("About", "بخصوص")} ${title(regsFor)}`} />
                  </div>
                </div>
              ))}
              {!regs.length ? <p className="text-sm text-muted-foreground">{tx("No registrations yet.", "لا توجد تسجيلات بعد.")}</p> : null}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
