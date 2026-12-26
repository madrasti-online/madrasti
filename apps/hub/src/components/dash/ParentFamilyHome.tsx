import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";
import { AssessmentMeetings } from "@/components/dash/AssessmentMeetings";

type FamilyChild = {
  id: number;
  full_name: string;
  username?: string | null;
  schools?: { name: string }[];
};

type SchoolChild = {
  id: number;
  full_name: string;
  school_name: string;
  class_name?: string | null;
  family_child_id?: number | null;
};

async function apiGet<T>(path: string): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export function ParentFamilyHome() {
  const { lang } = useLang();
  const [guide, setGuide] = useState(false);
  const [family, setFamily] = useState<FamilyChild[]>([]);
  const [school, setSchool] = useState<SchoolChild[]>([]);
  const [selfIds, setSelfIds] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<string>("");
  const [error, setError] = useState("");

  useEffect(() => {
    void Promise.all([
      apiGet<FamilyChild[]>("/modules/academic/parent/family-children").catch(() => [] as FamilyChild[]),
      apiGet<SchoolChild[]>("/modules/academic/parent/children").catch(() => [] as SchoolChild[]),
      apiGet<{ children: Array<{ learner: { family_child_id?: number | null; display_name: string } }> }>(
        "/modules/self_study/parent/children",
      ).catch(() => ({ children: [] })),
    ])
      .then(([fam, kids, ss]) => {
        setFamily(fam);
        setSchool(kids);
        setSelfIds(new Set((ss.children || []).map((row) => row.learner.family_child_id).filter((id): id is number => Boolean(id))));
        const first = kids[0] ? `s-${kids[0].id}` : fam[0] ? `f-${fam[0].id}` : "";
        setSelected(first);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load children"));
  }, []);

  const rows = [
    ...school.map((c) => ({
      key: `s-${c.id}`,
      name: c.full_name,
      school: c.school_name,
      className: c.class_name || "",
      familyId: c.family_child_id ?? null,
    })),
    ...family
      .filter((f) => !school.some((c) => c.family_child_id === f.id))
      .map((f) => ({
        key: `f-${f.id}`,
        name: f.full_name,
        school: f.schools?.[0]?.name || "",
        className: "",
        familyId: f.id,
      })),
  ];
  const child = rows.find((r) => r.key === selected) || rows[0];
  const hasSchool = Boolean(child?.school);
  const hasSelf = Boolean(child?.familyId && selfIds.has(child.familyId));

  return (
    <div className="space-y-4 p-6" dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{tx("Home", "الرئيسية")}</h1>
          <p className="text-sm text-muted-foreground">{tx("Choose a child. Home shows that child’s paths.", "اختر طفلاً. تعرض الرئيسية مسارات هذا الطفل.")}</p>
        </div>
        <GuideButton onClick={() => setGuide(true)} />
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <AssessmentMeetings />
      {!rows.length ? (
        <div className="rounded-lg border border-dashed p-6">
          <p>{tx("Add a child to start.", "أضف طفلاً للبدء.")}</p>
          <Button asChild className="mt-3">
            <Link to="/dashboard/$page" params={{ page: "children" }} search={{}}>
              {tx("My children", "أطفالي")}
            </Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {rows.map((row) => (
              <button
                key={row.key}
                type="button"
                onClick={() => setSelected(row.key)}
                className={`rounded-full border px-3 py-1 text-sm ${child?.key === row.key ? "border-primary bg-primary/10" : "border-border"}`}
              >
                {row.name}
              </button>
            ))}
          </div>
          {child && !hasSchool && !hasSelf ? (
            <div className="rounded-lg border p-4 space-y-3">
              <h2 className="font-semibold">{tx(`Start ${child.name}`, `ابدأ ${child.name}`)}</h2>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <Link to="/dashboard/$page" params={{ page: "findSchool" }} search={{}}>{tx("Start school", "ابدأ المدرسة")}</Link>
                </Button>
                <Button asChild>
                  <Link to="/dashboard/$page" params={{ page: "selfStudy" }} search={{}}>{tx("Start self study", "ابدأ الدراسة الذاتية")}</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/dashboard/$page" params={{ page: "findTutor" }} search={{}}>{tx("Find a tutor", "ابحث عن معلم")}</Link>
                </Button>
              </div>
            </div>
          ) : null}
          {hasSchool ? (
            <div className="rounded-lg border p-4">
              <div className="text-xs uppercase text-muted-foreground">{tx("School", "المدرسة")}</div>
              <div className="font-semibold">{child?.school}</div>
              <p className="text-sm text-muted-foreground">{child?.className}</p>
            </div>
          ) : null}
          {hasSelf ? (
            <div className="rounded-lg border p-4">
              <div className="text-xs uppercase text-muted-foreground">{tx("Self study", "الدراسة الذاتية")}</div>
              <Button asChild variant="outline" className="mt-2">
                <Link to="/dashboard/$page" params={{ page: "selfStudy" }} search={{}}>{tx("View progress", "عرض التقدّم")}</Link>
              </Button>
            </div>
          ) : null}
        </>
      )}
      <GuideDrawer open={guide} onOpenChange={setGuide} title={tx("Guide", "الدليل")}>
        <p>{tx("Parents manage. Children study. Choose a child on Home. Learn shows progress. The child signs in with their own username.", "ولي الأمر يدير. الطفل يدرس. اختر طفلاً في الرئيسية. تعلّم يعرض التقدّم. يسجّل الطفل الدخول باسم المستخدم الخاص به.")}</p>
      </GuideDrawer>
    </div>
  );
}
