import { useState } from "react";
import { Calendar, Pencil, Save, Trash2, UserMinus, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TutorMessageButton } from "@/components/dash/TutorMessageButton";
import { TutorSendWorkButton } from "@/components/dash/TutorSendWork";
import { tx, useLang } from "@/lib/i18n";
import { ops, tt } from "@/lib/tutor-tools-api";

export type ManagedClass = {
  id: number;
  title: string;
  level?: string | null;
  mode?: string;
  price_gbp?: number | null;
  capacity?: number | null;
  schedule?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  days_of_week?: string | null;
  notes?: string | null;
  status?: string;
  students_list?: Record<string, unknown>[];
};

const inputCls = "mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm";

/** Edit class details (title, days/times, price, capacity, level, notes). */
export function TutorClassEditor({ cls, onChanged }: { cls: ManagedClass; onChanged: () => void | Promise<void> }) {
  useLang();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    title: "",
    level: "",
    mode: "online",
    days_of_week: "",
    start_time: "",
    end_time: "",
    price_gbp: "",
    capacity: "",
    notes: "",
  });

  const start = () => {
    setF({
      title: cls.title || "",
      level: cls.level || "",
      mode: cls.mode || "online",
      days_of_week: cls.days_of_week || "",
      start_time: cls.start_time || "",
      end_time: cls.end_time || "",
      price_gbp: cls.price_gbp != null ? String(cls.price_gbp) : "",
      capacity: cls.capacity != null ? String(cls.capacity) : "",
      notes: cls.notes || "",
    });
    setEditing(true);
  };

  const save = async () => {
    if (f.title.trim().length < 2) {
      toast.error(tx("Class title is required", "عنوان الحصة مطلوب"));
      return;
    }
    setBusy(true);
    try {
      await ops(`/tutor/offerings/${cls.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: f.title.trim(),
          level: f.level.trim() || null,
          mode: f.mode,
          days_of_week: f.days_of_week.trim() || null,
          start_time: f.start_time.trim() || null,
          end_time: f.end_time.trim() || null,
          price_gbp: f.price_gbp.trim() === "" ? null : Number(f.price_gbp),
          capacity: f.capacity.trim() === "" ? null : Number(f.capacity),
          notes: f.notes.trim() || null,
        }),
      });
      toast.success(tx("Class updated", "تم تحديث الحصة"));
      setEditing(false);
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Update failed", "تعذّر التحديث"));
    } finally {
      setBusy(false);
    }
  };

  const cell = (label: string, value: string, wide = false) => (
    <div className={`rounded-xl border bg-background px-3 py-2 ${wide ? "sm:col-span-2" : ""}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="whitespace-pre-wrap font-medium">{value || "—"}</div>
    </div>
  );

  return (
    <section className="space-y-2 rounded-2xl border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Calendar className="h-4 w-4 text-primary" /> {tx("Class details & schedule", "تفاصيل الحصة والجدول")}
        </h3>
        {!editing ? (
          <Button size="sm" variant="outline" onClick={start}>
            <Pencil className="h-3.5 w-3.5" /> {tx("Edit", "تعديل")}
          </Button>
        ) : null}
      </div>
      {!editing ? (
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          {cell(tx("Title", "العنوان"), cls.title)}
          {cell(tx("Level", "المستوى"), cls.level || "")}
          {cell(tx("Days", "الأيام"), cls.days_of_week || "")}
          {cell(tx("Time", "الوقت"), `${cls.start_time || "—"} – ${cls.end_time || "—"}`)}
          {cell(tx("Schedule", "الجدول"), cls.schedule || "", true)}
          {cell(tx("Price", "السعر"), cls.price_gbp != null ? `£${cls.price_gbp}` : "")}
          {cell(tx("Capacity", "السعة"), cls.capacity != null ? String(cls.capacity) : "")}
          {cls.notes ? cell(tx("Notes", "ملاحظات"), cls.notes, true) : null}
        </div>
      ) : (
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <label className="sm:col-span-2">
            {tx("Title", "العنوان")}
            <input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </label>
          <label>
            {tx("Level", "المستوى")}
            <input className={inputCls} value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} />
          </label>
          <label>
            {tx("Mode", "النمط")}
            <select className={inputCls} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>
              <option value="online">{tx("Online", "عن بُعد")}</option>
              <option value="in_person">{tx("In person", "حضوري")}</option>
              <option value="hybrid">{tx("Hybrid", "مختلط")}</option>
            </select>
          </label>
          <label>
            {tx("Days (e.g. Mon, Wed)", "الأيام (مثال: Mon, Wed)")}
            <input className={inputCls} value={f.days_of_week} onChange={(e) => setF({ ...f, days_of_week: e.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label>
              {tx("Start", "البداية")}
              <input className={inputCls} placeholder="17:00" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} />
            </label>
            <label>
              {tx("End", "النهاية")}
              <input className={inputCls} placeholder="18:00" value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} />
            </label>
          </div>
          <label>
            {tx("Price (£)", "السعر (£)")}
            <input className={inputCls} inputMode="decimal" value={f.price_gbp} onChange={(e) => setF({ ...f, price_gbp: e.target.value })} />
          </label>
          <label>
            {tx("Capacity", "السعة")}
            <input className={inputCls} inputMode="numeric" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} />
          </label>
          <label className="sm:col-span-2">
            {tx("Notes", "ملاحظات")}
            <textarea className={inputCls} rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <Button disabled={busy} onClick={() => void save()}>
              <Save className="h-4 w-4" /> {busy ? tx("Saving…", "جارٍ الحفظ…") : tx("Save changes", "حفظ التعديلات")}
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              <X className="h-4 w-4" /> {tx("Cancel", "إلغاء")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Full roster control: add, remove, move students and manage booking status. */
export function TutorClassRoster({
  cls,
  classOptions,
  onChanged,
}: {
  cls: ManagedClass;
  classOptions: Record<string, unknown>[];
  onChanged: () => void | Promise<void>;
}) {
  useLang();
  const [adding, setAdding] = useState(false);
  const [existing, setExisting] = useState<Record<string, unknown>[]>([]);
  const [add, setAdd] = useState({ student_name: "", parent_email: "", note: "", notify: true });
  const [busy, setBusy] = useState(false);
  const [removeFor, setRemoveFor] = useState<Record<string, unknown> | null>(null);
  const [rm, setRm] = useState({ delete: false, notify: true, reason: "" });

  const students = cls.students_list || [];
  const others = classOptions.filter((c) => Number(c.id) !== cls.id);

  const openAdd = async () => {
    setAdding(true);
    if (!existing.length) {
      try {
        const rows = await ops<Record<string, unknown>[]>("/tutor/students");
        setExisting(Array.isArray(rows) ? rows : []);
      } catch {
        /* optional list */
      }
    }
  };

  const doAdd = async () => {
    setBusy(true);
    try {
      await tt(`/classes/${cls.id}/students`, {
        method: "POST",
        body: JSON.stringify({
          student_name: add.student_name.trim(),
          parent_email: add.parent_email.trim(),
          note: add.note.trim() || null,
          notify: add.notify,
        }),
      });
      toast.success(tx("Student added to the class", "تمت إضافة الطالب إلى الحصة"));
      setAdd({ student_name: "", parent_email: "", note: "", notify: true });
      setAdding(false);
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not add", "تعذّرت الإضافة"));
    } finally {
      setBusy(false);
    }
  };

  const doRemove = async () => {
    if (!removeFor) return;
    setBusy(true);
    try {
      await tt(`/classes/${cls.id}/students/${Number(removeFor.id)}/remove`, {
        method: "POST",
        body: JSON.stringify({ delete: rm.delete, notify: rm.notify, reason: rm.reason.trim() || null }),
      });
      toast.success(rm.delete ? tx("Student record deleted", "تم حذف سجل الطالب") : tx("Student removed from the class", "تمت إزالة الطالب من الحصة"));
      setRemoveFor(null);
      setRm({ delete: false, notify: true, reason: "" });
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not remove", "تعذّرت الإزالة"));
    } finally {
      setBusy(false);
    }
  };

  const patchBooking = async (id: number, body: Record<string, unknown>, okMsg: string) => {
    try {
      await ops(`/tutor/bookings/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast.success(okMsg);
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Update failed", "تعذّر التحديث"));
    }
  };

  const statusLabel = (s: string) =>
    ({
      Confirmed: tx("Confirmed", "مؤكد"),
      Pending: tx("Pending", "قيد الانتظار"),
      AwaitingPayment: tx("Awaiting payment", "بانتظار الدفع"),
      Cancelled: tx("Removed", "مُزال"),
      Declined: tx("Declined", "مرفوض"),
    })[s] || s;

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{tx("Students in this class", "طلاب هذه الحصة")}</h3>
        <Button size="sm" onClick={() => void openAdd()}>
          <UserPlus className="h-3.5 w-3.5" /> {tx("Add student", "إضافة طالب")}
        </Button>
      </div>

      {adding ? (
        <div className="space-y-2 rounded-xl border bg-muted/30 p-3 text-sm">
          {existing.length ? (
            <label className="block">
              {tx("Pick one of your students", "اختر أحد طلابك")}
              <select
                className={inputCls}
                defaultValue=""
                onChange={(e) => {
                  const r = existing.find((x) => String(x.id) === e.target.value);
                  if (r) setAdd((a) => ({ ...a, student_name: String(r.student_name || ""), parent_email: String(r.parent_email || "") }));
                }}
              >
                <option value="">{tx("— or type a new student below —", "— أو اكتب طالبًا جديدًا أدناه —")}</option>
                {existing.map((r) => (
                  <option key={String(r.id)} value={String(r.id)}>
                    {String(r.student_name)} · {String(r.parent_email)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <label>
              {tx("Student name", "اسم الطالب")}
              <input className={inputCls} value={add.student_name} onChange={(e) => setAdd({ ...add, student_name: e.target.value })} />
            </label>
            <label>
              {tx("Parent email", "بريد ولي الأمر")}
              <input className={inputCls} type="email" dir="ltr" value={add.parent_email} onChange={(e) => setAdd({ ...add, parent_email: e.target.value })} />
            </label>
          </div>
          <label className="block">
            {tx("Note (optional)", "ملاحظة (اختياري)")}
            <input className={inputCls} value={add.note} onChange={(e) => setAdd({ ...add, note: e.target.value })} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={add.notify} onChange={(e) => setAdd({ ...add, notify: e.target.checked })} />
            {tx("Tell the parent by email", "إخبار ولي الأمر بالبريد")}
          </label>
          <div className="flex gap-2">
            <Button disabled={busy || add.student_name.trim().length < 2 || !add.parent_email.includes("@")} onClick={() => void doAdd()}>
              <UserPlus className="h-4 w-4" /> {tx("Add to class", "أضف إلى الحصة")}
            </Button>
            <Button variant="ghost" onClick={() => setAdding(false)}>
              {tx("Cancel", "إلغاء")}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="max-h-[420px] space-y-1.5 overflow-y-auto">
        {students.map((s) => {
          const status = String(s.status || "");
          return (
            <div key={String(s.id)} className="rounded-lg border bg-background px-2.5 py-2 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{String(s.student_name)}</div>
                  <div className="truncate text-xs text-muted-foreground" dir="ltr">{String(s.parent_email)}</div>
                  {s.assessed_level ? (
                    <div className="text-xs text-muted-foreground">{tx("Level", "المستوى")} · {String(s.assessed_level)}</div>
                  ) : null}
                </div>
                <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold">{statusLabel(status)}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <TutorMessageButton email={String(s.parent_email || "")} studentName={String(s.student_name || "")} />
                {status === "Confirmed" ? (
                  <TutorSendWorkButton bookingId={Number(s.id)} studentName={String(s.student_name || "")} />
                ) : null}
                {status === "Pending" ? (
                  <Button size="sm" variant="outline" onClick={() => void patchBooking(Number(s.id), { status: "Confirmed" }, tx("Approved", "تمت الموافقة"))}>
                    {tx("Approve", "موافقة")}
                  </Button>
                ) : null}
                {status === "AwaitingPayment" ? (
                  <Button size="sm" variant="outline" onClick={() => void patchBooking(Number(s.id), { status: "Confirmed" }, tx("Payment link sent", "أُرسل رابط الدفع"))}>
                    {tx("Resend payment link", "إعادة إرسال رابط الدفع")}
                  </Button>
                ) : null}
                {status === "Cancelled" || status === "Declined" ? (
                  <Button size="sm" variant="outline" onClick={() => void patchBooking(Number(s.id), { status: "Confirmed" }, tx("Re-added", "أُعيدت الإضافة"))}>
                    {tx("Re-add", "إعادة إضافة")}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive"
                  onClick={() => {
                    setRemoveFor(s);
                    setRm({ delete: false, notify: true, reason: "" });
                  }}
                >
                  <UserMinus className="h-3.5 w-3.5" /> {tx("Remove", "إزالة")}
                </Button>
              </div>
              {others.length ? (
                <label className="mt-2 block text-xs text-muted-foreground">
                  {tx("Move to another class", "نقل إلى حصة أخرى")}
                  <select
                    className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm text-foreground"
                    defaultValue=""
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      e.target.value = "";
                      if (next) void patchBooking(Number(s.id), { offering_id: next }, tx("Student moved", "تم نقل الطالب"));
                    }}
                  >
                    <option value="">{tx("Select class", "اختر الحصة")}</option>
                    {others.map((c) => (
                      <option key={String(c.id)} value={String(c.id)}>
                        #{String(c.id)} · {String(c.title)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          );
        })}
        {!students.length ? <p className="text-sm text-muted-foreground">{tx("No students yet — use “Add student”.", "لا يوجد طلاب بعد — استخدم «إضافة طالب».")}</p> : null}
      </div>

      <Dialog open={!!removeFor} onOpenChange={(o) => !o && setRemoveFor(null)}>
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {tx("Remove", "إزالة")} {String(removeFor?.["student_name"] ?? "")} {tx("from", "من")} “{cls.title}”?
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={rm.notify} onChange={(e) => setRm({ ...rm, notify: e.target.checked })} />
              {tx("Tell the parent by email", "إخبار ولي الأمر بالبريد")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={rm.delete} onChange={(e) => setRm({ ...rm, delete: e.target.checked })} />
              {tx("Also delete the booking record completely", "حذف سجل الحجز نهائيًا أيضًا")}
            </label>
            <textarea
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              rows={2}
              placeholder={tx("Reason (optional, included in the email)", "السبب (اختياري، يُضاف إلى البريد)")}
              value={rm.reason}
              onChange={(e) => setRm({ ...rm, reason: e.target.value })}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRemoveFor(null)}>
                {tx("Keep", "إبقاء")}
              </Button>
              <Button variant="destructive" disabled={busy} onClick={() => void doRemove()}>
                <Trash2 className="h-4 w-4" /> {tx("Remove", "إزالة")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
