import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  BookOpen,
  Check,
  CircleCheck,
  ClipboardCheck,
  Plus,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { GenerationWizard } from "@/components/study/GenerationWizard";
import { studyApi } from "@/lib/study-api";

const AGE_BANDS = ["4-6", "7-9", "10-12", "13-16"];
const CATEGORIES = [
  "الحروف والكتابة",
  "القصص وفهم المقروء",
  "المفردات",
  "الاستماع والمحادثة",
  "النحو والإعراب",
  "الصرف",
  "الإملاء",
  "التعبير والبلاغة",
  "الألعاب والمراجعة",
];

function PageTitle({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="section-title mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function StudioDashboard() {
  const [lessons, setLessons] = useState<Record<string, unknown>[]>([]);
  const [curriculum, setCurriculum] = useState<Record<string, unknown>[]>([]);
  useEffect(() => {
    void Promise.all([studyApi.lessons.list(), studyApi.curriculum.list()])
      .then(([l, c]) => {
        setLessons(l);
        setCurriculum(c);
      })
      .catch((e) => toast.error(String(e)));
  }, []);
  const review = lessons.filter((l) => l.status === "review").length;
  const published = lessons.filter((l) => l.status === "published").length;
  return (
    <>
      <PageTitle title="لوحة التحكم" description="نظرة شاملة على صناعة المحتوى التعليمي">
        <Button asChild variant="outline">
          <Link to="/study/creation/curriculum">
            <Plus /> تخطيط المنهج
          </Link>
        </Button>
        <Button asChild>
          <Link to="/study/creation/generation">
            <Sparkles /> توليد دروس جديدة
          </Link>
        </Button>
      </PageTitle>
      <div className="stats">
        {[
          { label: "إجمالي الدروس المستهدفة", value: 800, note: "200 درس لكل فئة عمرية" },
          { label: "الدروس المُنشأة", value: lessons.length, note: "من أصل 800 درس مستهدف" },
          { label: "قيد المراجعة", value: review, note: "بانتظار الاعتماد البشري" },
          { label: "الدروس المنشورة", value: published, note: "في المكتبة" },
        ].map((s) => (
          <div className="stat-card" key={s.label}>
            <div className="stat-top">
              <span>{s.label}</span>
              <div className="icon-tile">
                <BookOpen size={19} />
              </div>
            </div>
            <div className="stat-value">{s.value}</div>
            <div className="stat-bottom">{s.note}</div>
          </div>
        ))}
      </div>
      <div className="notice mt-6">
        <AlertCircle size={18} />
        <span>
          التوليد المدفوع متوقف حتى اعتماد الميزانية. بنود المنهج المعتمدة: {curriculum.filter((c) => c.status === "approved").length}
        </span>
        <Button variant="link" size="sm" asChild>
          <Link to="/study/creation/providers">إعداد الخدمات</Link>
        </Button>
      </div>
    </>
  );
}

export function StudioCurriculum() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [title, setTitle] = useState("");
  const [age, setAge] = useState("4-6");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [objectives, setObjectives] = useState("");
  const [dup, setDup] = useState<Record<string, unknown>[]>([]);
  const load = () => void studyApi.curriculum.list().then(setRows).catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  const create = async () => {
    try {
      const check = await studyApi.duplicates.check(`${title}\n${objectives}`, "curriculum");
      setDup(check.matches || []);
      if (check.has_duplicates) {
        toast.error("تحذير تكرار — راجع المطابقات قبل الحفظ أو أكّد التكرار المقصود");
      }
      await studyApi.curriculum.create({
        title,
        age_band: age,
        category,
        objectives,
        sequence: rows.length + 1,
      });
      toast.success("تمت إضافة بند المنهج");
      setTitle("");
      setObjectives("");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "فشل الحفظ");
    }
  };
  return (
    <>
      <PageTitle title="تخطيط المناهج" description="اعتمد البنود قبل توليد الدروس" />
      <div className="panel mb-4 grid gap-3 md:grid-cols-2">
        <label className="text-sm">
          العنوان
          <input className="mt-1 w-full rounded-md border px-3 py-2" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="text-sm">
          الفئة العمرية
          <select className="mt-1 w-full rounded-md border px-3 py-2" value={age} onChange={(e) => setAge(e.target.value)}>
            {AGE_BANDS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          التصنيف
          <select className="mt-1 w-full rounded-md border px-3 py-2" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm md:col-span-2">
          الأهداف
          <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={3} value={objectives} onChange={(e) => setObjectives(e.target.value)} />
        </label>
        <Button disabled={!title.trim()} onClick={() => void create()}>
          <Plus /> إضافة بند
        </Button>
      </div>
      {dup.length ? (
        <div className="panel mb-4">
          <h3 className="font-bold">نتائج فحص التكرار الدلالي</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {dup.slice(0, 5).map((d) => (
              <li key={String(d.id)} className="rounded-lg border p-2">
                تشابه {String(d.similarity)} · {d.fingerprint_match ? "بصمة مطابقة" : "دلالي"} — {String(d.text)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-muted-foreground">
              <th className="p-2 text-start">الرمز</th>
              <th className="p-2 text-start">العنوان</th>
              <th className="p-2 text-start">العمر</th>
              <th className="p-2 text-start">الحالة</th>
              <th className="p-2 text-start">إجراء</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="border-b">
                <td className="p-2">{String(r.lesson_code)}</td>
                <td className="p-2">{String(r.title)}</td>
                <td className="p-2">{String(r.age_band)}</td>
                <td className="p-2">{String(r.status)}</td>
                <td className="p-2">
                  {r.status !== "approved" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void studyApi.curriculum
                          .status(Number(r.id), "approved")
                          .then(() => {
                            toast.success("تم الاعتماد");
                            load();
                          })
                          .catch((e) => toast.error(String(e)))
                      }
                    >
                      اعتماد
                    </Button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-primary">
                      <Check size={14} /> معتمد
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function StudioGeneration() {
  return (
    <>
      <PageTitle title="استوديو التوليد" description="معالج توليد عربي من بنود منهج معتمدة — درس واحد بعد اعتماد الميزانية" />
      <GenerationWizard />
    </>
  );
}

export function StudioQueue() {
  const [jobs, setJobs] = useState<Record<string, unknown>[]>([]);
  const load = () => void studyApi.jobs.list().then(setJobs).catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <PageTitle title="طابور التوليد" description="إيقاف / استئناف / إلغاء / إعادة محاولة">
        <Button variant="outline" onClick={load}>
          تحديث
        </Button>
      </PageTitle>
      <div className="panel space-y-2">
        {!jobs.length ? <p className="text-sm text-muted-foreground">لا مهام بعد.</p> : null}
        {jobs.map((j) => (
          <div key={String(j.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
            <div>
              <div className="font-semibold">
                #{String(j.id)} · {String(j.kind)} · {String(j.status)}
              </div>
              <div className="text-xs text-muted-foreground">{String(j.job_uid)}</div>
            </div>
            <div className="flex gap-2">
              {(["pause", "resume", "cancel", "retry"] as const).map((a) => (
                <Button
                  key={a}
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void studyApi.jobs
                      .action(Number(j.id), a)
                      .then(load)
                      .catch((e) => toast.error(String(e)))
                  }
                >
                  {a}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function StudioLessons() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const load = () => void studyApi.lessons.list().then(setRows).catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <PageTitle title="مكتبة الدروس" description="إدارة الدروس والإصدارات">
        <Button asChild>
          <Link to="/study/creation/editor">محرر الدروس</Link>
        </Button>
      </PageTitle>
      <div className="library-grid">
        {rows.map((l) => (
          <article className="book" key={String(l.id)}>
            <div className="book-info p-4">
              <div className="mb-2 flex justify-between text-xs text-muted-foreground">
                <span>{String(l.age_band)}</span>
                <span>{String(l.status)}</span>
              </div>
              <h3 className="font-bold">{String(l.title)}</h3>
              <p className="text-sm text-muted-foreground">{String(l.category)}</p>
              <div className="book-footer mt-3 flex gap-2">
                <Button size="sm" variant="outline" asChild>
                  <Link to="/study/lesson/$id" params={{ id: String(l.id) }}>
                    معاينة المشغّل
                  </Link>
                </Button>
                {l.status === "approved" ? (
                  <Button
                    size="sm"
                    onClick={() =>
                      void studyApi.lessons
                        .setStatus(Number(l.id), "published")
                        .then(() => {
                          toast.success("نُشر");
                          load();
                        })
                        .catch((e) => toast.error(String(e)))
                    }
                  >
                    نشر
                  </Button>
                ) : null}
                {l.status === "draft" || l.status === "review" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void studyApi.lessons
                        .setStatus(Number(l.id), l.status === "draft" ? "review" : "approved")
                        .then(load)
                        .catch((e) => toast.error(String(e)))
                    }
                  >
                    {l.status === "draft" ? "إلى المراجعة" : "اعتماد"}
                  </Button>
                ) : null}
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

export function StudioEditor() {
  const [curriculum, setCurriculum] = useState<Record<string, unknown>[]>([]);
  const [entryId, setEntryId] = useState<number | "">("");
  const [title, setTitle] = useState("");
  const [age, setAge] = useState("4-6");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [pageText, setPageText] = useState("");
  const [objectives, setObjectives] = useState("");
  useEffect(() => {
    void studyApi.curriculum
      .list({ status: "approved" })
      .then((rows) => {
        setCurriculum(rows);
        if (rows[0]) setEntryId(Number(rows[0].id));
      })
      .catch((e) => toast.error(String(e)));
  }, []);
  const save = async () => {
    try {
      const lesson = await studyApi.lessons.create({
        title,
        age_band: age,
        category,
        curriculum_entry_id: entryId || null,
        objectives,
        pages: pageText ? [{ id: "p1", text: pageText }] : [],
      });
      toast.success(`تم إنشاء الدرس #${lesson.id}`);
      window.location.href = `/study/creation/lessons`;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <>
      <PageTitle title="محرر الدروس" description="إنشاء درس من بند منهج معتمد" />
      <div className="panel grid gap-3 md:grid-cols-2">
        <label className="text-sm md:col-span-2">
          بند المنهج المعتمد
          <select
            className="mt-1 w-full rounded-md border px-3 py-2"
            value={entryId}
            onChange={(e) => setEntryId(e.target.value ? Number(e.target.value) : "")}
          >
            <option value="">—</option>
            {curriculum.map((c) => (
              <option key={String(c.id)} value={Number(c.id)}>
                {String(c.lesson_code)} — {String(c.title)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          عنوان الدرس
          <input className="mt-1 w-full rounded-md border px-3 py-2" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="text-sm">
          الفئة
          <select className="mt-1 w-full rounded-md border px-3 py-2" value={age} onChange={(e) => setAge(e.target.value)}>
            {AGE_BANDS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          التصنيف
          <select className="mt-1 w-full rounded-md border px-3 py-2" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm md:col-span-2">
          الأهداف
          <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={2} value={objectives} onChange={(e) => setObjectives(e.target.value)} />
        </label>
        <label className="text-sm md:col-span-2">
          نص الصفحة
          <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={4} value={pageText} onChange={(e) => setPageText(e.target.value)} />
        </label>
        <Button disabled={!title.trim() || !entryId} onClick={() => void save()}>
          حفظ المسودة
        </Button>
      </div>
    </>
  );
}

export function StudioTemplates() {
  const [guide, setGuide] = useState(false);
  return (
    <>
      <PageTitle title="قوالب الأنشطة" description="H5P + مكوّنات مدرستي المخصصة">
        <GuideButton onClick={() => setGuide(true)} />
        <Button asChild variant="outline">
          <Link to="/study/h5p-demo">مختبر H5P</Link>
        </Button>
      </PageTitle>
      <div className="panel grid gap-2 text-sm">
        <a className="underline" href="/h5p-content/sample-true-false/h5p.json" target="_blank" rel="noreferrer">
          sample-true-false
        </a>
        <a className="underline" href="/h5p-content/sample-blanks/h5p.json" target="_blank" rel="noreferrer">
          sample-blanks
        </a>
        <a className="underline" href="/h5p-content/sample-drag-text/h5p.json" target="_blank" rel="noreferrer">
          sample-drag-text
        </a>
        <a className="underline" href="/h5p-content/sample-matching/h5p.json" target="_blank" rel="noreferrer">
          sample-matching
        </a>
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="قوالب الأنشطة" description="تغطية H5P والمخصص">
        <p>
          عينات H5P المضمّنة مع المكتبات: صح/خطأ، تعبئة فراغات، سحب كلمات، مطابقة. الأنواع غير المدعومة تُنفَّذ
          كمخصّصة لاحقاً.
        </p>
      </GuideDrawer>
    </>
  );
}

export function StudioMedia() {
  const [pkgs, setPkgs] = useState<Record<string, unknown>[]>([]);
  const load = () => void studyApi.h5p.list().then(setPkgs).catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <PageTitle title="الشخصيات والوسائط" description="رفع صور وحزم H5P وحفظها باستمرار" />
      <div className="panel space-y-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
          <Upload size={16} /> رفع حزمة H5P
          <input
            type="file"
            accept=".h5p,.zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              void studyApi.h5p
                .upload(f)
                .then(() => {
                  toast.success("تم رفع H5P");
                  load();
                })
                .catch((err) => toast.error(String(err)));
            }}
          />
        </label>
        <ul className="space-y-2 text-sm">
          {pkgs.map((p) => (
            <li key={String(p.id)} className="rounded-lg border p-2">
              {String(p.title)} — <span dir="ltr">{String(p.url)}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function StudioQuality() {
  const [text, setText] = useState("");
  const [matches, setMatches] = useState<Record<string, unknown>[]>([]);
  return (
    <>
      <PageTitle title="الجودة والمراجعة" description="فحص التكرار الدلالي جنباً إلى جنب" />
      <div className="panel space-y-3">
        <textarea className="w-full rounded-md border px-3 py-2" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="الصق عنواناً أو هدفاً أو سؤالاً…" />
        <Button
          onClick={() =>
            void studyApi.duplicates
              .check(text)
              .then((r) => {
                setMatches(r.matches || []);
                toast.success(r.has_duplicates ? "وُجدت مطابقات" : "لا تكرار فوق العتبة");
              })
              .catch((e) => toast.error(String(e)))
          }
        >
          <ClipboardCheck /> فحص التكرار
        </Button>
        <div className="grid gap-2 md:grid-cols-2">
          {matches.map((m) => (
            <div key={String(m.id)} className="rounded-xl border p-3 text-sm">
              <div className="font-semibold">
                تشابه {String(m.similarity)} {m.fingerprint_match ? "· بصمة" : "· دلالي"}
              </div>
              <p className="mt-1 text-muted-foreground">{String(m.text)}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function StudioPublishing() {
  const [guide, setGuide] = useState(false);
  return (
    <>
      <PageTitle title="النشر والإصدارات" description="مسودة → مراجعة → اعتماد → نشر">
        <GuideButton onClick={() => setGuide(true)} />
      </PageTitle>
      <div className="panel">
        <Button asChild>
          <Link to="/study/creation/lessons">إدارة المكتبة</Link>
        </Button>
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="النشر والإصدارات">
        <p>النشر يتطلب اعتماداً بشرياً. تحديث الدرس ينشئ إصداراً جديداً ولا يستبدل نتائج الطلاب التاريخية.</p>
      </GuideDrawer>
    </>
  );
}

export function StudioSchools() {
  const [guide, setGuide] = useState(false);
  return (
    <>
      <PageTitle title="المدارس والتوزيع" description="اشتراك سنوي اختياري — مخفي عن المدارس حالياً">
        <GuideButton onClick={() => setGuide(true)} />
      </PageTitle>
      <div className="panel text-sm text-muted-foreground">التوزيع للمدارس مغلق حتى الموافقة الصريحة.</div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="المدارس والتوزيع">
        <p>
          أسطح المدارس والطلاب مغلقة (`STUDY_SCHOOL_SURFACES_ENABLED=false`). خيار الاشتراك `interactive_learning`
          جاهز في كتالوج الباقات للإدارة فقط.
        </p>
      </GuideDrawer>
    </>
  );
}

export function StudioProviders() {
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [deepseekKey, setDeepseekKey] = useState("");
  const [recraftKey, setRecraftKey] = useState("");
  const load = () => void studyApi.providers.settings().then(setSettings).catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  const deepseek = (settings?.deepseek || {}) as Record<string, unknown>;
  const recraft = (settings?.recraft || {}) as Record<string, unknown>;
  return (
    <>
      <PageTitle title="إعدادات الذكاء الاصطناعي" description="المفاتيح تُحفظ في الخادم فقط" />
      <div className="grid gap-4 md:grid-cols-2">
        <section className="panel space-y-3">
          <h2 className="font-bold">DeepSeek</h2>
          <p className="text-xs text-muted-foreground">المفتاح الحالي: {String(deepseek.api_key_masked || "غير مضبوط")}</p>
          <input className="w-full rounded-md border px-3 py-2 text-sm" type="password" placeholder="API key" value={deepseekKey} onChange={(e) => setDeepseekKey(e.target.value)} />
          <div className="flex gap-2">
            <Button
              onClick={() =>
                void studyApi.providers
                  .save({ deepseek_api_key: deepseekKey })
                  .then(() => {
                    toast.success("حُفظ");
                    setDeepseekKey("");
                    load();
                  })
                  .catch((e) => toast.error(String(e)))
              }
            >
              حفظ
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void studyApi.providers
                  .testDeepseek()
                  .then((r) => toast[r.ok ? "success" : "error"](JSON.stringify(r)))
                  .catch((e) => toast.error(String(e)))
              }
            >
              اختبار الاتصال
            </Button>
          </div>
        </section>
        <section className="panel space-y-3">
          <h2 className="font-bold">Recraft</h2>
          <p className="text-xs text-muted-foreground">المفتاح الحالي: {String(recraft.api_key_masked || "غير مضبوط")}</p>
          <input className="w-full rounded-md border px-3 py-2 text-sm" type="password" placeholder="API key" value={recraftKey} onChange={(e) => setRecraftKey(e.target.value)} />
          <div className="flex gap-2">
            <Button
              onClick={() =>
                void studyApi.providers
                  .save({ recraft_api_key: recraftKey })
                  .then(() => {
                    toast.success("حُفظ");
                    setRecraftKey("");
                    load();
                  })
                  .catch((e) => toast.error(String(e)))
              }
            >
              حفظ
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void studyApi.providers
                  .testRecraft()
                  .then((r) => toast[r.ok ? "success" : "error"](JSON.stringify(r)))
                  .catch((e) => toast.error(String(e)))
              }
            >
              اختبار الاتصال
            </Button>
          </div>
        </section>
      </div>
      <div className="notice mt-4">
        <AlertCircle size={18} />
        <span>التوليد المدفوع: {settings?.paid_generation_enabled ? "مفعّل" : "متوقف"} — لن يُشغَّل حتى تعتمد الميزانية.</span>
      </div>
    </>
  );
}

export function StudioCosts() {
  const [usage, setUsage] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    void studyApi.providers.usage().then(setUsage).catch((e) => toast.error(String(e)));
  }, []);
  const rows = (usage?.rows as Record<string, unknown>[]) || [];
  return (
    <>
      <PageTitle title="التكاليف والاستخدام" description="تتبع فعلي بعد تفعيل التوليد" />
      <div className="stats mb-4">
        <div className="stat-card">
          <div className="stat-top">
            <span>الإنفاق</span>
            <div className="icon-tile">
              <CircleCheck size={19} />
            </div>
          </div>
          <div className="stat-value">${Number(usage?.total_cost_usd || 0).toFixed(4)}</div>
          <div className="stat-bottom">الميزانية: ${Number(usage?.budget_usd || 0).toFixed(2)}</div>
        </div>
      </div>
      <div className="panel text-sm">
        {!rows.length ? <p className="text-muted-foreground">لا استخدام بعد — متوقع قبل اعتماد الميزانية.</p> : null}
        {rows.map((r) => (
          <div key={String(r.id)} className="border-b py-2">
            {String(r.provider)} · {String(r.operation)} · ${Number(r.cost_usd || 0).toFixed(4)}
          </div>
        ))}
      </div>
    </>
  );
}

export function StudioSettings() {
  return (
    <>
      <PageTitle title="إعدادات النظام" description="أعلام الوحدة (خادم)" />
      <div className="panel space-y-3 text-sm">
        <div className="flex items-center justify-between rounded-xl border px-3 py-2">
          <span>وحدة التعلم مفعّلة للاختبار</span>
          <Switch checked disabled />
        </div>
        <p className="text-muted-foreground">تُضبط الأعلام عبر متغيرات البيئة على الخادم: STUDY_MODULE_ENABLED، STUDY_TEST_ACCOUNT_EMAILS، STUDY_PAID_GENERATION_ENABLED، STUDY_SCHOOL_SURFACES_ENABLED.</p>
      </div>
    </>
  );
}
