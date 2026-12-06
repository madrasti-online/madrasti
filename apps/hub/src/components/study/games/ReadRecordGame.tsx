import { useEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, Mic, Play, RotateCcw, Send, SkipForward, Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { mediaUrl } from "@/lib/api";
import { studyApi } from "@/lib/study-api";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt } from "./game-utils";

import { ui } from "@/lib/i18n";
type Common = {
  title: string;
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
};

type WordStatus = "match" | "retry" | "miss" | "pending";

function statusColor(s: WordStatus) {
  if (s === "match") return "bg-emerald-100 text-emerald-900 border-emerald-300";
  if (s === "retry") return "bg-amber-100 text-amber-900 border-amber-300";
  if (s === "miss") return "bg-slate-200 text-slate-600 border-slate-300";
  return "bg-white text-foreground border-border";
}

type Tone = "default" | "primary" | "danger";

const TONE: Record<Tone, string> = {
  default: "bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50",
  primary: "bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700",
  danger: "bg-red-600 text-white border-red-700 hover:bg-red-700",
};

/** Compact round icon button with a small caption underneath. */
function IconBtn({
  icon,
  label,
  onClick,
  disabled,
  tone = "default",
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: Tone;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex w-[72px] flex-col items-center gap-1 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span
        className={`grid h-11 w-11 place-items-center rounded-full border-2 shadow-sm transition active:scale-95 ${TONE[tone]}`}
      >
        {icon}
      </span>
      <span className="text-[11px] font-bold leading-tight text-muted-foreground">{label}</span>
    </button>
  );
}

function Group({ children }: { children: ReactNode }) {
  return <div className="flex items-start gap-2">{children}</div>;
}

export function ReadRecordGame({
  title,
  lessonId,
  activityId,
  lessonVersion,
  textVocalised,
  imageUrl,
  referenceAudioUrl,
  maxAttempts = 5,
  recordingRequired = true,
}: Common & {
  textVocalised: string;
  imageUrl?: string;
  referenceAudioUrl?: string;
  maxAttempts?: number;
  recordingRequired?: boolean;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const [phase, setPhase] = useState<"listen" | "record" | "review" | "done">("listen");
  const [recording, setRecording] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [message, setMessage] = useState(ui("استمع إلى الصوت الصحيح ثم سجّل قراءتك.", "Listen to the correct audio, then record your reading."));
  const [wordStates] = useState<{ word: string; status: WordStatus }[]>(() =>
    textVocalised.split(/\s+/).filter(Boolean).map((word) => ({ word, status: "pending" })),
  );
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const refAudio = useRef<HTMLAudioElement | null>(null);
  const myAudio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      mediaRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, [blobUrl]);

  const playReference = async () => {
    if (!referenceAudioUrl) {
      toast.message(ui("لا يوجد صوت مرجعي معتمد بعد — استمع للمعلم أو أعد المحاولة لاحقاً", "No approved reference audio yet — listen to your teacher or try again later"));
      return;
    }
    try {
      if (!refAudio.current) refAudio.current = new Audio(mediaUrl(referenceAudioUrl) || referenceAudioUrl);
      refAudio.current.currentTime = 0;
      await refAudio.current.play();
      setMessage(ui("استمع مرة أخرى إن احتجت، ثم سجّل صوتك.", "Listen again if you need to, then record your voice."));
    } catch {
      toast.error(ui("تعذّر تشغيل الصوت المرجعي", "Could not play the reference audio"));
    }
  };

  const startRecording = async () => {
    if (attempts >= maxAttempts) {
      toast.error(ui("وصلت إلى الحد الأقصى للمحاولات", "You reached the maximum number of attempts"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (!blob.size) {
          toast.error(ui("التسجيل فارغ — حاول مرة أخرى", "The recording is empty — try again"));
          setRecording(false);
          return;
        }
        blobRef.current = blob;
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        setBlobUrl(URL.createObjectURL(blob));
        setAttempts((a) => a + 1);
        setPhase("review");
        setMessage(ui("استمع إلى تسجيلك ثم أرسله إلى المعلم.", "Listen to your recording, then send it to the teacher."));
      };
      mediaRef.current = rec;
      rec.start();
      setRecording(true);
      setPhase("record");
      setMessage(ui("اقرأ النص بصوت واضح…", "Read the text clearly…"));
      sound.playTap();
    } catch {
      toast.error(ui("يلزم السماح بالميكروفون للمتابعة", "Allow the microphone to continue"));
    }
  };

  const stopRecording = () => {
    if (mediaRef.current && recording) {
      mediaRef.current.stop();
      setRecording(false);
    }
  };

  const playMine = async () => {
    if (!blobUrl) return;
    try {
      if (!myAudio.current) myAudio.current = new Audio(blobUrl);
      else myAudio.current.src = blobUrl;
      myAudio.current.currentTime = 0;
      await myAudio.current.play();
    } catch {
      toast.error(ui("تعذّر تشغيل تسجيلك", "Could not play your recording"));
    }
  };

  const submit = async () => {
    if (!blobRef.current) {
      toast.error(ui("لا يوجد تسجيل", "There is no recording"));
      return;
    }
    setBusy(true);
    try {
      const file = new File([blobRef.current], "reading.webm", {
        type: blobRef.current.type || "audio/webm",
      });
      // Sent as-is to the teacher — no automatic comparison with the text.
      const result = await studyApi.reading.submit({
        file,
        lesson_id: lessonId,
        activity_id: activityId ?? undefined,
        lesson_version: lessonVersion,
      });
      sound.playWin();
      setFeedback("correct");
      setMessage(ui("تم إرسال تسجيلك إلى المعلم.", "Your recording was sent to the teacher."));
      setPhase("done");
      await saveGameAttempt({
        lessonId,
        activityId,
        lessonVersion,
        score: 1,
        maxScore: 1,
        source: "read-record-submitted",
        result: {
          pending_teacher_review: true,
          recording_attempt_id: result.attempt_id,
        },
      });
      toast.success(ui("تم إرسال التسجيل إلى المعلم", "Recording sent to the teacher"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setMessage(ui("تعذّر إرسال التسجيل — حاول مرة أخرى.", "Could not send the recording — try again."));
    } finally {
      setBusy(false);
    }
  };

  const skipWithoutRecord = async () => {
    if (recordingRequired) {
      toast.error(ui("التسجيل مطلوب في هذا النشاط", "A recording is required in this activity"));
      return;
    }
    await saveGameAttempt({
      lessonId,
      activityId,
      lessonVersion,
      score: 0,
      maxScore: 1,
      source: "read-record-skipped",
    });
    setPhase("done");
  };

  const locked = busy || phase === "done";
  const iconSize = 18;

  return (
    <KidGameCard title={title} eyebrow={ui("اقرأ وسجّل صوتك", "Read and record your voice")} icon={<Mic />}>
      <div className="space-y-4" dir="rtl">
        {imageUrl ? (
          <img src={mediaUrl(imageUrl) || imageUrl} alt="" className="mx-auto max-h-48 rounded-xl object-contain" />
        ) : null}
        <p className="text-center text-2xl sm:text-3xl leading-relaxed font-bold tracking-wide px-2">{textVocalised}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {wordStates.map((w, i) => (
            <span key={`${w.word}-${i}`} className={`rounded-lg border px-2 py-1 text-lg ${statusColor(w.status)}`}>
              {w.word}
            </span>
          ))}
        </div>
        <p className="text-center text-sm text-muted-foreground">{message}</p>
        <p className="text-center text-xs text-muted-foreground">
          {ui("المحاولة", "Attempt")} {attempts}/{maxAttempts}
        </p>

        <div className="flex flex-wrap items-start justify-center gap-x-4 gap-y-3 rounded-2xl border border-border bg-white/60 px-3 py-3">
          <Group>
            <IconBtn
              icon={<Volume2 size={iconSize} />}
              label={ui("شغّل", "Play")}
              onClick={() => void playReference()}
              disabled={busy}
            />
          </Group>

          <span className="hidden self-center text-border sm:block">|</span>

          <Group>
            <IconBtn
              icon={<BookOpen size={iconSize} />}
              label={ui("اقرأ بنفسك", "Read yourself")}
              onClick={() => {
                setPhase("listen");
                setMessage(ui("اقرأ بنفسك ثم سجّل صوتك.", "Read it yourself, then record your voice."));
              }}
              disabled={locked}
            />
            {!recording ? (
              <IconBtn
                icon={<Mic size={iconSize} />}
                label={ui("سجّل", "Record")}
                tone="primary"
                onClick={() => void startRecording()}
                disabled={locked || attempts >= maxAttempts}
              />
            ) : (
              <IconBtn
                icon={<Square size={iconSize} />}
                label={ui("إيقاف", "Stop")}
                tone="danger"
                onClick={stopRecording}
              />
            )}
          </Group>

          <span className="hidden self-center text-border sm:block">|</span>

          <Group>
            <IconBtn
              icon={<Play size={iconSize} />}
              label={ui("تسجيلي", "My recording")}
              onClick={() => void playMine()}
              disabled={!blobUrl || busy}
            />
            <IconBtn
              icon={<RotateCcw size={iconSize} />}
              label={ui("أعد", "Retry")}
              onClick={() => {
                setPhase("listen");
                setMessage(ui("أعد المحاولة بعد الاستماع.", "Try again after listening."));
              }}
              disabled={locked}
            />
          </Group>

          <span className="hidden self-center text-border sm:block">|</span>

          <Group>
            <IconBtn
              icon={<Send size={iconSize} />}
              label={ui("أرسل للمعلم", "Send to teacher")}
              tone="primary"
              onClick={() => void submit()}
              disabled={!blobUrl || locked}
            />
            {!recordingRequired ? (
              <IconBtn
                icon={<SkipForward size={iconSize} />}
                label={ui("التالي", "Next")}
                onClick={() => void skipWithoutRecord()}
                disabled={busy}
              />
            ) : null}
          </Group>
        </div>
        <FeedbackBanner kind={feedback} />
      </div>
    </KidGameCard>
  );
}
