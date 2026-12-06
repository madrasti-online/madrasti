import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  Archive,
  BookOpen,
  Check,
  CircleCheck,
  ClipboardCheck,
  Eye,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { GenerationWizard } from "@/components/study/GenerationWizard";
import { AssetPicker } from "@/components/study/AssetLibraryPages";
import { StudioLessonFlow } from "@/components/study/StudioLessonFlow";
import { studyApi } from "@/lib/study-api";
import {
  LIBRARY_CATEGORIES,
  categoryTitleStyle,
  lessonCoverUrl,
  resolveLibraryCategoryId,
} from "@/lib/category-covers";
import { CategoryStrip } from "@/components/study/CategoryStrip";

const AGE_BANDS = ["4-6", "7-9", "10-12", "13-16"];
const CATEGORIES = LIBRARY_CATEGORIES.map((c) => c.label);

export function PageTitle({
  title,
  description,
  children,
  extra,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <div className="section-title mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {extra}
        {children}
      </div>
    </div>
  );
}

export function StudioDashboard() {
  const [lessons, setLessons] = useState<Record<string, unknown>[]>([]);
  const [curriculum, setCurriculum] = useState<Record<string, unknown>[]>([]);
  const [monitor, setMonitor] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    void Promise.all([studyApi.lessons.list(), studyApi.curriculum.list(), studyApi.admin.monitoring().catch(() => null)])
      .then(([l, c, m]) => {
        setLessons(l);
        setCurriculum(c);
        setMonitor(m);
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
          {
            label: "اشتراكات نشطة",
            value: Number(monitor?.subscriptions_active ?? 0),
            note: `منتهية: ${Number(monitor?.subscriptions_expired ?? 0)}`,
          },
          {
            label: "واجبات تفاعلية",
            value: Number(monitor?.interactive_assignments ?? 0),
            note: `ألعاب تالفة: ${Number(monitor?.broken_h5p_activities ?? 0)}`,
          },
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

function isTechDemoLesson(l: Record<string, unknown>) {
  const slug = String(l.slug || "").toLowerCase();
  const title = String(l.title || "");
  return slug.includes("h5p") || slug.includes("demo") || title.includes("مختبر");
}

export function StudioLessons() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [distBusyId, setDistBusyId] = useState<number | null>(null);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [ageBand, setAgeBand] = useState("");
  const [status, setStatus] = useState("");
  const [hasCover, setHasCover] = useState<"all" | "yes" | "no">("all");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const load = () => void studyApi.lessons.list().then(setRows).catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  const statusLabel: Record<string, string> = {
    draft: "مسودة",
    review: "مراجعة",
    approved: "معتمد",
    published: "منشور",
    archived: "مؤرشف",
  };
  const setDistributed = async (l: Record<string, unknown>, next: boolean) => {
    const id = Number(l.id);
    if (!id || distBusyId === id) return;
    const prev = Boolean(l.school_distributed);
    setDistBusyId(id);
    setRows((list) => list.map((r) => (Number(r.id) === id ? { ...r, school_distributed: next } : r)));
    try {
      await studyApi.lessons.patch(id, { school_distributed: next });
      toast.success(next ? "وُزِّع على مكتبة المدارس (المعلمون)" : "أُزيل من مكتبة المدارس");
    } catch (e) {
      setRows((list) => list.map((r) => (Number(r.id) === id ? { ...r, school_distributed: prev } : r)));
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDistBusyId(null);
    }
  };
  const baseStories = rows.filter((l) => !isTechDemoLesson(l));
  const stories = baseStories.filter((l) => {
    if (category && String(l.category || "") !== category) return false;
    if (ageBand && String(l.age_band || "") !== ageBand) return false;
    if (status && String(l.status || "") !== status) return false;
    if (hasCover === "yes" && !String(l.cover_url || "").trim()) return false;
    if (hasCover === "no" && String(l.cover_url || "").trim()) return false;
    const needle = q.trim();
    if (needle) {
      const hay = `${l.title || ""} ${l.external_id || ""} ${l.category || ""} ${l.slug || ""}`.toLowerCase();
      if (!hay.includes(needle.toLowerCase())) return false;
    }
    return true;
  });
  const demos = rows.filter((l) => isTechDemoLesson(l));
  const visibleIds = stories.map((l) => Number(l.id)).filter(Boolean);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
  const toggleSelect = (id: number, on: boolean) => {
    setSelectedIds((prev) => (on ? Array.from(new Set([...prev, id])) : prev.filter((x) => x !== id)));
  };
  const toggleSelectAll = (on: boolean) => {
    if (!on) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
      return;
    }
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };
  const bulkSetStatus = async (next: "review" | "published") => {
    const targets = stories.filter((l) => selectedIds.includes(Number(l.id)));
    const eligible =
      next === "review"
        ? targets.filter((l) => String(l.status) === "draft")
        : targets.filter((l) => String(l.status) === "approved");
    if (!eligible.length) {
      toast.message(next === "review" ? "لا مسودات محددة لإرسالها للمراجعة" : "لا دروس معتمدة محددة للنشر");
      return;
    }
    setBulkBusy(true);
    let ok = 0;
    try {
      for (const l of eligible) {
        await studyApi.lessons.setStatus(Number(l.id), next);
        ok += 1;
      }
      toast.success(
        next === "review" ? `أُرسل ${ok} درس للمراجعة` : `نُشر ${ok} درس`,
      );
      setSelectedIds([]);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      load();
    } finally {
      setBulkBusy(false);
    }
  };
  /** Faceted counts: respect other active filters so "10-12 (15)" means 15 inside the selected category, not globally. */
  const matchesOtherFilters = (
    l: Record<string, unknown>,
    except: "category" | "age_band" | "status" | "cover" | null,
  ) => {
    if (except !== "category" && category && String(l.category || "") !== category) return false;
    if (except !== "age_band" && ageBand && String(l.age_band || "") !== ageBand) return false;
    if (except !== "status" && status && String(l.status || "") !== status) return false;
    if (except !== "cover") {
      if (hasCover === "yes" && !String(l.cover_url || "").trim()) return false;
      if (hasCover === "no" && String(l.cover_url || "").trim()) return false;
    }
    const needle = q.trim();
    if (needle) {
      const hay = `${l.title || ""} ${l.external_id || ""} ${l.category || ""} ${l.slug || ""}`.toLowerCase();
      if (!hay.includes(needle.toLowerCase())) return false;
    }
    return true;
  };
  const countBy = (key: "category" | "age_band" | "status", value: string) =>
    baseStories.filter((l) => matchesOtherFilters(l, key) && String(l[key] || "") === value).length;
  const categories = Array.from(
    new Set(baseStories.map((l) => String(l.category || "").trim()).filter(Boolean)),
  ).sort();
  const scopedForCover = baseStories.filter((l) => matchesOtherFilters(l, "cover"));
  const coverYes = scopedForCover.filter((l) => String(l.cover_url || "").trim()).length;
  const coverNo = scopedForCover.length - coverYes;
  const renderLessonCard = (l: Record<string, unknown>) => {
    const cover = lessonCoverUrl(l);
    const hasOwnCover = Boolean(String(l.cover_url || "").trim());
    const id = Number(l.id);
    const st = String(l.status || "draft");
    const selected = selectedIds.includes(id);
    const statusClass =
      st === "review" ? "is-review" : st === "published" ? "is-published" : st === "approved" ? "is-approved" : "";
    return (
      <article
        className={`book ${statusClass} ${selected ? "is-selected" : ""}`.trim()}
        key={String(l.id)}
      >
        <div className={`cover ${hasOwnCover ? "" : "cover-category"}`.trim()}>
          <img src={cover} alt={String(l.title || l.category || "")} loading="lazy" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="book-title-block" style={categoryTitleStyle(String(l.category || ""))}>
            <h3 title={String(l.title)}>{String(l.title)}</h3>
          </div>
          <div className="book-info">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-xs font-semibold">
                تحديد
                <Switch checked={selected} onCheckedChange={(v) => toggleSelect(id, v)} />
              </label>
              <span className={`book-status-chip is-${st}`}>
                {statusLabel[st] || st}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {String(l.external_id || "") ? `${String(l.external_id)} · ` : ""}
              {String(l.category || "—")}
            </p>
            <div className="mb-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span>الفئة العمرية: {String(l.age_band || "—")}</span>
              <span>صفحات: {Number(l.page_count || 0)}</span>
              <span>ألعاب: {Number(l.activity_count || 0)}</span>
              <span>{l.estimated_minutes ? `${l.estimated_minutes} د` : "مدة —"}</span>
            </div>
            <div className="book-footer book-footer-icons">
              <Button size="icon" variant="outline" className="h-8 w-8" asChild>
                <a href={`/study/creation/editor?lesson=${l.id}`} title="تعديل" aria-label="تعديل">
                  <Pencil />
                </a>
              </Button>
              <Button size="icon" variant="outline" className="h-8 w-8" asChild>
                <a href={`/study/lesson/${l.id}?preview=1`} title="معاينة" aria-label="معاينة">
                  <Eye />
                </a>
              </Button>
              {l.status === "approved" ? (
                <Button
                  size="icon"
                  className="h-8 w-8"
                  title="نشر"
                  aria-label="نشر"
                  onClick={() =>
                    void studyApi.lessons
                      .setStatus(Number(l.id), "published")
                      .then(() => {
                        toast.success("نُشر الدرس كاملاً");
                        load();
                      })
                      .catch((e) => toast.error(String(e)))
                  }
                >
                  <Upload />
                </Button>
              ) : null}
              {l.status === "draft" ? (
                <Button
                  size="icon"
                  variant="outline"
                  className="h-8 w-8"
                  title="إرسال للمراجعة"
                  aria-label="إرسال للمراجعة"
                  onClick={() =>
                    void studyApi.lessons
                      .setStatus(Number(l.id), "review")
                      .then(() => {
                        toast.success("أُرسل للمراجعة");
                        load();
                      })
                      .catch((e) => toast.error(String(e)))
                  }
                >
                  <Send />
                </Button>
              ) : null}
              {l.status === "review" ? (
                <Button
                  size="icon"
                  variant="outline"
                  className="h-8 w-8"
                  title="اعتماد"
                  aria-label="اعتماد"
                  onClick={() =>
                    void studyApi.lessons
                      .setStatus(Number(l.id), "approved")
                      .then(load)
                      .catch((e) => toast.error(String(e)))
                  }
                >
                  <CircleCheck />
                </Button>
              ) : null}
              {l.status === "published" ? (
                <>
                  <label
                    className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs whitespace-nowrap"
                    title="توزيع للمدارس"
                  >
                    <span className="sr-only">
                      {Boolean(l.school_distributed) ? "موزّع للمدارس" : "توزيع للمدارس"}
                    </span>
                    <Switch
                      checked={Boolean(l.school_distributed)}
                      disabled={distBusyId === Number(l.id)}
                      onCheckedChange={(v) => void setDistributed(l, v)}
                    />
                  </label>
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8"
                    title="إيقاف النشر"
                    aria-label="إيقاف النشر"
                    onClick={() =>
                      void studyApi.lessons
                        .setStatus(Number(l.id), "archived")
                        .then(load)
                        .catch((e) => toast.error(String(e)))
                    }
                  >
                    <Archive />
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </article>
    );
  };
  return (
    <>
      <PageTitle title="مكتبة الدروس" description="درس واحد = قصة كاملة + ألعاب مرتبطة">
        <Button asChild>
          <Link to="/study/creation/editor">محرر الدروس</Link>
        </Button>
      </PageTitle>

      <CategoryStrip
        active={category}
        onChange={setCategory}
        allCount={baseStories.length}
        counts={Object.fromEntries(categories.map((c) => [c, countBy("category", c)]))}
      />

      <div className="filterbar panel mb-5" dir="rtl">
        <input
          className="min-w-[180px] flex-1"
          placeholder="بحث بالعنوان أو MAD-AR…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">كل الأقسام ({baseStories.filter((l) => matchesOtherFilters(l, "category")).length})</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c} ({countBy("category", c)})
            </option>
          ))}
        </select>
        <select value={ageBand} onChange={(e) => setAgeBand(e.target.value)}>
          <option value="">كل الأعمار ({baseStories.filter((l) => matchesOtherFilters(l, "age_band")).length})</option>
          {AGE_BANDS.map((a) => (
            <option key={a} value={a}>
              {a} ({countBy("age_band", a)})
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات ({baseStories.filter((l) => matchesOtherFilters(l, "status")).length})</option>
          {Object.entries(statusLabel).map(([k, v]) => (
            <option key={k} value={k}>
              {v} ({countBy("status", k)})
            </option>
          ))}
        </select>
        <select value={hasCover} onChange={(e) => setHasCover(e.target.value as "all" | "yes" | "no")}>
          <option value="all">الغلاف: الكل ({scopedForCover.length})</option>
          <option value="yes">مع صورة ({coverYes})</option>
          <option value="no">بدون صورة ({coverNo})</option>
        </select>
        <div className="ms-auto flex items-center gap-1">
          <Button
            size="sm"
            variant={view === "grid" ? "default" : "outline"}
            onClick={() => setView("grid")}
            title="شبكة"
          >
            <LayoutGrid className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant={view === "list" ? "default" : "outline"}
            onClick={() => setView("list")}
            title="قائمة"
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
        <span className="text-xs text-muted-foreground whitespace-nowrap">{stories.length} درس</span>
      </div>

      <div className="library-bulkbar" dir="rtl">
        <div className="library-bulkbar-row">
          <span className="library-bulkbar-label">اختيار</span>
          <label className="flex items-center gap-2 text-sm font-semibold">
            تحديد الكل ({visibleIds.length})
            <Switch checked={allVisibleSelected} onCheckedChange={(v) => toggleSelectAll(v)} />
          </label>
          <span className="library-bulkbar-count">محدد الآن: {selectedIds.length}</span>
        </div>
        <div className="library-bulkbar-row">
          <span className="library-bulkbar-label">إجراءات</span>
          <div className="library-bulkbar-actions">
            <Button
              size="sm"
              variant="outline"
              className="library-bulk-btn is-review-action"
              disabled={bulkBusy || !selectedIds.length}
              onClick={() => void bulkSetStatus("review")}
            >
              إرسال للمراجعة
            </Button>
            <span className="library-bulkbar-divider" aria-hidden />
            <Button
              size="sm"
              variant="outline"
              className="library-bulk-btn is-publish-action"
              disabled={bulkBusy || !selectedIds.length}
              onClick={() => void bulkSetStatus("published")}
            >
              نشر المعتمد فقط
            </Button>
          </div>
        </div>
        <div className="library-bulkbar-row">
          <span className="library-bulkbar-label">فلتر الحالة</span>
          <div className="library-legend" role="group" aria-label="فلتر الحالة">
            <button
              type="button"
              className={`library-legend-item is-all ${status === "" ? "is-active" : ""}`}
              onClick={() => setStatus("")}
            >
              عرض الكل ({baseStories.filter((l) => matchesOtherFilters(l, "status")).length})
            </button>
            <button
              type="button"
              className={`library-legend-item is-draft ${status === "draft" ? "is-active" : ""}`}
              onClick={() => setStatus("draft")}
            >
              <i /> مسودة ({countBy("status", "draft")})
            </button>
            <button
              type="button"
              className={`library-legend-item is-review ${status === "review" ? "is-active" : ""}`}
              onClick={() => setStatus("review")}
            >
              <i className="lg-review" /> قيد المراجعة ({countBy("status", "review")})
            </button>
            <button
              type="button"
              className={`library-legend-item is-published ${status === "published" ? "is-active" : ""}`}
              onClick={() => setStatus("published")}
            >
              <i className="lg-published" /> منشور أونلاين ({countBy("status", "published")})
            </button>
          </div>
        </div>
      </div>

      <div className={`library-grid ${view === "list" ? "is-list" : ""}`}>
        {stories.map((l) => renderLessonCard(l))}
      </div>
      {!stories.length ? <p className="text-sm text-muted-foreground mt-3">لا دروس مطابقة للفلاتر.</p> : null}
      {demos.length ? (
        <div className="mt-8 space-y-3">
          <h2 className="text-lg font-bold">تجارب تقنية (ليست دروساً قصصية)</h2>
          <div className={`library-grid ${view === "list" ? "is-list" : ""}`}>
            {demos.map((l) => (
              <article className="book" key={`demo-${String(l.id)}`}>
                <div className="book-title-block">
                  <h3 title={String(l.title)}>{String(l.title)}</h3>
                </div>
                <div className="book-info">
                  <p className="text-xs text-muted-foreground">مختبر / عينة — منفصل عن مكتبة القصص</p>
                  <div className="book-footer">
                    <Button size="sm" variant="outline" asChild>
                      <a href={`/study/lesson/${l.id}?preview=1`}>فتح</a>
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}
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
  const [pickedAsset, setPickedAsset] = useState<Record<string, unknown> | null>(null);
  const [showCreate, setShowCreate] = useState(false);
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
      window.location.href = `/study/creation/editor?lesson=${lesson.id}`;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <>
      <PageTitle title="محرر الدروس الموحد" description="إدارة الصفحات والألعاب المرتبطة في درس واحد">
        <Button variant="outline" onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? "إخفاء الإنشاء" : "إنشاء درس جديد"}
        </Button>
      </PageTitle>
      <StudioLessonFlow />
      {showCreate ? (
        <div className="panel mt-4 grid gap-3 md:grid-cols-2">
          <h2 className="md:col-span-2 font-bold">إنشاء درس من بند منهج معتمد</h2>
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
          <div className="md:col-span-2 space-y-2">
            <div className="text-sm font-medium">إدراج أيقونة من المكتبة</div>
            <AssetPicker
              onPick={(a) => {
                setPickedAsset(a);
                toast.success(`تم اختيار: ${String(a.name_ar)}`);
              }}
            />
            {pickedAsset ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={String(pickedAsset.public_url)} alt="" className="h-10 w-10 object-contain" />
                {String(pickedAsset.name_ar)} · {String(pickedAsset.asset_uid)}
              </div>
            ) : null}
          </div>
          <Button disabled={!title.trim() || !entryId} onClick={() => void save()}>
            حفظ المسودة
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function StudioTemplates() {
  const [guide, setGuide] = useState(false);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [busy, setBusy] = useState(false);
  const load = () =>
    void studyApi.templates
      .list()
      .then(setRows)
      .catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  const seed = async () => {
    setBusy(true);
    try {
      const r = await studyApi.templates.seed();
      toast.success(`القوالب: +${r.created} · تحديث ${r.updated}`);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const importPack = async () => {
    setBusy(true);
    try {
      const r = await studyApi.import.templateSeed();
      toast.success(`استيراد: ${(r.imported as unknown[])?.length || 0} دروس · تخطي ${(r.skipped as unknown[])?.length || 0}`);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const statusLabel: Record<string, string> = { active: "نشط", disabled: "معطّل", archived: "مؤرشف" };
  return (
    <>
      <PageTitle title="قوالب الألعاب" description="سجل القوالب الدائم — المحتوى منفصل عن التنفيذ">
        <GuideButton onClick={() => setGuide(true)} />
        <Button variant="outline" disabled={busy} onClick={() => void seed()}>
          مزامنة القوالب
        </Button>
        <Button disabled={busy} onClick={() => void importPack()}>
          استيراد الحزمة المرجعية
        </Button>
      </PageTitle>
      <div className="panel grid gap-3 md:grid-cols-2 text-sm">
        {rows.map((t) => (
          <div key={String(t.template_uid)} className="rounded-xl border p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold">{String(t.title_ar)}</div>
                <div className="text-xs text-muted-foreground">
                  {String(t.template_uid)} · {String(t.activity_type)} · {String(t.grading)}
                </div>
              </div>
              <span className="text-xs rounded-full border px-2 py-0.5">{statusLabel[String(t.status)] || String(t.status)}</span>
            </div>
            <p className="text-xs text-muted-foreground">{String(t.description_ar || "")}</p>
            <div className="text-[11px] text-muted-foreground">
              {String(t.category)} · v{String(t.version)} · {Array.isArray(t.requirements) && t.requirements.length ? `متطلبات: ${(t.requirements as string[]).join("، ")}` : "بدون وسائط إلزامية"}
            </div>
            <div className="flex gap-2">
              {String(t.status) !== "archived" ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void studyApi.templates
                      .patch(String(t.template_uid), {
                        status: String(t.status) === "disabled" ? "active" : "disabled",
                      })
                      .then(load)
                      .catch((e) => toast.error(String(e)))
                  }
                >
                  {String(t.status) === "disabled" ? "تفعيل" : "تعطيل"}
                </Button>
              ) : null}
            </div>
          </div>
        ))}
        {!rows.length ? <p className="text-sm text-muted-foreground md:col-span-2">لا قوالب بعد — اضغط مزامنة القوالب.</p> : null}
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="قوالب الألعاب" description="السجل الدائم">
        <p>
          عشرون قالباً قابلاً لإعادة الاستخدام. DeepSeek يولّد بيانات منظمة لهذه القوالب فقط، وليس شيفرة ألعاب جديدة.
          أنشطة الصوت/الفيديو تبقى معطّلة حتى اعتماد الوسائط. Deepgram يُستخدم للنسخ النصي فقط وليس لتقييم النطق الصوتي.
        </p>
      </GuideDrawer>
    </>
  );
}

export function StudioVisualTeaching() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [roles, setRoles] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const load = () => {
    void studyApi.visualTemplates.list().then(setRows).catch((e) => toast.error(String(e)));
    void studyApi.grammarRoles().then(setRoles).catch(() => null);
  };
  useEffect(() => {
    load();
  }, []);
  const grammar = (roles?.grammar || {}) as Record<string, { label?: string; color?: string }>;
  return (
    <>
      <PageTitle title="قوالب الشرح المرئي" description="قوالب دائمة للتعريفات والأمثلة والإعراب — منفصلة عن قوالب الألعاب">
        <GuideButton onClick={() => setGuide(true)} />
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void studyApi.visualTemplates
              .seed()
              .then((r) => {
                toast.success(`قوالب: +${r.created} · تحديث ${r.updated}`);
                load();
              })
              .catch((e) => toast.error(String(e)))
              .finally(() => setBusy(false));
          }}
        >
          مزامنة القوالب
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void studyApi.import
              .visualTeaching()
              .then((r) => {
                const n = (r.imported as unknown[])?.length || 0;
                toast.success(n ? `تم استيراد ${n} مسودة` : "موجود مسبقاً — بدون تكرار");
                load();
              })
              .catch((e) => toast.error(String(e)))
              .finally(() => setBusy(false));
          }}
        >
          استيراد الأمثلة الثمانية
        </Button>
      </PageTitle>
      <div className="panel mb-4">
        <h3 className="font-bold mb-2">ألوان النحو المركزية</h3>
        <div className="flex flex-wrap gap-3 text-sm">
          {Object.entries(grammar).map(([id, meta]) => (
            <span key={id} className="inline-flex items-center gap-2 rounded-full border px-3 py-1">
              <span className="inline-block h-3 w-3 rounded-full" style={{ background: String(meta.color) }} />
              {String(meta.label || id)}
            </span>
          ))}
          {!Object.keys(grammar).length ? <span className="text-muted-foreground">حمّل الألوان من الخادم…</span> : null}
        </div>
      </div>
      <div className="panel grid gap-3 md:grid-cols-2 text-sm">
        {rows.map((t) => (
          <div key={String(t.template_uid)} className="rounded-xl border p-3 space-y-1">
            <div className="font-semibold">{String(t.title_ar)}</div>
            <div className="text-xs text-muted-foreground">
              {String(t.template_uid)} · {String(t.category)} · v{String(t.version)}
            </div>
            <p className="text-xs text-muted-foreground">{String(t.description_ar || "")}</p>
          </div>
        ))}
        {!rows.length ? <p className="text-muted-foreground md:col-span-2">لا قوالب بعد — اضغط مزامنة.</p> : null}
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="الشرح المرئي">
        <p>
          DeepSeek يولّد بيانات منظمة (تعريفات، أمثلة، أدوار نحوية) فقط. القالب الدائم يعرض البطاقات والألوان. لا يُستنتج الدور النحوي من النص.
          الصور إلزامية للقوالب المصوّرة — لا نشر صامت بدون صورة.
        </p>
      </GuideDrawer>
    </>
  );
}

export function StudioVocabulary() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [q, setQ] = useState("");
  const [word, setWord] = useState("");
  const [meaning, setMeaning] = useState("");
  const load = () =>
    void studyApi.vocabulary
      .list({ q: q || undefined })
      .then(setRows)
      .catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <PageTitle title="مكتبة المفردات" description="إدخالات دائمة قابلة لإعادة الاستخدام عبر الدروس" />
      <div className="panel mb-4 grid gap-3 md:grid-cols-3">
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="بحث" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button variant="outline" onClick={load}>
          بحث
        </Button>
      </div>
      <div className="panel mb-4 grid gap-3 md:grid-cols-3">
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="الكلمة" value={word} onChange={(e) => setWord(e.target.value)} />
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="المعنى" value={meaning} onChange={(e) => setMeaning(e.target.value)} />
        <Button
          disabled={!word.trim()}
          onClick={() =>
            void studyApi.vocabulary
              .create({ word, word_vocalised: word, meaning_ar: meaning, status: "draft" })
              .then(() => {
                toast.success("أُضيفت المفردة");
                setWord("");
                setMeaning("");
                load();
              })
              .catch((e) => toast.error(String(e)))
          }
        >
          إضافة مسودة
        </Button>
      </div>
      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-muted-foreground">
              <th className="p-2 text-start">الكلمة</th>
              <th className="p-2 text-start">المعنى</th>
              <th className="p-2 text-start">العمر</th>
              <th className="p-2 text-start">الحالة</th>
              <th className="p-2 text-start">إجراء</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="border-b">
                <td className="p-2 font-semibold">{String(r.word_vocalised || r.word)}</td>
                <td className="p-2">{String(r.meaning_ar || "—")}</td>
                <td className="p-2">{String(r.age_band || "—")}</td>
                <td className="p-2">{String(r.status)}</td>
                <td className="p-2">
                  {r.status !== "approved" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void studyApi.vocabulary
                          .setStatus(Number(r.id), "approved")
                          .then(load)
                          .catch((e) => toast.error(String(e)))
                      }
                    >
                      اعتماد
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void studyApi.vocabulary
                          .setStatus(Number(r.id), "archived")
                          .then(load)
                          .catch((e) => toast.error(String(e)))
                      }
                    >
                      أرشفة
                    </Button>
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

export function StudioMedia() {
  const [pkgs, setPkgs] = useState<Record<string, unknown>[]>([]);
  const load = () => void studyApi.h5p.list().then(setPkgs).catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <PageTitle title="الشخصيات والوسائط" description="استخدم القوائم الفرعية: الأيقونات، الشخصيات، الصور، الأصوات" />
      <div className="panel space-y-3">
        <p className="text-sm text-muted-foreground">للاستيراد التقني للألعاب استخدم «استيراد لعبة» أو الإعدادات المتقدمة.</p>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
          <Upload size={16} /> استيراد لعبة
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
                  toast.success("تم استيراد اللعبة");
                  load();
                })
                .catch((err) => toast.error(String(err)));
            }}
          />
        </label>
        <ul className="space-y-2 text-sm">
          {pkgs.map((p) => (
            <li key={String(p.id)} className="rounded-lg border p-2">
              {String(p.title)}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function StudioQuality() {
  const [scanning, setScanning] = useState(false);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [issues, setIssues] = useState<Record<string, unknown>[]>([]);
  const [filters, setFilters] = useState({ severity: "", review_status: "open", category_id: "" });
  const [guide, setGuide] = useState(false);
  const [text, setText] = useState("");
  const [matches, setMatches] = useState<Record<string, unknown>[]>([]);

  const loadIssues = () => {
    void studyApi.quality
      .issues(filters)
      .then((r) => setIssues(r.items || []))
      .catch((e) => toast.error(String(e)));
  };

  const scan = () => {
    setScanning(true);
    void studyApi.quality
      .scan(undefined, true)
      .then((r) => {
        setSummary(r.summary);
        toast.success("فحص الجودة مكتمل");
        loadIssues();
      })
      .catch((e) => toast.error(String(e)))
      .finally(() => setScanning(false));
  };

  const review = (issue_id: number, status: "approved" | "rejected" | "edited", note?: string, edited_text?: string) => {
    void studyApi.quality
      .review(issue_id, { status, note, edited_text })
      .then(() => {
        toast.success("تمت المراجعة");
        loadIssues();
      })
      .catch((e) => toast.error(String(e)));
  };

  useEffect(() => {
    loadIssues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  return (
    <>
      <PageTitle
        title="الجودة والمراجعة"
        description="فحص جودة المحتوى والتكرار الدلالي"
        extra={<GuideButton onClick={() => setGuide(true)} />}
      />

      <div className="panel space-y-4">
        <div className="flex items-center gap-3">
          <Button onClick={scan} disabled={scanning}>
            <ClipboardCheck /> {scanning ? "جارٍ الفحص..." : "فحص كامل"}
          </Button>
          {summary && (
            <div className="text-sm text-muted-foreground">
              {String(summary.lesson_count)} درس • {String(summary.blocking_lessons)} محجوب • {String(summary.clean_lessons)} نظيف
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="text-sm">
            الحالة:
            <select
              className="ml-2 rounded border px-2 py-1"
              value={filters.review_status}
              onChange={(e) => setFilters({ ...filters, review_status: e.target.value })}
            >
              <option value="">الكل</option>
              <option value="open">مفتوحة</option>
              <option value="approved">معتمدة</option>
              <option value="rejected">مرفوضة</option>
              <option value="edited">معدّلة</option>
            </select>
          </label>
          <label className="text-sm">
            الشدّة:
            <select
              className="ml-2 rounded border px-2 py-1"
              value={filters.severity}
              onChange={(e) => setFilters({ ...filters, severity: e.target.value })}
            >
              <option value="">الكل</option>
              <option value="critical">حرجة</option>
              <option value="high">عالية</option>
              <option value="medium">متوسطة</option>
              <option value="low">منخفضة</option>
            </select>
          </label>
        </div>

        <div className="space-y-2">
          {issues.length === 0 ? (
            <p className="text-sm text-muted-foreground">لا توجد مشاكل</p>
          ) : (
            issues.map((iss) => (
              <div key={String(iss.id)} className={`rounded-lg border p-3 ${iss.severity === "critical" ? "border-red-300 bg-red-50" : iss.severity === "high" ? "border-orange-300 bg-orange-50" : "bg-white"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-semibold">{String(iss.issue_code)}</span>
                      <span className="rounded bg-gray-100 px-2 py-0.5 text-xs">{String(iss.severity)}</span>
                      {iss.page_ref && <span className="text-muted-foreground">{String(iss.page_ref)}</span>}
                    </div>
                    <p className="text-sm">{String(iss.message)}</p>
                    {iss.original_text && (
                      <div className="rounded bg-gray-50 p-2 text-xs">
                        <div className="font-semibold">الأصل:</div>
                        {String(iss.original_text).slice(0, 200)}
                      </div>
                    )}
                    {iss.suggested_text && (
                      <div className="rounded bg-green-50 p-2 text-xs">
                        <div className="font-semibold">المقترح:</div>
                        {String(iss.suggested_text).slice(0, 200)}
                      </div>
                    )}
                  </div>
                  {iss.review_status === "open" && (
                    <div className="flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => review(Number(iss.id), "approved")}>
                        اعتماد
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => review(Number(iss.id), "rejected")}>
                        رفض
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="panel mt-4 space-y-3">
        <h3 className="text-lg font-semibold">فحص التكرار الدلالي</h3>
        <textarea className="w-full rounded-md border px-3 py-2" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="الصق عنواناً أو هدفاً أو سؤالاً…" />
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

      <GuideDrawer
        open={guide}
        onClose={() => setGuide(false)}
        title="دليل جودة المحتوى"
        content={
          <div className="space-y-3 text-sm">
            <p>فحص الجودة يكتشف:</p>
            <ul className="list-inside list-disc space-y-1">
              <li>النقطة الأردية (۔) بدل العربية</li>
              <li>بيانات داخلية / أوامر توليد ظاهرة للطالب</li>
              <li>قصص متعددة الجمل دون فواصل أسطر</li>
              <li>أسئلة بلا إجابات صحيحة</li>
              <li>نص البطل يعرض إجابة السؤال</li>
              <li>عدم تطابق نص التسجيل مع النص المعتمد</li>
            </ul>
            <p className="font-semibold">إجراء الفحص:</p>
            <ol className="list-inside list-decimal space-y-1">
              <li>اضغط &quot;فحص كامل&quot; لفحص كل الدروس</li>
              <li>فلتر حسب الشدّة أو الحالة</li>
              <li>راجع كل مشكلة واعتمد أو ارفض</li>
              <li>المشاكل الحرجة/العالية تمنع النشر</li>
            </ol>
          </div>
        }
      />
    </>
  );
}

export function StudioPublishing({ mode = "approved" }: { mode?: "review" | "approved" } = {}) {
  const [guide, setGuide] = useState(false);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [objectivesById, setObjectivesById] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = async () => {
    try {
      const list = await studyApi.lessons.list();
      setRows(list);
      const needDetail = list.filter((l) => l.status === "review" || l.status === "approved");
      const details = await Promise.all(
        needDetail.map(async (l) => {
          const full = await studyApi.lessons.get(Number(l.id));
          const objectives = String((full.version as Record<string, unknown>)?.objectives || "");
          return [Number(l.id), objectives] as const;
        }),
      );
      setObjectivesById(Object.fromEntries(details));
    } catch (e) {
      toast.error(String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const queue = {
    review: rows.filter((l) => l.status === "review"),
    approved: rows.filter((l) => l.status === "approved"),
    published: rows.filter((l) => l.status === "published"),
  };

  const setStatus = async (id: number, status: string, okMsg: string) => {
    setBusyId(id);
    try {
      const objectives = (objectivesById[id] || "").trim();
      if ((status === "approved" || status === "published") && !objectives) {
        toast.error("اكتب الأهداف التعليمية في الحقل ثم اعتمد");
        return;
      }
      if (status === "approved" || status === "published") {
        await studyApi.lessons.patch(id, { objectives });
      }
      await studyApi.lessons.setStatus(id, status);
      toast.success(okMsg);
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("صور الصفحات")) {
        toast.error(msg, {
          duration: 10000,
          action: {
            label: "فتح اكتمال الوسائط",
            onClick: () => {
              window.location.href = "/study/creation/media-completion";
            },
          },
        });
      } else {
        toast.error(msg);
      }
    } finally {
      setBusyId(null);
    }
  };

  const setDistributed = async (l: Record<string, unknown>, next: boolean) => {
    const id = Number(l.id);
    if (!id || busyId === id) return;
    const prev = Boolean(l.school_distributed);
    setBusyId(id);
    setRows((list) => list.map((r) => (Number(r.id) === id ? { ...r, school_distributed: next } : r)));
    try {
      await studyApi.lessons.patch(id, { school_distributed: next });
      toast.success(next ? "وُزِّع على المدارس" : "أُزيل من مكتبة المدارس");
    } catch (e) {
      setRows((list) => list.map((r) => (Number(r.id) === id ? { ...r, school_distributed: prev } : r)));
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  const setApproval = async (
    l: Record<string, unknown>,
    key: "linguistic_approved" | "educational_approved",
    next: boolean,
  ) => {
    const id = Number(l.id);
    if (!id) return;
    const prev = Boolean(l[key]);
    setRows((list) => list.map((r) => (Number(r.id) === id ? { ...r, [key]: next } : r)));
    try {
      await studyApi.library.setApprovals(id, { [key]: next });
      toast.success(next ? "تم تفعيل الموافقة" : "أُلغيت الموافقة");
    } catch (e) {
      setRows((list) => list.map((r) => (Number(r.id) === id ? { ...r, [key]: prev } : r)));
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const bothApproved = (l: Record<string, unknown>) =>
    Boolean(l.linguistic_approved) && Boolean(l.educational_approved);

  const mediaApproved = (l: Record<string, unknown>) => {
    const meta = (l.library_meta || {}) as { review_gates?: { media?: string } };
    return String(meta.review_gates?.media || "") === "approved";
  };

  const setMediaApproval = async (l: Record<string, unknown>, next: boolean) => {
    const id = Number(l.id);
    if (!id) return;
    const withGate = (row: Record<string, unknown>, value: boolean) => {
      const meta = { ...((row.library_meta || {}) as Record<string, unknown>) };
      meta.review_gates = {
        ...((meta.review_gates || {}) as Record<string, unknown>),
        media: value ? "approved" : "pending",
      };
      return { ...row, library_meta: meta };
    };
    const prev = mediaApproved(l);
    setRows((list) => list.map((r) => (Number(r.id) === id ? withGate(r, next) : r)));
    try {
      await studyApi.library.setMediaApproval(id, next);
      toast.success(next ? "تم اعتماد الصور" : "أُلغي اعتماد الصور");
    } catch (e) {
      setRows((list) => list.map((r) => (Number(r.id) === id ? withGate(r, prev) : r)));
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const approvalBlock = (l: Record<string, unknown>) => (
    <div className="mt-3 space-y-2 rounded-md border p-2">
      <label className="flex items-center justify-between gap-2 text-xs font-semibold">
        موافقة لغوية
        <Switch
          checked={Boolean(l.linguistic_approved)}
          onCheckedChange={(v) => void setApproval(l, "linguistic_approved", v)}
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-xs font-semibold">
        موافقة تربوية
        <Switch
          checked={Boolean(l.educational_approved)}
          onCheckedChange={(v) => void setApproval(l, "educational_approved", v)}
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-xs font-semibold">
        الصور معتمدة
        <Switch checked={mediaApproved(l)} onCheckedChange={(v) => void setMediaApproval(l, v)} />
      </label>
      {!bothApproved(l) ? (
        <p className="text-[11px] text-muted-foreground">النشر يحتاج الموافقتين معاً.</p>
      ) : null}
    </div>
  );

  const statusChip: Record<string, string> = {
    review: "قيد المراجعة",
    approved: "معتمد",
    published: "منشور",
  };

  const PublishCard = ({
    l,
    actions,
    showObjectives,
    approvals,
  }: {
    l: Record<string, unknown>;
    actions: React.ReactNode;
    showObjectives?: boolean;
    approvals?: boolean;
  }) => {
    const id = Number(l.id);
    const st = String(l.status || "draft");
    const cover = lessonCoverUrl(l);
    const hasOwnCover = Boolean(String(l.cover_url || "").trim());
    return (
      <article className={`publish-card book is-${st}`}>
        <div className={`cover ${hasOwnCover ? "" : "cover-category"}`.trim()}>
          <img src={cover} alt={String(l.title || "")} loading="lazy" />
        </div>
        <div className="book-title-block" style={categoryTitleStyle(String(l.category || ""))}>
          <h3 title={String(l.title)}>{String(l.title)}</h3>
        </div>
        <div className="book-info">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className={`book-status-chip is-${st}`}>{statusChip[st] || st}</span>
            {Boolean(l.school_distributed) ? (
              <span className="book-status-chip is-published">موزّع</span>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {String(l.external_id || `#${id}`)} · {String(l.category || "—")} · {String(l.age_band || "—")}
          </p>
          {showObjectives ? (
            <label className="mt-3 block text-xs font-semibold">
              الأهداف التعليمية
              <textarea
                className="mt-1 w-full rounded-md border px-2 py-2 text-sm font-normal min-h-[72px]"
                dir="rtl"
                value={objectivesById[id] || ""}
                onChange={(e) => setObjectivesById((m) => ({ ...m, [id]: e.target.value }))}
                placeholder="مثال: أن يميّز الطالب المبتدأ والخبر…"
              />
            </label>
          ) : null}
          {approvals ? approvalBlock(l) : null}
          <div className="book-footer">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const q =
                  st === "review" || st === "approved" || st === "published" ? st : "review";
                const ids = (
                  q === "review" ? queue.review : q === "approved" ? queue.approved : queue.published
                )
                  .map((row) => Number(row.id))
                  .filter(Boolean);
                try {
                  sessionStorage.setItem(
                    "madrasti.publishQueue",
                    JSON.stringify({ queue: q, ids }),
                  );
                } catch {
                  /* ignore */
                }
                window.location.href = `/study/lesson/${id}?preview=1&from=publishing&queue=${q}`;
              }}
            >
              معاينة
            </Button>
            {actions}
          </div>
        </div>
      </article>
    );
  };

  const startQueue = (q: "review" | "approved") => {
    const ids = (q === "review" ? queue.review : queue.approved)
      .map((row) => Number(row.id))
      .filter(Boolean);
    if (!ids.length) return;
    try {
      sessionStorage.setItem("madrasti.publishQueue", JSON.stringify({ queue: q, ids }));
    } catch {
      /* ignore */
    }
    window.location.href = `/study/lesson/${ids[0]}?preview=1&from=publishing&queue=${q}`;
  };

  const QueueSection = ({
    title,
    tone,
    count,
    hint,
    children,
    empty,
    onStart,
    startLabel,
  }: {
    title: string;
    tone: "review" | "approved" | "published";
    count: number;
    hint?: string;
    children: React.ReactNode;
    empty: string;
    onStart?: () => void;
    startLabel?: string;
  }) => (
    <section className={`publish-queue panel tone-${tone}`}>
      <div className="publish-queue-head">
        <h2 className="font-bold text-base">{title}</h2>
        <div className="flex items-center gap-2">
          {onStart && count ? (
            <Button size="sm" onClick={onStart}>
              {startLabel || "ابدأ"}
            </Button>
          ) : null}
          <span className="library-bulkbar-count">{count}</span>
        </div>
      </div>
      {hint ? <p className="mb-3 text-sm text-muted-foreground">{hint}</p> : null}
      {count ? <div className="library-grid publish-grid">{children}</div> : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );

  return (
    <>
      <PageTitle
        title={mode === "review" ? "قيد المراجعة" : "النشر والإصدارات"}
        description={
          mode === "review"
            ? "الدروس بانتظار المراجعة والاعتماد"
            : "معتمد — جاهز للنشر فقط"
        }
      >
        <GuideButton onClick={() => setGuide(true)} />
        <Button variant="outline" asChild>
          <Link to="/study/creation/lessons">مكتبة الدروس</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/study/creation/published">المنشور</Link>
        </Button>
      </PageTitle>

      <div className="grid gap-5">
        {mode === "review" ? (
        <QueueSection
          title="قيد المراجعة"
          tone="review"
          count={queue.review.length}
          hint="أكمل الأهداف إن كانت فارغة، ثم اعتماد."
          empty="لا دروس بانتظار المراجعة."
          onStart={() => startQueue("review")}
          startLabel="ابدأ المعاينة والاعتماد"
        >
          {queue.review.map((l) => (
            <PublishCard
              key={String(l.id)}
              l={l}
              showObjectives
              approvals
              actions={
                <Button
                  size="sm"
                  disabled={busyId === Number(l.id)}
                  onClick={() => void setStatus(Number(l.id), "approved", "تم الاعتماد")}
                >
                  اعتماد
                </Button>
              }
            />
          ))}
        </QueueSection>
        ) : null}

        {mode === "approved" ? (
        <QueueSection
          title="معتمد — جاهز للنشر"
          tone="approved"
          count={queue.approved.length}
          empty="لا دروس معتمدة بانتظار النشر."
          onStart={() => startQueue("approved")}
          startLabel="ابدأ المعاينة والنشر"
        >
          {queue.approved.map((l) => (
            <PublishCard
              key={String(l.id)}
              l={l}
              showObjectives
              approvals
              actions={
                <Button
                  size="sm"
                  className="library-bulk-btn is-publish-action"
                  disabled={busyId === Number(l.id) || !bothApproved(l)}
                  title={bothApproved(l) ? "نشر" : "فعّل الموافقتين أولاً"}
                  onClick={() => void setStatus(Number(l.id), "published", "نُشر الدرس")}
                >
                  نشر
                </Button>
              }
            />
          ))}
        </QueueSection>
        ) : null}
      </div>

      <GuideDrawer open={guide} onOpenChange={setGuide} title="النشر والإصدارات">
        <ol className="list-decimal pr-5 space-y-2 text-sm">
          <li>أكمل الأهداف التعليمية في بطاقة الدرس.</li>
          <li>اضغط اعتماد ثم نشر.</li>
          <li>اضغط توزيع للمدارس حتى يراه المعلمون.</li>
        </ol>
      </GuideDrawer>
    </>
  );
}

export function StudioPublishedCatalog() {
  const [guide, setGuide] = useState(false);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [ageBand, setAgeBand] = useState("");
  const [hasCover, setHasCover] = useState<"all" | "yes" | "no">("all");
  const [distBusyId, setDistBusyId] = useState<number | null>(null);

  const load = () =>
    void studyApi.lessons
      .list({ status: "published" })
      .then(setRows)
      .catch((e) => toast.error(String(e)));

  useEffect(() => {
    load();
  }, []);

  const lessonCatLabel = (l: Record<string, unknown>) => {
    const raw = String(l.category || "").trim();
    const cid = resolveLibraryCategoryId(raw);
    const hit = LIBRARY_CATEGORIES.find((c) => c.id === cid);
    return hit?.label || raw;
  };

  const matchesCategory = (l: Record<string, unknown>, label: string) => {
    if (!label) return true;
    if (String(l.category || "") === label) return true;
    return lessonCatLabel(l) === label;
  };

  const baseStories = rows.filter(
    (l) => !isTechDemoLesson(l) && String(l.status || "") === "published",
  );

  const matchesOtherFilters = (
    l: Record<string, unknown>,
    except: "category" | "age_band" | "cover" | null,
  ) => {
    if (except !== "category" && !matchesCategory(l, category)) return false;
    if (except !== "age_band" && ageBand && String(l.age_band || "") !== ageBand) return false;
    if (except !== "cover") {
      if (hasCover === "yes" && !String(l.cover_url || "").trim()) return false;
      if (hasCover === "no" && String(l.cover_url || "").trim()) return false;
    }
    const needle = q.trim();
    if (needle) {
      const hay = `${l.title || ""} ${l.external_id || ""} ${l.category || ""} ${l.slug || ""}`.toLowerCase();
      if (!hay.includes(needle.toLowerCase())) return false;
    }
    return true;
  };

  const stories = baseStories.filter((l) => matchesOtherFilters(l, null));
  const countByCategoryLabel = (label: string) =>
    baseStories.filter((l) => matchesOtherFilters(l, "category") && matchesCategory(l, label)).length;
  const countByAge = (a: string) =>
    baseStories.filter((l) => matchesOtherFilters(l, "age_band") && String(l.age_band || "") === a).length;
  const scopedForCover = baseStories.filter((l) => matchesOtherFilters(l, "cover"));
  const coverYes = scopedForCover.filter((l) => String(l.cover_url || "").trim()).length;
  const coverNo = scopedForCover.length - coverYes;

  const setDistributed = async (l: Record<string, unknown>, next: boolean) => {
    const id = Number(l.id);
    if (!id || distBusyId === id) return;
    const prev = Boolean(l.school_distributed);
    setDistBusyId(id);
    setRows((list) => list.map((r) => (Number(r.id) === id ? { ...r, school_distributed: next } : r)));
    try {
      await studyApi.lessons.patch(id, { school_distributed: next });
      toast.success(next ? "وُزِّع على مكتبة المدارس (المعلمون)" : "أُزيل من مكتبة المدارس");
    } catch (e) {
      setRows((list) => list.map((r) => (Number(r.id) === id ? { ...r, school_distributed: prev } : r)));
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDistBusyId(null);
    }
  };

  const renderLessonCard = (l: Record<string, unknown>) => {
    const cover = lessonCoverUrl(l);
    const hasOwnCover = Boolean(String(l.cover_url || "").trim());
    const id = Number(l.id);
    const catLabel = lessonCatLabel(l) || String(l.category || "");
    return (
      <article className="book is-published" key={String(l.id)}>
        <div className={`cover ${hasOwnCover ? "" : "cover-category"}`.trim()}>
          <img src={cover} alt={String(l.title || catLabel || "")} loading="lazy" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="book-title-block" style={categoryTitleStyle(catLabel)}>
            <h3 title={String(l.title)}>{String(l.title)}</h3>
          </div>
          <div className="book-info">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="book-status-chip is-published">منشور</span>
              {Boolean(l.school_distributed) ? (
                <span className="book-status-chip is-published">موزّع</span>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {String(l.external_id || "") ? `${String(l.external_id)} · ` : ""}
              {catLabel || "—"}
            </p>
            <div className="mb-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span>الفئة العمرية: {String(l.age_band || "—")}</span>
              <span>صفحات: {Number(l.page_count || 0)}</span>
              <span>ألعاب: {Number(l.activity_count || 0)}</span>
              <span>{l.estimated_minutes ? `${l.estimated_minutes} د` : "مدة —"}</span>
            </div>
            <div className="book-footer book-footer-icons">
              <Button size="icon" variant="outline" className="h-8 w-8" asChild>
                <a href={`/study/creation/editor?lesson=${l.id}`} title="تعديل" aria-label="تعديل">
                  <Pencil />
                </a>
              </Button>
              <Button size="icon" variant="outline" className="h-8 w-8" asChild>
                <a href={`/study/lesson/${l.id}?preview=1`} title="معاينة" aria-label="معاينة">
                  <Eye />
                </a>
              </Button>
              <label
                className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs whitespace-nowrap"
                title="توزيع للمدارس"
              >
                <span className="sr-only">
                  {Boolean(l.school_distributed) ? "موزّع للمدارس" : "توزيع للمدارس"}
                </span>
                <Switch
                  checked={Boolean(l.school_distributed)}
                  disabled={distBusyId === id}
                  onCheckedChange={(v) => void setDistributed(l, v)}
                />
              </label>
              <Button
                size="icon"
                variant="outline"
                className="h-8 w-8"
                title="إيقاف النشر"
                aria-label="إيقاف النشر"
                onClick={() =>
                  void studyApi.lessons
                    .setStatus(id, "archived")
                    .then(() => {
                      toast.success("أُوقف النشر");
                      load();
                    })
                    .catch((e) => toast.error(String(e)))
                }
              >
                <Archive />
              </Button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <>
      <PageTitle title="المنشور" description="الدروس المنشورة بنفس أسلوب مكتبة الدروس — كل الأقسام ظاهرة">
        <GuideButton onClick={() => setGuide(true)} />
        <Button variant="outline" asChild>
          <Link to="/study/creation/lessons">مكتبة الدروس</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/study/creation/publishing">النشر والإصدارات</Link>
        </Button>
      </PageTitle>

      <CategoryStrip
        active={category}
        onChange={setCategory}
        showAll
        allCount={baseStories.filter((l) => matchesOtherFilters(l, "category")).length}
        counts={Object.fromEntries(
          LIBRARY_CATEGORIES.map((c) => [c.label, countByCategoryLabel(c.label)]),
        )}
      />

      <div className="filterbar panel mb-5" dir="rtl">
        <input
          className="min-w-[180px] flex-1"
          placeholder="بحث بالعنوان أو MAD-AR…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">
            كل الأقسام ({baseStories.filter((l) => matchesOtherFilters(l, "category")).length})
          </option>
          {LIBRARY_CATEGORIES.map((c) => (
            <option key={c.id} value={c.label}>
              {c.label} ({countByCategoryLabel(c.label)})
            </option>
          ))}
        </select>
        <select value={ageBand} onChange={(e) => setAgeBand(e.target.value)}>
          <option value="">
            كل الأعمار ({baseStories.filter((l) => matchesOtherFilters(l, "age_band")).length})
          </option>
          {AGE_BANDS.map((a) => (
            <option key={a} value={a}>
              {a} ({countByAge(a)})
            </option>
          ))}
        </select>
        <select value={hasCover} onChange={(e) => setHasCover(e.target.value as "all" | "yes" | "no")}>
          <option value="all">الغلاف: الكل ({scopedForCover.length})</option>
          <option value="yes">مع صورة ({coverYes})</option>
          <option value="no">بدون صورة ({coverNo})</option>
        </select>
        <div className="ms-auto flex items-center gap-1">
          <Button
            size="sm"
            variant={view === "grid" ? "default" : "outline"}
            onClick={() => setView("grid")}
            title="شبكة"
          >
            <LayoutGrid className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant={view === "list" ? "default" : "outline"}
            onClick={() => setView("list")}
            title="قائمة"
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
        <span className="text-xs text-muted-foreground whitespace-nowrap">{stories.length} درس</span>
      </div>

      <div className={`library-grid ${view === "list" ? "is-list" : ""}`}>
        {stories.map((l) => renderLessonCard(l))}
      </div>
      {!stories.length ? (
        <p className="text-sm text-muted-foreground mt-3">لا دروس منشورة مطابقة للفلاتر.</p>
      ) : null}

      <GuideDrawer open={guide} onOpenChange={setGuide} title="المنشور">
        <ol className="list-decimal pr-5 space-y-2 text-sm">
          <li>نفس بطاقات مكتبة الدروس، لكن للمنشور فقط.</li>
          <li>شريط الأقسام يعرض كل الأقسام حتى الفارغة.</li>
          <li>للتوزيع أو إيقاف النشر استخدم أزرار البطاقة.</li>
        </ol>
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
  const [grokKey, setGrokKey] = useState("");
  const [recraftKey, setRecraftKey] = useState("");
  const [deepgramKey, setDeepgramKey] = useState("");
  const [deepinfraKey, setDeepinfraKey] = useState("");
  const [deepinfraModel, setDeepinfraModel] = useState("ResembleAI/chatterbox-multilingual");
  const [elevenlabsKey, setElevenlabsKey] = useState("");
  const [elevenlabsModel, setElevenlabsModel] = useState("eleven_multilingual_v2");
  const [elevenlabsVoiceId, setElevenlabsVoiceId] = useState("");
  const [elevenlabsPreviewText, setElevenlabsPreviewText] = useState(
    "مَرْحَبًا، هَذَا اخْتِبَارٌ لِصَوْتِ مُعَلِّمِ مَدْرَسَتِي بِاللُّغَةِ الْعَرَبِيَّةِ الْفُصْحَى.",
  );
  const [elevenlabsBusy, setElevenlabsBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const load = () => void studyApi.providers.settings().then(setSettings).catch((e) => toast.error(String(e)));
  useEffect(() => {
    load();
  }, []);
  const deepseek = (settings?.deepseek || {}) as Record<string, unknown>;
  const grok = (settings?.grok || {}) as Record<string, unknown>;
  const recraft = (settings?.recraft || {}) as Record<string, unknown>;
  const deepgram = (settings?.deepgram || {}) as Record<string, unknown>;
  const deepinfra = (settings?.deepinfra || {}) as Record<string, unknown>;
  const elevenlabs = (settings?.elevenlabs || {}) as Record<string, unknown>;
  const imageProvider = String(settings?.image_provider || "grok");
  useEffect(() => {
    if (deepinfra.tts_model) setDeepinfraModel(String(deepinfra.tts_model));
  }, [deepinfra.tts_model]);
  useEffect(() => {
    if (elevenlabs.tts_model) setElevenlabsModel(String(elevenlabs.tts_model));
    if (elevenlabs.tts_voice_id != null) setElevenlabsVoiceId(String(elevenlabs.tts_voice_id || ""));
    if (elevenlabs.preview_text_ar) setElevenlabsPreviewText(String(elevenlabs.preview_text_ar));
  }, [elevenlabs.tts_model, elevenlabs.tts_voice_id, elevenlabs.preview_text_ar]);

  const saveElevenlabsVoice = (id: string) => {
    if (!id.trim()) {
      toast.error("أدخل Voice ID");
      return;
    }
    setElevenlabsBusy(true);
    void studyApi.providers
      .elevenlabsSelectVoice({
        voice_id: id.trim(),
        model: elevenlabsModel,
        enable: true,
      })
      .then((r) => {
        setElevenlabsVoiceId(String(r.tts_voice_id || id));
        toast.success(r.note_ar || `حُفظ Voice ID: ${r.tts_voice_id}`);
        load();
      })
      .catch((e) => toast.error(String(e)))
      .finally(() => setElevenlabsBusy(false));
  };

  const previewElevenlabsVoice = () => {
    if (!elevenlabsVoiceId.trim()) {
      toast.error("اختر صوتًا أولًا");
      return;
    }
    setElevenlabsBusy(true);
    void studyApi.providers
      .elevenlabsPreview({
        text: elevenlabsPreviewText,
        voice_id: elevenlabsVoiceId.trim(),
        model: elevenlabsModel,
      })
      .then((r) => {
        const src = `data:${r.mime_type};base64,${r.audio_base64}`;
        const audio = new Audio(src);
        void audio.play().catch(() => toast.error("تعذّر تشغيل المعاينة"));
        toast.success(`معاينة · ${r.chars} حرف · ~$${Number(r.estimate_usd || 0).toFixed(4)}`);
      })
      .catch((e) => toast.error(String(e)))
      .finally(() => setElevenlabsBusy(false));
  };

  return (
    <>
      <PageTitle title="إعدادات الذكاء الاصطناعي" description="DeepSeek · Grok · DeepInfra · ElevenLabs · Deepgram — المفاتيح على الخادم فقط">
        <GuideButton onClick={() => setGuide(true)} />
      </PageTitle>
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
          <h2 className="font-bold">Grok (xAI) — توليد الصور</h2>
          <p className="text-xs text-muted-foreground">
            المفتاح: {String(grok.api_key_masked || "غير مضبوط")} · النموذج: {String(grok.model || "grok-imagine-image-2.0")} · نشط:{" "}
            {String(grok.active ? "نعم" : "لا")} · المزود الافتراضي: {imageProvider}
          </p>
          <input className="w-full rounded-md border px-3 py-2 text-sm" type="password" placeholder="STUDY_XAI_API_KEY" value={grokKey} onChange={(e) => setGrokKey(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                void studyApi.providers
                  .save({ xai_api_key: grokKey, image_provider: "grok" })
                  .then(() => {
                    toast.success("حُفظ Grok");
                    setGrokKey("");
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
                  .testGrok()
                  .then((r) => toast[r.ok ? "success" : "error"](JSON.stringify(r)))
                  .catch((e) => toast.error(String(e)))
              }
            >
              اختبار الاتصال
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void studyApi.providers
                  .save({ image_provider: "grok" })
                  .then(() => {
                    toast.success("Grok هو مزود الصور");
                    load();
                  })
                  .catch((e) => toast.error(String(e)))
              }
            >
              تفعيل كمزود صور
            </Button>
          </div>
        </section>
        <section className="panel space-y-3">
          <h2 className="font-bold">Recraft (احتياطي)</h2>
          <p className="text-xs text-muted-foreground">المفتاح الحالي: {String(recraft.api_key_masked || "غير مضبوط")} · نشط: {String(recraft.active ? "نعم" : "لا")}</p>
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
        <section className="panel space-y-3 md:col-span-2">
          <h2 className="font-bold">DeepInfra — توليد الأصوات</h2>
          <p className="text-xs text-muted-foreground">
            المفتاح: {String(deepinfra.api_key_masked || "غير مضبوط")} · النموذج الافتراضي: {String(deepinfra.tts_model || "ResembleAI/chatterbox-multilingual")} · اللغة: {String(deepinfra.tts_language || "ar")}
          </p>
          <p className="text-xs text-muted-foreground">
            Chatterbox Multilingual يدعم العربية (~1$ / مليون حرف). لا يوجد معامل سرعة رسمي — لا تُخترع معاملات غير موثّقة.
          </p>
          <div className="flex items-center gap-3">
            <span className="text-sm">تفعيل توليد الصوت</span>
            <Switch
              checked={Boolean(deepinfra.tts_enabled)}
              onCheckedChange={(v) =>
                void studyApi.providers
                  .save({ deepinfra_tts_enabled: v })
                  .then(load)
                  .catch((e) => toast.error(String(e)))
              }
            />
          </div>
          <input className="w-full rounded-md border px-3 py-2 text-sm md:max-w-md" type="password" placeholder="API key" value={deepinfraKey} onChange={(e) => setDeepinfraKey(e.target.value)} />
          <label className="text-sm block md:max-w-md">
            نموذج TTS (يمكن تغييره دون تعديل الكود)
            <input className="mt-1 w-full rounded-md border px-3 py-2 text-sm" value={deepinfraModel} onChange={(e) => setDeepinfraModel(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                void studyApi.providers
                  .save({
                    deepinfra_api_key: deepinfraKey || undefined,
                    deepinfra_tts_model: deepinfraModel,
                    deepinfra_tts_language: "ar",
                    deepinfra_tts_output_format: String(deepinfra.tts_output_format || "mp3"),
                  })
                  .then(() => {
                    toast.success("حُفظ");
                    setDeepinfraKey("");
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
                  .testDeepinfra()
                  .then((r) => toast[r.ok ? "success" : "error"](JSON.stringify(r)))
                  .catch((e) => toast.error(String(e)))
              }
            >
              اختبار الاتصال
            </Button>
            <Button asChild variant="outline">
              <Link to="/study/creation/pronunciation-lab">مختبر النطق والأصوات</Link>
            </Button>
          </div>
        </section>
        <section className="panel space-y-3 md:col-span-2">
          <h2 className="font-bold">ElevenLabs — أصوات عربية</h2>
          <p className="text-xs text-muted-foreground">
            المفتاح: {String(elevenlabs.api_key_masked || "غير مضبوط")} · النموذج:{" "}
            {String(elevenlabs.tts_model || elevenlabsModel || "eleven_multilingual_v2")}
          </p>
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm space-y-1">
            <div className="font-semibold">Voice ID المحدد للمدرسة</div>
            <div className="font-mono dir-ltr" dir="ltr">
              {String(elevenlabsVoiceId || elevenlabs.tts_voice_id || "غير محدد")}
            </div>
            <div className="text-xs text-muted-foreground">
              القراءة من النص المشكّل (`recording_script_ar` / `text_vocalised`) — بدون حذف التشكيل.
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm">تفعيل توليد الصوت عبر ElevenLabs</span>
            <Switch
              checked={Boolean(elevenlabs.tts_enabled)}
              onCheckedChange={(v) =>
                void studyApi.providers
                  .save({ elevenlabs_tts_enabled: v })
                  .then(load)
                  .catch((e) => toast.error(String(e)))
              }
            />
          </div>
          <input
            className="w-full rounded-md border px-3 py-2 text-sm md:max-w-md"
            type="password"
            placeholder="ElevenLabs API key"
            value={elevenlabsKey}
            onChange={(e) => setElevenlabsKey(e.target.value)}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm block">
              النموذج
              <select
                className="mt-1 w-full rounded-md border px-3 py-2 text-sm bg-background"
                value={elevenlabsModel}
                onChange={(e) => setElevenlabsModel(e.target.value)}
              >
                <option value="eleven_multilingual_v2">Multilingual v2 (موصى به للعربية)</option>
                <option value="eleven_v3">Eleven v3</option>
                <option value="eleven_flash_v2_5">Flash v2.5 (أسرع / أرخص)</option>
                <option value="eleven_turbo_v2_5">Turbo v2.5</option>
              </select>
            </label>
            <label className="text-sm block">
              Voice ID
              <input
                className="mt-1 w-full rounded-md border px-3 py-2 text-sm font-mono"
                value={elevenlabsVoiceId}
                onChange={(e) => setElevenlabsVoiceId(e.target.value.trim())}
                placeholder="مثال: vRVc2UEclSTO2Z2n6vY5"
                dir="ltr"
              />
            </label>
          </div>
          <label className="text-sm block md:max-w-xl">
            نص معاينة الصوت
            <textarea
              className="mt-1 w-full rounded-md border px-3 py-2 text-sm min-h-[72px]"
              dir="rtl"
              value={elevenlabsPreviewText}
              onChange={(e) => setElevenlabsPreviewText(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                void studyApi.providers
                  .save({
                    elevenlabs_api_key: elevenlabsKey || undefined,
                    elevenlabs_tts_model: elevenlabsModel,
                    elevenlabs_tts_output_format: String(elevenlabs.tts_output_format || "mp3_44100_128"),
                  })
                  .then(() => {
                    toast.success("حُفظ ElevenLabs");
                    setElevenlabsKey("");
                    load();
                  })
                  .catch((e) => toast.error(String(e)))
              }
            >
              حفظ المفتاح/النموذج
            </Button>
            <Button
              type="button"
              disabled={elevenlabsBusy || !elevenlabsVoiceId.trim()}
              onClick={() => saveElevenlabsVoice(elevenlabsVoiceId)}
            >
              حفظ Voice ID
            </Button>
            <Button
              variant="outline"
              disabled={elevenlabsBusy}
              onClick={() =>
                void studyApi.providers
                  .testElevenlabs()
                  .then((r) => {
                    if (!r.ok) {
                      toast.error(String(r.detail || JSON.stringify(r)));
                      return;
                    }
                    toast.success("الاتصال ناجح");
                  })
                  .catch((e) => toast.error(String(e)))
              }
            >
              اختبار الاتصال
            </Button>
            <Button variant="outline" disabled={elevenlabsBusy} onClick={previewElevenlabsVoice}>
              معاينة الصوت
            </Button>
          </div>
        </section>
        <section className="panel space-y-3 md:col-span-2">
          <h2 className="font-bold">Deepgram (نسخ صوت → نص)</h2>
          <p className="text-xs text-muted-foreground">
            المفتاح: {String(deepgram.api_key_masked || "غير مضبوط")} · {String(deepgram.model || "nova-3")} · {String(deepgram.language || "ar")}
          </p>
          <p className="text-xs text-muted-foreground">
            STT عربي (Nova-3). TTS عبر DeepInfra أو ElevenLabs. نتائج المقارنة تُسمّى «تطابق الكلمات المقروءة» وليست دقة مخارج أو تشكيل.
          </p>
          <div className="flex items-center gap-3">
            <span className="text-sm">تفعيل</span>
            <Switch
              checked={Boolean(deepgram.enabled)}
              onCheckedChange={(v) =>
                void studyApi.providers
                  .save({ deepgram_enabled: v })
                  .then(load)
                  .catch((e) => toast.error(String(e)))
              }
            />
          </div>
          <input className="w-full rounded-md border px-3 py-2 text-sm md:max-w-md" type="password" placeholder="API key" value={deepgramKey} onChange={(e) => setDeepgramKey(e.target.value)} />
          <div className="flex gap-2">
            <Button
              onClick={() =>
                void studyApi.providers
                  .save({ deepgram_api_key: deepgramKey, deepgram_model: "nova-3", deepgram_language: "ar" })
                  .then(() => {
                    toast.success("حُفظ");
                    setDeepgramKey("");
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
                  .testDeepgram()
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
      <GuideDrawer open={guide} onOpenChange={setGuide} title="مزوّدو الذكاء الاصطناعي">
        <div className="space-y-2 text-sm">
          <p>Grok (xAI) هو مزود الرسوم الافتراضي لدفعة 01 — احفظ STUDY_XAI_API_KEY ثم فعّله كمزود صور.</p>
          <p>Recraft يبقى احتياطياً فقط إذا ضبطت STUDY_IMAGE_PROVIDER=recraft.</p>
          <p>DeepInfra يولّد أصواتاً عربية معتمدة بعد مراجعة المختبر — لا اعتماد تلقائي.</p>
          <p>
            ElevenLabs: الصق Voice ID ثم «حفظ Voice ID». القراءة ترسل النص المشكّل كما هو بدون حذف التشكيل. استخدم «معاينة الصوت» للتجربة.
          </p>
          <p>Deepgram يحوّل كلام الطالب إلى نص للمقارنة. لا يُستخدم كمحرّك تقييم نطق صوتي ولا تُولَّد درجات مخارج اصطناعية.</p>
        </div>
      </GuideDrawer>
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
