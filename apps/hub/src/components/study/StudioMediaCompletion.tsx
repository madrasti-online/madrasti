import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { studyApi } from "@/lib/study-api";

type LessonRow = {
  id: number;
  title: string;
  status: string;
  category?: string;
  cover: boolean;
  cover_url?: string | null;
  pages: number;
  pages_missing_image: number;
  audio_pages_without_file: number;
  media_gated_types?: string[];
};

const FILTERS = [
  { id: "all", label: "الكل" },
  { id: "missing_cover", label: "أغلفة ناقصة" },
  { id: "missing_page", label: "صور صفحات ناقصة" },
  { id: "missing_audio", label: "أصوات ناقصة" },
  { id: "missing_video", label: "فيديو ناقص" },
] as const;

export function StudioMediaCompletion() {
  const [guide, setGuide] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [lessonReport, setLessonReport] = useState<Record<string, unknown> | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [lessonFilter, setLessonFilter] = useState("");

  const load = async () => {
    const [data, lessons] = await Promise.all([
      studyApi.mediaCompletion.report(),
      studyApi.lessonsCompletion.report(),
    ]);
    setReport(data);
    setLessonReport(lessons);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(String(e)));
  }, []);

  const totals = (report?.totals || {}) as Record<string, number>;
  const lessons = ((report?.lessons || []) as LessonRow[]) || [];
  const verified = (report?.verified_counts || {}) as Record<string, number>;
  const deepgram = (report?.deepgram_tts || {}) as Record<string, unknown>;
  const guideRoles = (report?.image_size_guide || {}) as Record<string, Record<string, unknown>>;

  const filtered = useMemo(() => {
    return lessons.filter((l) => {
      if (lessonFilter && !String(l.id).includes(lessonFilter) && !l.title.includes(lessonFilter)) {
        return false;
      }
      if (filter === "missing_cover") return !l.cover;
      if (filter === "missing_page") return l.pages_missing_image > 0;
      if (filter === "missing_audio") return l.audio_pages_without_file > 0;
      if (filter === "missing_video") return (l.media_gated_types || []).includes("interactive_video");
      return true;
    });
  }, [lessons, filter, lessonFilter]);

  const runImport = async () => {
    setBusy(true);
    try {
      const r = await studyApi.mediaCompletion.importPack();
      toast.success(`استيراد: ${(r.imported as unknown[])?.length || 0} جديد · ${(r.reused as unknown[])?.length || 0} موجود`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const runApply = async () => {
    setBusy(true);
    try {
      const r = await studyApi.mediaCompletion.apply(true);
      toast.success(`طُبّق على ${(r.applied as unknown[])?.length || 0} دروس · تخطي ${(r.skipped as unknown[])?.length || 0}`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const runLessonCovers = async () => {
    setBusy(true);
    try {
      const r = await studyApi.mediaCompletion.applyLessonCovers({
        only_missing: true,
        update_draft_covers: true,
      });
      toast.success(
        `أغلفة دروس: ${(r.applied as unknown[])?.length || 0} · محفوظة/تخطي ${(r.skipped as unknown[])?.length || 0} · مراجعة ${(r.review as unknown[])?.length || 0}`,
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const lessonTotals = (lessonReport?.totals || {}) as Record<string, number>;
  const lessonRows = ((lessonReport?.lessons || []) as Record<string, unknown>[]) || [];

  const runVisualMigrate = async (dry: boolean) => {
    setBusy(true);
    try {
      const r = await studyApi.lessonsCompletion.migrateVisual(dry);
      toast.success(
        dry
          ? `معاينة: ${Number(r.migrated || 0)} قابل للترحيل · تخطي ${Number(r.skipped || 0)}`
          : `ترحيل قوالب مرئية: ${Number(r.migrated || 0)} · تخطي ${Number(r.skipped || 0)}`,
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">اكتمال الدروس والوسائط التعليمية</h1>
          <p className="text-sm text-muted-foreground mt-1">قوالب مرئية + أصوات + ألعاب — دون توليد صور أو نصوص جديدة</p>
        </div>
        <GuideButton onClick={() => setGuide(true)} />
      </div>

      <div className="panel space-y-3">
        <h2 className="font-bold">اكتمال الدروس التعليمية</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ["دروس", lessonTotals.lessons],
            ["قوالب مرئية", lessonTotals.visual_wrapped],
            ["جاهز تقنياً", lessonTotals.technically_complete],
            ["بانتظار صوت", lessonTotals.awaiting_audio],
            ["تسجيل جاهز", lessonTotals.recording_ready],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="text-xl font-bold mt-1">{value ?? "—"}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} variant="outline" onClick={() => void runVisualMigrate(true)}>
            معاينة ترحيل القوالب المرئية
          </Button>
          <Button disabled={busy} onClick={() => void runVisualMigrate(false)}>
            تطبيق ترحيل القوالب (بدون صور/نصوص جديدة)
          </Button>
        </div>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="p-2 text-start">#</th>
                <th className="p-2 text-start">العنوان</th>
                <th className="p-2 text-start">القالب</th>
                <th className="p-2 text-start">صفحات</th>
                <th className="p-2 text-start">ألعاب</th>
                <th className="p-2 text-start">صوت ناقص</th>
                <th className="p-2 text-start">تسجيل</th>
                <th className="p-2 text-start">معاينة</th>
              </tr>
            </thead>
            <tbody>
              {lessonRows.map((l) => (
                <tr key={String(l.id)} className="border-b">
                  <td className="p-2">{String(l.id)}</td>
                  <td className="p-2">{String(l.title)}</td>
                  <td className="p-2 text-xs">{(Array.isArray(l.visual_templates) ? l.visual_templates.join(", ") : "—") || "—"}</td>
                  <td className="p-2">{String(l.pages)}</td>
                  <td className="p-2">{String(l.games)}</td>
                  <td className="p-2">{String(l.audio_missing)}</td>
                  <td className="p-2">{l.recording_ready ? "✓" : "—"}</td>
                  <td className="p-2">
                    <a className="underline" href={String(l.preview_url || `/study/lesson/${l.id}?preview=1`)}>
                      معاينة
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["إجمالي الدروس", totals.lessons],
          ["أغلفة مكتملة", totals.covers_ok],
          ["أغلفة ناقصة", totals.covers_missing],
          ["صفحات بلا صورة", totals.pages_missing_image],
          ["صفحات بلا صوت", totals.audio_missing],
          ["إملاء معلّق", totals.dictation_gated],
          ["فيديو معلّق", totals.video_missing],
          ["قوالب مرئية", verified.visual_teaching_templates],
        ].map(([label, value]) => (
          <div key={String(label)} className="panel p-3">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="text-2xl font-bold mt-1">{value ?? "—"}</div>
          </div>
        ))}
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void runImport()}>
            استيراد حزمة الوسائط
          </Button>
          <Button disabled={busy} variant="outline" onClick={() => void runApply()}>
            تطبيق الصور الناقصة فقط
          </Button>
          <Button disabled={busy} variant="outline" onClick={() => void runLessonCovers()}>
            تطبيق أغلفة الدروس (مرشّحة)
          </Button>
          <Button disabled={busy} variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            تحديث التقرير
          </Button>
        </div>
        <div className="rounded-xl border p-3 text-sm space-y-1 bg-muted/30">
          <div className="font-medium">Deepgram</div>
          <div>تعرّف عربي (STT): {deepgram.arabic_stt ? "متاح" : "غير مؤكد"}</div>
          <div>تحويل نص إلى كلام عربي (TTS): {deepgram.arabic_tts ? "متاح" : "غير متاح"}</div>
          <div className="text-muted-foreground">{String(deepgram.note || "")}</div>
        </div>
        {Object.keys(guideRoles).length ? (
          <div className="text-sm">
            <div className="font-medium mb-2">أحجام الصور الموصى بها (يُحوَّل الرفع تلقائياً)</div>
            <div className="grid gap-2 md:grid-cols-3">
              {Object.entries(guideRoles).map(([role, g]) => (
                <div key={role} className="rounded-lg border p-2">
                  <div className="font-medium">{role}</div>
                  <div className="text-xs text-muted-foreground">
                    {String(g.max_width)}×{String(g.max_height)} · {String(g.aspect)}
                  </div>
                  <div className="text-xs mt-1">{String(g.note || "")}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          {FILTERS.map((f) => (
            <Button key={f.id} size="sm" variant={filter === f.id ? "default" : "outline"} onClick={() => setFilter(f.id)}>
              {f.label}
            </Button>
          ))}
          <input
            className="rounded-md border px-3 py-1.5 text-sm ms-auto"
            placeholder="تصفية برقم/عنوان الدرس"
            value={lessonFilter}
            onChange={(e) => setLessonFilter(e.target.value)}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="p-2 text-start">#</th>
                <th className="p-2 text-start">الدرس</th>
                <th className="p-2 text-start">الحالة</th>
                <th className="p-2 text-start">غلاف</th>
                <th className="p-2 text-start">صفحات بلا صورة</th>
                <th className="p-2 text-start">صوت ناقص</th>
                <th className="p-2 text-start">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id} className="border-b align-top">
                  <td className="p-2">{l.id}</td>
                  <td className="p-2">
                    <div className="font-medium">{l.title}</div>
                    <div className="text-xs text-muted-foreground">{l.category}</div>
                  </td>
                  <td className="p-2">{l.status}</td>
                  <td className="p-2">{l.cover ? "✓" : "ناقص"}</td>
                  <td className="p-2">{l.pages_missing_image}/{l.pages}</td>
                  <td className="p-2">{l.audio_pages_without_file}</td>
                  <td className="p-2">
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/study/creation/editor">عرض المحتوى الناقص</Link>
                      </Button>
                      <Button size="sm" variant="outline" asChild>
                        <a href={`/study/lesson/${l.id}?preview=1`}>معاينة</a>
                      </Button>
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/study/creation/images">اختيار من المكتبة</Link>
                      </Button>
                    </div>
                    {(l.media_gated_types || []).length ? (
                      <div className="text-xs text-amber-700 mt-1">معلّق: {(l.media_gated_types || []).join(" · ")}</div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <GuideDrawer open={guide} onOpenChange={setGuide} title="اكتمال الوسائط">
        <div className="space-y-3 text-sm">
          <p>استورد حزمة الوسائط مرة واحدة، ثم طبّق الصور الناقصة فقط دون الكتابة فوق الأغلفة المعتمدة.</p>
          <p>عند الرفع تُصغَّر الصور تلقائياً (WebP) حسب الدور: غلاف 1280×720، صفحة 1024، مفردات 768.</p>
          <p>الصوت العربي عبر Deepgram TTS غير متاح حالياً — ارفع التسجيلات يدوياً أو اترك الطلبات معلّقة.</p>
          <p>الفيديو التفاعلي للدرس 14 يبقى معلّقاً حتى رفع فيديو حقيقي.</p>
          <p>حرّر نص القصة وصور الصفحات من محرر الدروس → تحرير الصفحة.</p>
        </div>
      </GuideDrawer>
    </div>
  );
}
