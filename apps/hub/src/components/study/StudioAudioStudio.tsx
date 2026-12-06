import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { PageTitle } from "@/components/study/StudioPages";
import { studyApi } from "@/lib/study-api";
import { API_BASE } from "@/lib/api";

type RecJob = Record<string, unknown>;

function mediaUrl(url?: string | null) {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("blob:") || url.startsWith("//")) return url;
  const base = API_BASE.replace(/\/api\/v1\/?$/, "");
  return `${base}${url.startsWith("/") ? "" : "/"}${url}`;
}

export function StudioAudioStudio() {
  const [guide, setGuide] = useState(false);
  const [jobs, setJobs] = useState<RecJob[]>([]);
  const [listeningOnly, setListeningOnly] = useState(true);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<RecJob | null>(null);
  const [draftText, setDraftText] = useState("");
  const [savingScript, setSavingScript] = useState(false);
  const [recording, setRecording] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<BlobPart[]>([]);

  const load = async (keepId?: string) => {
    try {
      const res = await studyApi.library.recordingScripts({
        listening_only: listeningOnly,
        q: q.trim() || undefined,
      });
      const list = (res.jobs as RecJob[]) || [];
      setJobs(list);
      const prefer = keepId || (selected ? String(selected.id) : "");
      const hit = prefer ? list.find((j) => String(j.id) === prefer) : null;
      if (hit) {
        setSelected(hit);
        setDraftText(String(hit.text || ""));
      } else if (!prefer) {
        setSelected(null);
        setDraftText("");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listeningOnly]);

  const dirty = useMemo(
    () => selected != null && draftText !== String(selected.text || ""),
    [selected, draftText],
  );

  const savedAudioUrl = mediaUrl(
    (selected?.audio_url as string | undefined) ||
      ((selected?.clip as { public_url?: string } | null | undefined)?.public_url ?? null),
  );
  const listenUrl = blobUrl || savedAudioUrl;

  const selectJob = (j: RecJob) => {
    setSelected(j);
    setDraftText(String(j.text || ""));
    setBlob(null);
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    setBlobUrl(null);
  };

  const saveScript = async (opts?: { markReady?: boolean }) => {
    if (!selected) return;
    const text = draftText.trim();
    if (!text) {
      toast.error("النص فارغ");
      return;
    }
    setSavingScript(true);
    try {
      const res = await studyApi.library.patchRecordingScript(String(selected.id), {
        text,
        mark_ready_to_record: opts?.markReady === true,
      });
      toast.success(res.note_ar || "حُفظ النص");
      await load(String(selected.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingScript(false);
    }
  };

  const startRec = async () => {
    if (!selected) return;
    if (dirty) {
      toast.message("احفظ النص أولاً قبل التسجيل");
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

  const saveAudio = async () => {
    if (!selected || !blob) {
      toast.message("سجّل أو ارفع ملفاً أولاً");
      return;
    }
    if (dirty) {
      toast.message("احفظ النص أولاً قبل حفظ الصوت");
      return;
    }
    try {
      const file = new File([blob], `${String(selected.id)}.webm`, { type: blob.type || "audio/webm" });
      const uploaded = await studyApi.audioLab.upload(file, {
        title_ar: `${String(selected.id)} · ${String(selected.lesson_title || selected.activity_title_ar || "")}`,
        text_vocalised: String(selected.text || draftText || ""),
        category: "الاستماع والمحادثة",
        purpose: `library_human:${String(selected.id)}`,
      });
      const clip = (uploaded as { clip?: { id?: number } }).clip;
      const audioId = Number(clip?.id || 0);
      if (!audioId) throw new Error("لم يُرجع الخادم معرّف الصوت");
      const attached = await studyApi.library.attachRecordingScriptAudio(String(selected.id), {
        audio_id: audioId,
        approve_for_playback: true,
      });
      toast.success(attached.note_ar || "حُفظ ورُبط بالدرس — افتح المعاينة واضغط استمع");
      setBlob(null);
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      setBlobUrl(null);
      await load(String(selected.id));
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
      <PageTitle title="استوديو التسجيل البشري" description="اقرأ النص · عدّله · استمع · سجّل">
        <GuideButton onClick={() => setGuide(true)} />
        <Button variant="outline" onClick={() => void load(selected ? String(selected.id) : undefined)}>
          تحديث
        </Button>
      </PageTitle>

      <div className="mb-3 flex flex-wrap items-center gap-3" dir="rtl">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={listeningOnly} onCheckedChange={setListeningOnly} />
          الاستماع والمحادثة فقط
        </label>
        <input
          className="min-w-[220px] flex-1 rounded-md border px-3 py-2 text-sm"
          placeholder="بحث: MAD-AR / عنوان / نص"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void load(selected ? String(selected.id) : undefined);
          }}
        />
        <Button variant="outline" onClick={() => void load(selected ? String(selected.id) : undefined)}>
          بحث
        </Button>
        <span className="text-xs text-muted-foreground">{jobs.length} نص</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2" dir="rtl">
        <div className="panel space-y-3">
          <div className="max-h-[640px] space-y-2 overflow-auto">
            {jobs.map((j) => (
              <button
                key={`${j.lesson_id}-${j.id}`}
                type="button"
                className={`w-full rounded-lg border p-3 text-right text-sm ${
                  selected?.id === j.id ? "border-primary bg-primary/5" : ""
                }`}
                onClick={() => selectJob(j)}
              >
                <div className="font-medium">
                  {String(j.external_id || j.activity_id || "")} · {String(j.id)}
                </div>
                <div className="text-xs text-muted-foreground">
                  رقم الدرس:{" "}
                  {String(
                    j.رقم_الدرس ||
                      j.lesson_numbers_ar ||
                      (Array.isArray(j.lesson_ids) && j.lesson_ids.length
                        ? (j.lesson_ids as unknown[]).join("، ")
                        : j.lesson_id || "—"),
                  )}{" "}
                  · {String(j.lesson_title || j.activity_title_ar || "")} ·{" "}
                  {String(j.recording_status || "")}
                  {j.audio_url || (j.clip as { public_url?: string } | null)?.public_url ? " · صوت موجود" : " · بدون صوت"}
                </div>
                <div className="mt-2 whitespace-pre-wrap font-bold leading-7" dir="rtl">
                  {String(j.text || "")}
                </div>
              </button>
            ))}
            {!jobs.length ? (
              <p className="text-sm text-muted-foreground">لا نصوص تسجيل في قاعدة البيانات لهذا الفلتر.</p>
            ) : null}
          </div>
        </div>

        <div className="panel space-y-3">
          {!selected ? (
            <p className="text-sm text-muted-foreground">اختر نصاً من القائمة لعرضه وتعديله والاستماع إليه.</p>
          ) : (
            <>
              <div>
                <h2 className="text-lg font-bold">{String(selected.lesson_title || selected.card_label_ar)}</h2>
                <p className="text-xs text-muted-foreground">
                  {String(selected.external_id || selected.activity_id || "")} · رقم الدرس:{" "}
                  {String(
                    selected.رقم_الدرس ||
                      selected.lesson_numbers_ar ||
                      (Array.isArray(selected.lesson_ids) && selected.lesson_ids.length
                        ? (selected.lesson_ids as unknown[]).join("، ")
                        : selected.lesson_id || "—"),
                  )}{" "}
                  · {String(selected.category || "")} · حالة النص: {String(selected.script_status || "—")}
                </p>
                <a
                  className="text-xs text-primary underline"
                  href={`/study/lesson/${selected.lesson_id}?preview=1&from=studio`}
                  target="_blank"
                  rel="noreferrer"
                >
                  معاينة الدرس
                </a>
              </div>

              <label className="block text-sm font-semibold">نص التسجيل (قابل للتعديل)</label>
              <textarea
                className="min-h-[180px] w-full rounded-md border px-3 py-3 text-base leading-8"
                dir="rtl"
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void saveScript()} disabled={!dirty || savingScript}>
                  حفظ النص
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void saveScript({ markReady: true })}
                  disabled={!draftText.trim() || savingScript}
                >
                  حفظ واعتماد للتسجيل
                </Button>
                {dirty ? <span className="self-center text-xs text-amber-700">تعديلات غير محفوظة</span> : null}
              </div>

              <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                <div className="text-sm font-semibold">الاستماع</div>
                {listenUrl ? (
                  <audio key={listenUrl} controls src={listenUrl} className="w-full" />
                ) : (
                  <p className="text-sm text-muted-foreground">لا يوجد صوت محفوظ بعد لهذا النص.</p>
                )}
              </div>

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
                    if (blobUrl) URL.revokeObjectURL(blobUrl);
                    setBlobUrl(null);
                  }}
                >
                  مسح مسودة الصوت
                </Button>
                <Button onClick={() => void saveAudio()} disabled={!blob}>
                  حفظ الصوت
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
            </>
          )}
        </div>
      </div>

      <GuideDrawer open={guide} onOpenChange={setGuide} title="استوديو التسجيل">
        <ol className="list-decimal space-y-2 pr-5 text-sm">
          <li>اختر نص الاستماع من القائمة — النص الكامل يظهر مباشرة.</li>
          <li>عدّل النص في المربع ثم اضغط «حفظ النص».</li>
          <li>استمع للصوت الموجود إن وُجد، أو سجّل/ارفع صوتاً جديداً ثم احفظه.</li>
        </ol>
      </GuideDrawer>
    </>
  );
}
