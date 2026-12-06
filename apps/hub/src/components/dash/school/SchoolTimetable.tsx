import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Copy, MapPin, Plus, Printer, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Empty, Field, Hint, Loading, PageHero, Panel, WEEKDAYS, selectCls, useLoad, weekday } from "@/components/dash/school/kit";
import { cn } from "@/lib/utils";
import { tx, useLang } from "@/lib/i18n";
import { st } from "@/lib/tutor-tools-api";

export type Slot = {
  id: number;
  class_id: number;
  class_name?: string | null;
  weekday: number;
  start_time: string;
  end_time: string;
  subject: string;
  teacher_name?: string | null;
  room?: string | null;
};
type TimetableData = {
  can_edit: boolean;
  classes: { id: number; name: string; teacher_name?: string | null; room?: string | null }[];
  slots: Slot[];
  teachers: string[];
};

const PALETTE = [
  "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-100",
  "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-100",
  "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100",
  "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-500/40 dark:bg-violet-500/10 dark:text-violet-100",
  "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-100",
  "border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-500/40 dark:bg-teal-500/10 dark:text-teal-100",
  "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-100",
];
export const subjectColor = (s: string) => {
  let h = 0;
  for (const ch of s.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};

/** Read-only or editable weekly grid (used by school staff and parents). */
export function WeekGrid({ slots, onPick, onAdd }: { slots: Slot[]; onPick?: ((s: Slot) => void) | undefined; onAdd?: ((day: number) => void) | undefined }) {
  useLang();
  const today = (new Date().getDay() + 6) % 7;
  const days = useMemo(() => {
    const used = new Set(slots.map((s) => s.weekday));
    return WEEKDAYS.map((_, i) => i).filter((i) => i < 5 || used.has(i) || !!onAdd);
  }, [slots, onAdd]);
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(150px, 1fr))` }}>
      {days.map((d) => {
        const list = slots.filter((s) => s.weekday === d).sort((a, b) => a.start_time.localeCompare(b.start_time));
        return (
          <div key={d} className={cn("flex min-h-[160px] flex-col rounded-2xl border bg-muted/20 p-2", d === today && "border-primary ring-2 ring-primary/15")}>
            <div className="mb-2 flex items-center justify-between px-1">
              <span className={cn("text-sm font-semibold", d === today && "text-primary")}>{weekday(d)}</span>
              {d === today ? <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{tx("Today", "اليوم")}</span> : null}
            </div>
            <div className="flex-1 space-y-1.5">
              {list.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={!onPick}
                  onClick={() => onPick?.(s)}
                  className={cn("w-full rounded-xl border px-2.5 py-2 text-start text-xs shadow-sm transition", subjectColor(s.subject), onPick && "hover:-translate-y-0.5 hover:shadow")}
                >
                  <div className="font-mono text-[11px] opacity-80">
                    {s.start_time}–{s.end_time}
                  </div>
                  <div className="text-sm font-semibold">{s.subject}</div>
                  {s.teacher_name ? (
                    <div className="flex items-center gap-1 opacity-80">
                      <User className="h-3 w-3" /> {s.teacher_name}
                    </div>
                  ) : null}
                  {s.room ? (
                    <div className="flex items-center gap-1 opacity-80">
                      <MapPin className="h-3 w-3" /> {s.room}
                    </div>
                  ) : null}
                </button>
              ))}
              {!list.length && !onAdd ? <div className="px-1 py-4 text-center text-xs text-muted-foreground">—</div> : null}
            </div>
            {onAdd ? (
              <button type="button" onClick={() => onAdd(d)} className="mt-2 flex items-center justify-center gap-1 rounded-lg border border-dashed py-1.5 text-xs text-muted-foreground transition hover:border-primary hover:text-primary">
                <Plus className="h-3 w-3" /> {tx("Add", "إضافة")}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function SchoolTimetable() {
  useLang();
  const [classId, setClassId] = useState<number | null>(null);
  const data = useLoad(() => st<TimetableData>("/timetable"), []);
  const [edit, setEdit] = useState<Partial<Slot> | null>(null);
  const [copyTo, setCopyTo] = useState("");
  const [busy, setBusy] = useState(false);
  const d = data.data;

  useEffect(() => {
    const first = d?.classes[0];
    if (first && classId == null) setClassId(first.id);
  }, [d, classId]);

  const klass = d?.classes.find((c) => c.id === classId);
  const slots = (d?.slots ?? []).filter((s) => s.class_id === classId);
  const hours = slots.reduce((sum, s) => {
    const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    return sum + (mins(s.end_time) - mins(s.start_time));
  }, 0);

  const save = async () => {
    if (!edit || !classId) return;
    setBusy(true);
    try {
      const body = {
        class_id: classId,
        weekday: Number(edit.weekday ?? 0),
        start_time: edit.start_time || "",
        end_time: edit.end_time || "",
        subject: edit.subject || "",
        teacher_name: edit.teacher_name || null,
        room: edit.room || null,
      };
      if (edit.id) await st(`/timetable/${edit.id}`, { method: "PATCH", body: JSON.stringify(body) });
      else await st("/timetable", { method: "POST", body: JSON.stringify(body) });
      toast.success(tx("Timetable saved", "تم حفظ الجدول"));
      setEdit(null);
      await data.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!edit?.id) return;
    setBusy(true);
    try {
      await st(`/timetable/${edit.id}`, { method: "DELETE" });
      setEdit(null);
      await data.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!classId || !copyTo) return;
    if (!window.confirm(tx("Replace the timetable of the other class with this one?", "استبدال جدول الصف الآخر بهذا الجدول؟"))) return;
    try {
      const r = await st<{ copied: number }>("/timetable/copy", { method: "POST", body: JSON.stringify({ from_class_id: classId, to_class_id: Number(copyTo) }) });
      toast.success(tx(`${r.copied} lessons copied`, `تم نسخ ${r.copied} حصة`));
      setCopyTo("");
      await data.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const lastSlot = slots[slots.length - 1];
  const addAt = (day: number) =>
    setEdit({
      weekday: day,
      start_time: lastSlot?.end_time || "09:00",
      end_time: lastSlot ? addMinutes(lastSlot.end_time, 45) : "09:45",
      teacher_name: klass?.teacher_name || "",
      room: klass?.room || "",
    });

  return (
    <div className="space-y-5">
      <PageHero
        icon={CalendarDays}
        tone="violet"
        title={tx("Timetable", "الجدول الدراسي")}
        subtitle={tx("Weekly lessons per class. Parents and teachers see it in their app.", "الحصص الأسبوعية لكل صف. يراها الأهل والمعلمون في التطبيق.")}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> {tx("Print", "طباعة")}
            </Button>
            {d?.can_edit && classId ? (
              <Button size="sm" onClick={() => addAt((new Date().getDay() + 6) % 7)}>
                <Plus className="h-4 w-4" /> {tx("Add lesson", "إضافة حصة")}
              </Button>
            ) : null}
          </>
        }
      >
        <div className="flex flex-wrap gap-2">
          {(d?.classes ?? []).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setClassId(c.id)}
              className={cn("rounded-full border px-3 py-1.5 text-sm font-medium transition", c.id === classId ? "border-violet-500 bg-violet-500 text-white shadow" : "bg-card hover:border-violet-400")}
            >
              {c.name}
            </button>
          ))}
        </div>
      </PageHero>

      {data.loading && !d ? (
        <Loading />
      ) : !d?.classes.length ? (
        <Empty icon={CalendarDays} title={tx("No classes yet", "لا توجد صفوف بعد")} hint={tx("Create classes first, then build their weekly timetable.", "أنشئ الصفوف أولًا ثم ابنِ جدولها الأسبوعي.")} />
      ) : (
        <Panel
          title={klass?.name}
          icon={CalendarDays}
          hint={tx(`${slots.length} lessons · ${(hours / 60).toFixed(1)} hours a week`, `${slots.length} حصة · ${(hours / 60).toFixed(1)} ساعة أسبوعيًا`)}
          action={
            d.can_edit && d.classes.length > 1 ? (
              <div className="flex items-center gap-2">
                <select className={cn(selectCls, "h-8")} value={copyTo} onChange={(e) => setCopyTo(e.target.value)}>
                  <option value="">{tx("Copy to class…", "انسخ إلى صف…")}</option>
                  {d.classes
                    .filter((c) => c.id !== classId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
                <Button size="sm" variant="outline" className="h-8" disabled={!copyTo || !slots.length} onClick={() => void copy()}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            ) : null
          }
        >
          <WeekGrid slots={slots} onPick={d.can_edit ? (s) => setEdit(s) : undefined} onAdd={d.can_edit ? addAt : undefined} />
        </Panel>
      )}

      {d?.can_edit ? (
        <Hint>{tx("Tip: click a day's “Add” to add the next lesson straight after the last one. Overlapping lessons are blocked.", "نصيحة: اضغط «إضافة» تحت أي يوم لإضافة الحصة التالية مباشرة. لا يُسمح بتداخل الحصص.")}</Hint>
      ) : null}

      <Dialog open={!!edit} onOpenChange={(o) => (!o ? setEdit(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{edit?.id ? tx("Edit lesson", "تعديل الحصة") : tx("Add lesson", "إضافة حصة")}</DialogTitle>
            <DialogDescription>{klass?.name}</DialogDescription>
          </DialogHeader>
          {edit ? (
            <div className="grid gap-3">
              <Field label={tx("Subject", "المادة")}>
                <Input list="tt-subjects" value={edit.subject || ""} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} autoFocus />
                <datalist id="tt-subjects">
                  {[...new Set([...(d?.slots ?? []).map((s) => s.subject), "Quran", "Arabic", "Islamic studies", "Tajweed", "القرآن", "اللغة العربية", "التربية الإسلامية"])].map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </Field>
              <div className="grid grid-cols-3 gap-2">
                <Field label={tx("Day", "اليوم")}>
                  <select className={cn(selectCls, "w-full")} value={edit.weekday ?? 0} onChange={(e) => setEdit({ ...edit, weekday: Number(e.target.value) })}>
                    {WEEKDAYS.map((_, i) => (
                      <option key={i} value={i}>
                        {weekday(i)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={tx("Start", "البداية")}>
                  <Input type="time" value={edit.start_time || ""} onChange={(e) => setEdit({ ...edit, start_time: e.target.value })} />
                </Field>
                <Field label={tx("End", "النهاية")}>
                  <Input type="time" value={edit.end_time || ""} onChange={(e) => setEdit({ ...edit, end_time: e.target.value })} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label={tx("Teacher", "المعلم")}>
                  <Input list="tt-teachers" value={edit.teacher_name || ""} onChange={(e) => setEdit({ ...edit, teacher_name: e.target.value })} />
                  <datalist id="tt-teachers">
                    {(d?.teachers ?? []).map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </Field>
                <Field label={tx("Room", "القاعة")}>
                  <Input value={edit.room || ""} onChange={(e) => setEdit({ ...edit, room: e.target.value })} />
                </Field>
              </div>
            </div>
          ) : null}
          <DialogFooter className="gap-2">
            {edit?.id ? (
              <Button variant="ghost" className="text-rose-600 sm:me-auto" disabled={busy} onClick={() => void remove()}>
                <Trash2 className="h-4 w-4" /> {tx("Delete", "حذف")}
              </Button>
            ) : null}
            <Button disabled={busy || !edit?.subject || !edit?.start_time || !edit?.end_time} onClick={() => void save()}>
              {tx("Save", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function addMinutes(t: string, m: number) {
  const total = Math.min(23 * 60 + 59, Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + m);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
