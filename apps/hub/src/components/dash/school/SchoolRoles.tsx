import { Link } from "@tanstack/react-router";
import { Check, Eye, Minus, ShieldCheck, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, Hint, PageHero, Panel, useLoad, type Tone } from "@/components/dash/school/kit";
import { tx, useLang } from "@/lib/i18n";
import { mod } from "@/lib/tutor-tools-api";

type Staff = { membership_id: number; user_id: number; full_name?: string | null; email?: string | null; role: string; frozen?: boolean | null; title?: string | null };

const ROLES: { key: string; en: string; ar: string; tone: Tone; descEn: string; descAr: string }[] = [
  { key: "school_admin", en: "Administrator", ar: "مدير المدرسة", tone: "emerald", descEn: "Everything, including settings, staff and subscription", descAr: "كل شيء بما فيه الإعدادات والطاقم والاشتراك" },
  { key: "school_manager", en: "Manager", ar: "مشرف إداري", tone: "teal", descEn: "Runs the school day to day", descAr: "يدير المدرسة يوميًا" },
  { key: "accountant", en: "Accountant", ar: "محاسب", tone: "amber", descEn: "Fees, invoices, expenses and payroll", descAr: "الرسوم والفواتير والمصاريف والرواتب" },
  { key: "teacher", en: "Teacher", ar: "معلم", tone: "blue", descEn: "Their own classes: attendance, grades, timetable, messages", descAr: "صفوفه فقط: الحضور والدرجات والجدول والرسائل" },
  { key: "assistant", en: "Assistant", ar: "مساعد", tone: "violet", descEn: "Helps in assigned classes", descAr: "يساعد في الصفوف المسندة إليه" },
];

type Level = "full" | "own" | "view" | "none";
const MATRIX: { en: string; ar: string; levels: Level[] }[] = [
  { en: "School profile, settings, subscription", ar: "ملف المدرسة والإعدادات والاشتراك", levels: ["full", "full", "none", "none", "none"] },
  { en: "Staff and roles", ar: "الطاقم والأدوار", levels: ["full", "full", "none", "none", "none"] },
  { en: "Students, parents and linking", ar: "الطلاب والأهل والربط", levels: ["full", "full", "none", "view", "view"] },
  { en: "Import students / enquiries", ar: "استيراد الطلاب / طلبات التسجيل", levels: ["full", "full", "none", "none", "none"] },
  { en: "Timetable", ar: "الجدول الدراسي", levels: ["full", "full", "none", "view", "view"] },
  { en: "Attendance", ar: "الحضور", levels: ["full", "full", "none", "own", "own"] },
  { en: "Grades and report cards", ar: "الدرجات والشهادات", levels: ["full", "full", "none", "own", "own"] },
  { en: "Fees and invoices", ar: "الرسوم والفواتير", levels: ["full", "full", "full", "none", "none"] },
  { en: "HR, expenses and payroll", ar: "الموارد البشرية والمصاريف والرواتب", levels: ["full", "full", "full", "none", "none"] },
  { en: "Parent messages (shared inbox)", ar: "رسائل الأهل (صندوق مشترك)", levels: ["full", "full", "full", "own", "own"] },
  { en: "Message the whole school", ar: "مراسلة كل المدرسة", levels: ["full", "full", "none", "none", "none"] },
];

function LevelIcon({ l }: { l: Level }) {
  if (l === "full") return <Check className="mx-auto h-4 w-4 text-emerald-600" aria-label="full" />;
  if (l === "own") return <span className="mx-auto block w-fit rounded-full bg-sky-100 px-1.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-500/15 dark:text-sky-300">{tx("own classes", "صفوفه")}</span>;
  if (l === "view") return <Eye className="mx-auto h-4 w-4 text-muted-foreground" aria-label="view" />;
  return <Minus className="mx-auto h-4 w-4 text-muted-foreground/40" aria-label="none" />;
}

export function SchoolRoles() {
  useLang();
  const staff = useLoad(() => mod<Staff[]>("ops", "/school/staff"), []);
  const byRole = (k: string) => (staff.data ?? []).filter((s) => s.role === k);
  return (
    <div className="space-y-5">
      <PageHero
        icon={ShieldCheck}
        title={tx("Roles & access", "الأدوار والصلاحيات")}
        subtitle={tx("Who can see and do what. Change someone's role from the Staff page.", "من يرى ماذا ومن يفعل ماذا. غيّر دور أي شخص من صفحة الطاقم.")}
        actions={
          <Button asChild size="sm">
            <Link to="/dashboard/$page" params={{ page: "staff" }}>
              <UserCog className="h-4 w-4" /> {tx("Manage staff", "إدارة الطاقم")}
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {ROLES.map((r) => (
          <Panel key={r.key} className="p-4">
            <div className="flex items-center justify-between gap-2">
              <Chip tone={r.tone}>{tx(r.en, r.ar)}</Chip>
              <span className="text-2xl font-bold tabular-nums">{byRole(r.key).length}</span>
            </div>
            <div className="mt-2 text-xs text-muted-foreground">{tx(r.descEn, r.descAr)}</div>
            <div className="mt-3 space-y-1">
              {byRole(r.key)
                .slice(0, 5)
                .map((s) => (
                  <div key={s.membership_id} className="truncate text-xs">
                    <span className="font-medium">{s.full_name || s.email}</span>
                    {s.frozen ? <span className="ms-1 text-rose-600">({tx("frozen", "مجمّد")})</span> : null}
                  </div>
                ))}
              {byRole(r.key).length > 5 ? <div className="text-xs text-muted-foreground">+{byRole(r.key).length - 5}</div> : null}
            </div>
          </Panel>
        ))}
      </div>

      <Panel title={tx("What each role can do", "ما يستطيع كل دور فعله")} icon={ShieldCheck}>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 text-start">{tx("Area", "المجال")}</th>
                {ROLES.map((r) => (
                  <th key={r.key} className="px-3 py-2.5 text-center">
                    {tx(r.en, r.ar)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {MATRIX.map((m) => (
                <tr key={m.en}>
                  <td className="px-3 py-2.5 font-medium">{tx(m.en, m.ar)}</td>
                  {m.levels.map((l, i) => (
                    <td key={i} className="px-3 py-2.5 text-center">
                      <LevelIcon l={l} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Check className="h-3.5 w-3.5 text-emerald-600" /> {tx("Full access", "صلاحية كاملة")}
          </span>
          <span className="inline-flex items-center gap-1">
            <Eye className="h-3.5 w-3.5" /> {tx("View only", "عرض فقط")}
          </span>
          <span>{tx("“own classes” = only classes where they are the teacher or assistant", "«صفوفه» = الصفوف التي يكون فيها معلمًا أو مساعدًا فقط")}</span>
        </div>
      </Panel>

      <Hint>
        {tx(
          "Parents never see staff screens. They only see their own children (matched by the parent email on the student) and the school's published information.",
          "لا يرى الأهل شاشات الطاقم أبدًا. يرون أبناءهم فقط (حسب بريد وليّ الأمر في ملف الطالب) ومعلومات المدرسة المنشورة.",
        )}
      </Hint>
    </div>
  );
}
