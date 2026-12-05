import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { PageTitle } from "@/components/study/StudioPages";
import { studyApi } from "@/lib/study-api";

type RecJob = Record<string, unknown>;

export function StudioAudioStudio() {
  const [guide, setGuide] = useState(false);
  const [jobs, setJobs] = useState<RecJob[]>([]);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<RecJob | null>(null);
  const [recording, setRecording] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<BlobPart[]>([]);

  const load = async () => {
    try {
      const res = await studyApi.library.recordingQueue();
      setJobs((res.jobs as RecJob[]) || []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = jobs.filter((j) => {
    const hay = `${j.activity_id} ${j.activity_title_ar} ${j.text} ${j.id}`.toLowerCase();
    return !q.trim() || hay.includes(q.trim().toLowerCase());
  });

  const startRec = async () => {
    if (!selected) return;
    if (String(selected.script_status || "") !== "ready_to_record" && selected.must_review_before_recording) {
      toast.message("النص بانتظار موافقة التشكيل قبل التسجيل");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size) chunks.current.push(ev.data);
      };
      mr.onstop = () => {
        const b = new Blob(chunks.current, { type: "audio/webm" });
        setBlob(b);
        setBlobUrl(URL.createObjectURL(b));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRef.current = mr;
      mr.start();
      setRecording(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر الوصول للميكروفون");
    }
  };

  const stopRec = () => {
    mediaRef.current?.stop();
    setRecording(false);
  };

  const save = async () => {
    if (!selected || !blob) {
      toast.message("سجّل أو ارفع ملفاً أولاً");
      return;
    }
    try {
      const file = new File([blob], `${String(selected.id)}.webm`, { type: blob.type || "audio/webm" });
      await studyApi.audioLab.upload(file, {
        title_ar: `${String(selected.id)} · ${String(selected.activity_title_ar || "")}`,
        text_vocalised: String(selected.text || ""),
        category: "القراءة",
        purpose: `library_human:${String(selected.id)}`,
      });
      toast.success("حُفظ التسجيل الخام — المعالجة/المحاذاة تحتاج مراجعة بشرية");
      setBlob(null);
      setBlobUrl(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const onFile = (file: File | null) => {
    if (!file) return;
    setBlob(file);
    setBlobUrl(URL.createObjectURL(file));
  };

  return (
    <>
      <PageTitle title="استوديو التسجيل البشري" description="Record / Stop / Listen / Re-record / Save — بلا TTS عربي">
        <GuideButton onClick={() => setGuide(true)} />
        <Button variant="outline" onClick={() => void load()}>
          تحديث الطابور
        </Button>
      </PageTitle>

      <div className="grid gap-4 lg:grid-cols-2" dir="rtl">
        <div className="panel space-y-3">
          <input
            className="w-full rounded-md border px-3 py-2 text-sm"
            placeholder="بحث: مستوى / قسم / نص / نشاط"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="max-h-[520px] space-y-2 overflow-auto">
            {filtered.slice(0, 80).map((j) => (
              <button
                key={String(j.id)}
                type="button"
                className={`w-full rounded-lg border p-2 text-right text-sm ${selected?.id === j.id ? "border-primary bg-primary/5" : ""}`}
                onClick={() => {
                  setSelected(j);
                  setBlob(null);
                  setBlobUrl(null);
                }}
              >
                <div className="font-medium">{String(j.id)}</div>
                <div className="text-xs text-muted-foreground">
                  {String(j.activity_title_ar || "")} · {String(j.recording_status || "")} · محاذاة{" "}
                  {String(j.alignment_status || "")}
                </div>
                <div className="mt-1 font-bold" dir="rtl">
                  {String(j.text || "")}
                </div>
              </button>
            ))}
            {!filtered.length ? <p className="text-sm text-muted-foreground">لا مهام — استورد الدفعة أولاً.</p> : null}
          </div>
        </div>

        <div className="panel space-y-3">
          {!selected ? (
            <p className="text-sm text-muted-foreground">اختر مهمة تسجيل.</p>
          ) : (
            <>
              <h2 className="font-bold">{String(selected.card_label_ar || selected.text)}</h2>
              <p className="text-sm leading-7">{String(selected.text)}</p>
              <p className="text-xs text-muted-foreground">{String(selected.recording_note_ar || "")}</p>
              <p className="text-xs">
                حالة النص: {String(selected.script_status)} · مطلوب للنشاط:{" "}
                {selected.required_for_activity ? "نعم" : "لا"}
              </p>
              <div className="flex flex-wrap gap-2">
                {!recording ? (
                  <Button onClick={() => void startRec()}>تسجيل</Button>
                ) : (
                  <Button variant="destructive" onClick={stopRec}>
                    إيقاف
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() => {
                    setBlob(null);
                    setBlobUrl(null);
                  }}
                >
                  إعادة تسجيل
                </Button>
                <Button onClick={() => void save()} disabled={!blob}>
                  حفظ
                </Button>
                <label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-2 text-sm">
                  رفع ملف
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => onFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              {blobUrl ? <audio controls src={blobUrl} className="w-full" /> : null}
              <p className="text-xs text-muted-foreground">
                المعالجة تحفظ الأصل كما هو؛ النسخة المشتقة قد تقطع صمت الحواف فقط دون حذف الوقفات الطبيعية أو تغيير النهايات الإعرابية.
                محاذاة Deepgram اقتراح فقط — لا تُعتمد دون تحقق بشري على تسجيل حقيقي.
              </p>
            </>
          )}
        </div>
      </div>

      <GuideDrawer open={guide} onOpenChange={setGuide} title="استوديو التسجيل">
        <ol className="list-decimal space-y-2 pr-5 text-sm">
          <li>لا يُستخدم توليد صوت عربي بالذكاء الاصطناعي في Run 01.</li>
          <li>النص يجب أن يُراجع قبل التسجيل عندما تكون الحالة pending.</li>
          <li>احفظ الخام، عالج بلطف، ثم راجع المحاذاة يدوياً.</li>
        </ol>
      </GuideDrawer>
    </>
  );
}
