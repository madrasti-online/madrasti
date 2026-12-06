import { useEffect, useMemo, useState } from "react";
import { Calendar, Clock, MapPin, RefreshCw, Trophy, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { categoryLabel, statusLabel, statusTone, type Activity } from "@/components/dash/activity-shared";
import { tx, useLang } from "@/lib/i18n";
import { ft } from "@/lib/tutor-tools-api";

type Child = { id: number; name: string; organisation_id: number; age?: number | null };
type School = { id: number; name: string; name_ar?: string | null };
type Data = { activities: Activity[]; children: Child[]; schools: School[] };

/** Parent view: clubs & activities of the child’s school(s) with registration. */
export function ParentActivities() {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const [data, setData] = useState<Data>({ activities: [], children: [], schools: [] });
  const [loading, setLoading] = useState(true);
  const [schoolId, setSchoolId] = useState<number | "all">("all");
  const [target, setTarget] = useState<Activity | null>(null);
  const [childId, setChildId] = useState<number | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setData(await ft<Data>("/parent/activities"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل"));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const shown = useMemo(
    () => data.activities.filter((a) => schoolId === "all" || a.organisation_id === schoolId),
    [data, schoolId],
  );
  const myRegs = data.activities.flatMap((a) =>
    (a.my_registrations || []).map((r) => ({ ...r, activity: a })),
  );

  const kidsFor = (a: Activity) => data.children.filter((c) => c.organisation_id === a.organisation_id);
  const registeredIds = (a: Activity) => new Set((a.my_registrations || []).map((r) => r.student_profile_id));

  const openRegister = (a: Activity) => {
    setTarget(a);
    const free = kidsFor(a).filter((c) => !registeredIds(a).has(c.id));
    setChildId(free.length === 1 ? free[0]!.id : "");
    setNote("");
  };

  const register = async () => {
    if (!target || !childId) return;
    setBusy(true);
    try {
      const out = await ft<{ status: string }>(`/parent/activities/${target.id}/register`, {
        method: "POST",
        body: JSON.stringify({ student_profile_id: childId, note: note.trim() || null }),
      });
      toast.success(
        out.status === "Waitlist"
          ? tx("The activity is full — your child is on the waiting list.", "النشاط ممتلئ — طفلك في قائمة الانتظار.")
          : tx("Registered — the school will confirm shortly.", "تم التسجيل — ستؤكد المدرسة قريبًا."),
      );
      setTarget(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not register", "تعذّر التسجيل"));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (regId: number) => {
    if (!window.confirm(tx("Withdraw this registration?", "سحب هذا التسجيل؟"))) return;
    try {
      await ft(`/parent/registrations/${regId}/cancel`, { method: "POST" });
      toast.success(tx("Registration withdrawn", "تم سحب التسجيل"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Failed", "فشل"));
    }
  };

  const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString(isAr ? "ar" : undefined) : "");
  const title = (a: Activity) => (isAr && a.title_ar) || a.title;
  const desc = (a: Activity) => (isAr ? a.description_ar || a.description : a.description || a.description_ar);
  const school = (a: Activity) => (isAr && a.school_name_ar) || a.school_name;

  return (
    <div className="mx-auto max-w-5xl space-y-5" dir={isAr ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{tx("Clubs & activities", "الأندية والأنشطة")}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {tx(
              "Register your child for a club, sport, trip or activity at their school. The school confirms your request, and you can withdraw any time.",
              "سجّل طفلك في نادٍ أو رياضة أو رحلة أو نشاط في مدرسته. تؤكد المدرسة طلبك ويمكنك سحبه في أي وقت.",
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data.schools.length > 1 ? (
            <select
              className="rounded-md border bg-background px-3 py-2 text-sm"
              value={String(schoolId)}
              onChange={(e) => setSchoolId(e.target.value === "all" ? "all" : Number(e.target.value))}
            >
              <option value="all">{tx("All schools", "كل المدارس")}</option>
              {data.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {(isAr && s.name_ar) || s.name}
                </option>
              ))}
            </select>
          ) : null}
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
        </div>
      </div>

      {myRegs.length ? (
        <section className="rounded-2xl border bg-card p-4">
          <h2 className="mb-2 text-sm font-semibold">{tx("My registrations", "تسجيلاتي")}</h2>
          <ul className="space-y-1.5">
            {myRegs.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2 text-sm">
                <div className="min-w-0">
                  <b>{r.student_name}</b> — {title(r.activity)}
                  {r.response_note ? <div className="text-xs text-muted-foreground">{tx("School note", "ملاحظة المدرسة")}: {r.response_note}</div> : null}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusTone(r.status)}`}>{statusLabel(r.status)}</span>
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void cancel(r.id)}>
                    <X className="h-3.5 w-3.5" /> {tx("Withdraw", "سحب")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {shown.map((a) => {
          const kids = kidsFor(a);
          const free = kids.filter((c) => !registeredIds(a).has(c.id));
          return (
            <article key={a.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-wide text-primary">{categoryLabel(a.category)}</div>
                  <h3 className="text-lg font-bold leading-tight">{title(a)}</h3>
                  {school(a) ? <div className="text-xs text-muted-foreground">{school(a)}</div> : null}
                </div>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-800">
                  <Trophy className="h-5 w-5" />
                </span>
              </div>
              {desc(a) ? <p className="text-sm leading-relaxed text-muted-foreground">{desc(a)}</p> : null}
              <ul className="space-y-1 text-sm">
                {a.schedule ? (
                  <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-muted-foreground" /> {a.schedule}</li>
                ) : null}
                {a.location ? (
                  <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-muted-foreground" /> {a.location}</li>
                ) : null}
                {a.starts_on ? (
                  <li className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" /> {fmtDate(a.starts_on)}
                    {a.ends_on ? ` – ${fmtDate(a.ends_on)}` : ""}
                  </li>
                ) : null}
                {a.min_age != null || a.max_age != null ? (
                  <li className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" /> {tx("Ages", "الأعمار")} {a.min_age ?? "—"}–{a.max_age ?? "—"}
                  </li>
                ) : null}
              </ul>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-muted px-2.5 py-0.5 font-semibold">
                  {a.price ? `£${a.price}` : tx("Free", "مجاني")}
                </span>
                {a.spots_left != null ? (
                  <span className={`rounded-full px-2.5 py-0.5 font-semibold ${a.full ? "bg-red-100 text-red-900" : "bg-emerald-100 text-emerald-900"}`}>
                    {a.full ? tx("Full — waiting list", "ممتلئ — قائمة الانتظار") : `${a.spots_left} ${tx("places left", "مقاعد متبقية")}`}
                  </span>
                ) : null}
                {a.deadline ? (
                  <span className="rounded-full bg-muted px-2.5 py-0.5">{tx("Register by", "التسجيل حتى")} {fmtDate(a.deadline)}</span>
                ) : null}
                {!a.registration_open ? (
                  <span className="rounded-full bg-muted px-2.5 py-0.5 font-semibold">{tx("Registration closed", "التسجيل مغلق")}</span>
                ) : null}
              </div>
              {(a.my_registrations || []).length ? (
                <div className="flex flex-wrap gap-1.5">
                  {(a.my_registrations || []).map((r) => (
                    <span key={r.id} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusTone(r.status)}`}>
                      {r.student_name} · {statusLabel(r.status)}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="mt-auto">
                <Button disabled={!a.registration_open || !free.length} onClick={() => openRegister(a)}>
                  {free.length || !kids.length
                    ? a.full
                      ? tx("Join the waiting list", "انضم لقائمة الانتظار")
                      : tx("Register my child", "سجّل طفلي")
                    : tx("All your children are registered", "جميع أطفالك مسجلون")}
                </Button>
              </div>
            </article>
          );
        })}
        {!shown.length ? (
          <div className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground md:col-span-2">
            {loading
              ? tx("Loading…", "جارٍ التحميل…")
              : data.schools.length
                ? tx("Your school has not published any clubs or activities yet.", "لم تنشر مدرستك أي أندية أو أنشطة بعد.")
                : tx("Link your child to a school first (My schools) to see its activities.", "اربط طفلك بمدرسة أولًا (مدارسي) لتشاهد أنشطتها.")}
          </div>
        ) : null}
      </div>

      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{target ? title(target) : ""}</DialogTitle>
            <DialogDescription>{tx("Choose which child to register.", "اختر الطفل الذي تريد تسجيله.")}</DialogDescription>
          </DialogHeader>
          {target ? (
            <div className="space-y-3">
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={String(childId)}
                onChange={(e) => setChildId(e.target.value ? Number(e.target.value) : "")}
              >
                <option value="">{tx("Select child", "اختر الطفل")}</option>
                {kidsFor(target)
                  .filter((c) => !registeredIds(target).has(c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <textarea
                className="min-h-[80px] w-full rounded-md border bg-background px-3 py-2 text-sm"
                placeholder={tx("Note for the school (allergies, pick-up, etc.) — optional", "ملاحظة للمدرسة (حساسية، الاستلام، إلخ) — اختياري")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              {target.price ? (
                <p className="text-xs text-muted-foreground">
                  {tx("Price", "السعر")}: £{target.price}. {tx("The school will tell you how to pay once confirmed.", "ستخبرك المدرسة بطريقة الدفع بعد التأكيد.")}
                </p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setTarget(null)}>
                  {tx("Cancel", "إلغاء")}
                </Button>
                <Button disabled={busy || !childId} onClick={() => void register()}>
                  {busy ? tx("Registering…", "جارٍ التسجيل…") : tx("Register", "تسجيل")}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
