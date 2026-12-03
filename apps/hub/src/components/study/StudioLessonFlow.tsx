import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { GripVertical, Plus, Trash2, Eye, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { studyApi } from "@/lib/study-api";
import { AssetPicker } from "@/components/study/AssetLibraryPages";

type FlowStep = Record<string, unknown>;

const KIND_LABEL: Record<string, string> = {
  cover: "غلاف",
  page: "صفحة قصة",
  activity: "لعبة / نشاط",
  results: "النتائج",
  explanation: "شرح",
  question: "سؤال",
  assessment: "تقييم",
};

export function StudioLessonFlow({ initialLessonId }: { initialLessonId?: number | null }) {
  const [lessons, setLessons] = useState<Record<string, unknown>[]>([]);
  const [lessonId, setLessonId] = useState<number | "">(initialLessonId || "");
  const [lesson, setLesson] = useState<Record<string, unknown> | null>(null);
  const [flow, setFlow] = useState<FlowStep[]>([]);
  const [pages, setPages] = useState<{ id: string; text: string }[]>([]);
  const [activities, setActivities] = useState<Record<string, unknown>[]>([]);
  const [editPageId, setEditPageId] = useState<string | null>(null);
  const [pageDraft, setPageDraft] = useState("");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [newGameTitle, setNewGameTitle] = useState("");
  const [newGameType, setNewGameType] = useState("true_false");
  const [standalone, setStandalone] = useState(false);
  const [insertAt, setInsertAt] = useState<number | null>(null);

  const loadLesson = async (id: number) => {
    const data = await studyApi.lessons.get(id);
    setLesson(data);
    setFlow(((data.flow as FlowStep[]) || []).map((s) => ({ ...s })));
    const content = ((data.version as Record<string, unknown>)?.content || {}) as {
      pages?: { id: string; text: string }[];
    };
    setPages([...(content.pages || [])]);
    setActivities([...((data.activities as Record<string, unknown>[]) || [])]);
  };

  useEffect(() => {
    void studyApi.lessons
      .list()
      .then((rows) => {
        setLessons(rows);
        const fromQuery = initialLessonId || Number(new URLSearchParams(window.location.search).get("lesson") || 0);
        if (fromQuery) {
          setLessonId(fromQuery);
          void loadLesson(fromQuery).catch((e) => toast.error(String(e)));
        } else if (rows[0]) {
          const id = Number(rows[0].id);
          setLessonId(id);
          void loadLesson(id).catch((e) => toast.error(String(e)));
        }
      })
      .catch((e) => toast.error(String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= flow.length) return;
    setFlow((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const onDrop = (to: number) => {
    if (dragIdx == null || dragIdx === to) return;
    move(dragIdx, to);
    setDragIdx(null);
  };

  const saveFlow = async () => {
    if (!lessonId) return;
    setBusy(true);
    try {
      const data = await studyApi.lessons.putFlow(Number(lessonId), {
        flow: flow as Record<string, unknown>[],
        pages,
        change_note: "تحديث تسلسل الدرس الموحد",
      });
      setLesson(data);
      setFlow(((data.flow as FlowStep[]) || []).map((s) => ({ ...s })));
      toast.success("حُفظ تسلسل الدرس");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const addPage = () => {
    const id = `p${Date.now()}`;
    const page = { id, text: "نص الصفحة الجديدة…" };
    setPages((p) => [...p, page]);
    const step = {
      key: `page:${id}`,
      kind: "page",
      page_id: id,
      required: true,
      title: `صفحة القصة ${pages.length + 1}`,
    };
    if (insertAt != null) {
      setFlow((f) => {
        const next = [...f];
        next.splice(insertAt, 0, step);
        return next;
      });
      setInsertAt(null);
    } else {
      const resultsIdx = flow.findIndex((s) => s.kind === "results");
      setFlow((f) => {
        const next = [...f];
        if (resultsIdx >= 0) next.splice(resultsIdx, 0, step);
        else next.push(step);
        return next;
      });
    }
  };

  const addGame = async () => {
    if (!lessonId || !newGameTitle.trim()) {
      toast.error("أدخل عنوان اللعبة");
      return;
    }
    setBusy(true);
    try {
      const act = await studyApi.lessons.addActivity(Number(lessonId), {
        title: newGameTitle.trim(),
        activity_type: newGameType,
        engine: "custom",
        payload: {},
        max_score: 10,
        sequence: activities.length,
        standalone_available: standalone,
        depends_on_lesson: !standalone,
        estimated_minutes: 5,
      });
      setActivities((a) => [...a, act]);
      const step = {
        key: `activity:${act.id}`,
        kind: "activity",
        activity_id: Number(act.id),
        activity_type: newGameType,
        engine: "custom",
        required: true,
        title: String(act.title),
      };
      if (insertAt != null) {
        setFlow((f) => {
          const next = [...f];
          next.splice(insertAt, 0, step);
          return next;
        });
        setInsertAt(null);
      } else {
        const resultsIdx = flow.findIndex((s) => s.kind === "results");
        setFlow((f) => {
          const next = [...f];
          if (resultsIdx >= 0) next.splice(resultsIdx, 0, step);
          else next.push(step);
          return next;
        });
      }
      setNewGameTitle("");
      toast.success("أُضيفت اللعبة وربطت بالدرس");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const removeStep = (idx: number) => {
    const step = flow[idx];
    if (!step) return;
    if (step.kind === "results" || step.kind === "cover") {
      toast.error("لا يمكن حذف الغلاف أو النتائج من التسلسل");
      return;
    }
    if (step.kind === "page" && step.page_id) {
      setPages((p) => p.filter((x) => x.id !== String(step.page_id)));
    }
    setFlow((f) => f.filter((_, i) => i !== idx));
  };

  const savePageText = () => {
    if (!editPageId) return;
    setPages((p) => p.map((x) => (x.id === editPageId ? { ...x, text: pageDraft } : x)));
    setEditPageId(null);
    toast.success("حُدّث نص الصفحة — احفظ التسلسل");
  };

  const toggleActivityStandalone = async (actId: number, value: boolean) => {
    const act = activities.find((a) => Number(a.id) === actId);
    if (!act) return;
    try {
      const updated = await studyApi.lessons.patchActivity(actId, {
        title: act.title,
        description: act.description,
        activity_type: act.activity_type,
        engine: act.engine,
        payload: act.payload || {},
        h5p_package_path: act.h5p_package_path,
        max_score: act.max_score || 10,
        sequence: act.sequence || 0,
        standalone_available: value,
        depends_on_lesson: !value,
        estimated_minutes: act.estimated_minutes || 5,
      });
      setActivities((rows) => rows.map((a) => (Number(a.id) === actId ? updated : a)));
      toast.success(value ? "قابل للاستخدام المستقل" : "مرتبط بالدرس");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="panel flex flex-wrap items-end gap-3">
        <label className="text-sm grow">
          اختر الدرس
          <select
            className="mt-1 w-full rounded-md border px-3 py-2"
            value={lessonId}
            onChange={(e) => {
              const id = Number(e.target.value);
              setLessonId(id);
              void loadLesson(id).catch((err) => toast.error(String(err)));
            }}
          >
            {lessons.map((l) => (
              <option key={String(l.id)} value={Number(l.id)}>
                {String(l.title)} (#{String(l.id)})
              </option>
            ))}
          </select>
        </label>
        {lessonId ? (
          <>
            <Button variant="outline" asChild>
              <Link to="/study/lesson/$id" params={{ id: String(lessonId) }}>
                معاينة الدرس كاملاً
              </Link>
            </Button>
            <Button disabled={busy} onClick={() => void saveFlow()}>
              حفظ التسلسل
            </Button>
          </>
        ) : null}
      </div>

      {lesson ? (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="panel space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">تسلسل الدرس الموحد</h2>
              <div className="text-xs text-muted-foreground">
                {pages.length} صفحات · {activities.length} ألعاب · اسحب لإعادة الترتيب
              </div>
            </div>
            <ul className="space-y-2">
              {flow.map((step, idx) => (
                <li
                  key={String(step.key || idx)}
                  className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3"
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => onDrop(idx)}
                >
                  <GripVertical className="text-muted-foreground shrink-0" size={18} />
                  <span className="text-xs rounded-md bg-muted px-2 py-1">{idx + 1}</span>
                  <span className="text-xs rounded-md border px-2 py-1">
                    {KIND_LABEL[String(step.kind)] || String(step.kind)}
                  </span>
                  <span className="font-medium grow">{String(step.title || step.key)}</span>
                  {step.kind === "page" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const page = pages.find((p) => p.id === String(step.page_id));
                        setEditPageId(String(step.page_id));
                        setPageDraft(page?.text || "");
                      }}
                    >
                      <Pencil size={14} className="ms-1" />
                      تحرير الصفحة
                    </Button>
                  ) : null}
                  {step.kind === "activity" ? (
                    <>
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/study/lesson/$id" params={{ id: String(lessonId) }}>
                          <Eye size={14} className="ms-1" />
                          معاينة
                        </Link>
                      </Button>
                      <label className="flex items-center gap-2 text-xs">
                        مستقل
                        <Switch
                          checked={Boolean(
                            activities.find((a) => Number(a.id) === Number(step.activity_id))?.standalone_available,
                          )}
                          onCheckedChange={(v) => void toggleActivityStandalone(Number(step.activity_id), v)}
                        />
                      </label>
                    </>
                  ) : null}
                  <Button size="sm" variant="outline" onClick={() => setInsertAt(idx + 1)}>
                    إدراج هنا
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => move(idx, idx - 1)}>
                    ↑
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => move(idx, idx + 1)}>
                    ↓
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => removeStep(idx)}>
                    <Trash2 size={14} />
                  </Button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <div className="panel space-y-3">
              <h3 className="font-bold">إضافة إلى الدرس</h3>
              {insertAt != null ? (
                <p className="text-xs text-muted-foreground">سيتم الإدراج عند الموضع {insertAt + 1}</p>
              ) : null}
              <Button variant="outline" onClick={addPage}>
                <Plus size={14} className="ms-1" />
                إضافة صفحة قصة
              </Button>
              <label className="text-sm block">
                عنوان اللعبة
                <input
                  className="mt-1 w-full rounded-md border px-3 py-2"
                  value={newGameTitle}
                  onChange={(e) => setNewGameTitle(e.target.value)}
                />
              </label>
              <label className="text-sm block">
                نوع اللعبة
                <select
                  className="mt-1 w-full rounded-md border px-3 py-2"
                  value={newGameType}
                  onChange={(e) => setNewGameType(e.target.value)}
                >
                  <option value="true_false">صح / خطأ</option>
                  <option value="multiple_choice">اختيار من متعدد</option>
                  <option value="fill_blanks">أكمل الفراغ</option>
                  <option value="image_match">توصيل كلمة بصورة</option>
                  <option value="matching">توصيل كلمات</option>
                  <option value="memory">ذاكرة</option>
                  <option value="letter_order">ترتيب الحروف</option>
                  <option value="sentence_order">ترتيب الجملة</option>
                  <option value="story_sequence">ترتيب القصة</option>
                  <option value="classify">تصنيف / سحب</option>
                  <option value="parsing">إعراب تفاعلي</option>
                  <option value="conjugation">تصريف أفعال</option>
                  <option value="hotspot">اكتشف الصورة</option>
                  <option value="flashcard">بطاقات تعليمية</option>
                  <option value="tracing">تتبع حروف</option>
                  <option value="dialogue">محادثة</option>
                  <option value="assessment">اختبار نهائي</option>
                  <option value="dictation">إملاء (يحتاج صوت)</option>
                  <option value="pronunciation">نطق (يحتاج ميكروفون)</option>
                  <option value="interactive_video">فيديو تفاعلي</option>
                  <option value="custom">مخصص</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm">
                قابل للاستخدام المستقل
                <Switch checked={standalone} onCheckedChange={setStandalone} />
              </label>
              <Button disabled={busy} onClick={() => void addGame()}>
                <Plus size={14} className="ms-1" />
                إضافة لعبة مرتبطة
              </Button>
            </div>

            {editPageId ? (
              <div className="panel space-y-2">
                <h3 className="font-bold">تحرير الصفحة</h3>
                <textarea
                  className="w-full rounded-md border px-3 py-2 min-h-[140px]"
                  value={pageDraft}
                  onChange={(e) => setPageDraft(e.target.value)}
                  dir="rtl"
                />
                <div className="text-sm font-medium">استبدال أيقونة / شخصية</div>
                <AssetPicker
                  onPick={(a) => toast.success(`تم اختيار: ${String(a.name_ar)} — اربطه يدوياً عند الحفظ`)}
                />
                <div className="flex gap-2">
                  <Button onClick={savePageText}>تطبيق النص</Button>
                  <Button variant="outline" onClick={() => setEditPageId(null)}>
                    إلغاء
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="panel text-sm space-y-1">
              <div className="font-bold">{String(lesson.title)}</div>
              <div className="text-muted-foreground">
                {String(lesson.category)} · {String(lesson.age_band)} · {String(lesson.status)}
              </div>
              {lesson.cover_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={String(lesson.cover_url)} alt="" className="mt-2 max-h-40 w-full rounded-xl object-cover" />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
