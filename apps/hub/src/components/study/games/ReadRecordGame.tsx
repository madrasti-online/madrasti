import { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2 } from "lucide-react";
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
  const [wordStates, setWordStates] = useState<{ word: string; status: WordStatus }[]>(() =>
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
        setPhase("review");
        setMessage(ui("استمع إلى تسجيلك وقارنه بالصوت الصحيح.", "Listen to your recording and compare it with the correct audio."));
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
      const result = await studyApi.reading.analyze({
        file,
        lesson_id: lessonId,
        activity_id: activityId ?? undefined,
        expected_vocalised: textVocalised,
        mime_type: file.type,
        lesson_version: lessonVersion,
      });
      const comparison = (result.comparison || {}) as Record<string, unknown>;
      const matching = new Set((comparison.matching as string[]) || []);
      const missing = new Set((comparison.missing as string[]) || []);
      const expectedNorm = ((comparison.expected_words as string[]) || []).filter(Boolean);
      const displayWords = textVocalised.split(/\s+/).filter(Boolean);
      const nextStates = displayWords.map((word, i) => {
        const norm = expectedNorm[i] || word.replace(/[\u064B-\u0652\u0670\u0640]/g, "");
        if (matching.has(norm)) return { word, status: "match" as const };
        if (missing.has(norm)) return { word, status: "retry" as const };
        return { word, status: "miss" as const };
      });
      setWordStates(nextStates);
      const matchCount = nextStates.filter((w) => w.status === "match").length;
      const allOk = nextStates.every((w) => w.status === "match");
      setAttempts((a) => a + 1);
      if (allOk) {
        sound.playWin();
        setFeedback("correct");
        setMessage(ui("أحسنت!", "Well done!"));
        setPhase("done");
        await saveGameAttempt({
          lessonId,
          activityId,
          lessonVersion,
          score: matchCount,
          maxScore: Math.max(nextStates.length, 1),
          source: "read-record-word-match",
          result: {
            label: "تطابق الكلمات المقروءة",
            not_pronunciation_accuracy: true,
            attempt_id: result.attempt_id,
            transcript: result.transcript,
          },
        });
      } else {
        sound.playWrong();
        setFeedback("wrong");
        setMessage(
          matchCount === 0
            ? "لم يتم التعرّف على هذه الكلمة بوضوح."
            : "حاول مرة أخرى. استمع إلى الكلمة ثم أعد قراءتها.",
        );
        setPhase("listen");
      }
      toast.message("تطابق الكلمات المقروءة — ليس تقييم مخارج أو تشكيل");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setMessage("حدث خطأ في الشبكة أو التعرّف — لم تُحتسب محاولة ناجحة.");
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
          تطابق الكلمات المقروءة · المحاولة {attempts}/{maxAttempts}
        </p>
        <div className="kid-actions flex flex-wrap justify-center gap-2">
          <button type="button" className="kid-btn" onClick={() => void playReference()} disabled={busy}>
            <Volume2 className="inline-block ms-1" size={16} />
            {ui("استمع إلى القراءة الصحيحة", "Listen to the correct reading")}
          </button>
          <button
            type="button"
            className="kid-btn ghost"
            onClick={() => {
              setPhase("listen");
              setMessage(ui("اقرأ بنفسك ثم سجّل صوتك.", "Read it yourself, then record your voice."));
            }}
            disabled={busy || phase === "done"}
          >
            {ui("اقرأ بنفسك", "Read it yourself")}
          </button>
          {!recording ? (
            <button
              type="button"
              className="kid-btn primary"
              onClick={() => void startRecording()}
              disabled={busy || phase === "done" || attempts >= maxAttempts}
            >
              <Mic className="inline-block ms-1" size={16} />
              {ui("سجّل صوتك", "Record your voice")}
            </button>
          ) : (
            <button type="button" className="kid-btn" onClick={stopRecording}>
              <Square className="inline-block ms-1" size={16} />
              {ui("إيقاف التسجيل", "Stop recording")}
            </button>
          )}
          <button type="button" className="kid-btn" onClick={() => void playMine()} disabled={!blobUrl || busy}>
            {ui("استمع إلى تسجيلك", "Listen to your recording")}
          </button>
          <button type="button" className="kid-btn ghost" onClick={() => void playReference()} disabled={!blobUrl || busy}>
            {ui("قارن التسجيلين", "Compare the two recordings")}
          </button>
          <button type="button" className="kid-btn primary" onClick={() => void submit()} disabled={!blobUrl || busy || phase === "done"}>
            {ui("إرسال التسجيل للمعلم", "Send the recording to the teacher")}
          </button>
          <button
            type="button"
            className="kid-btn ghost"
            onClick={() => {
              setPhase("listen");
              setMessage(ui("أعد المحاولة بعد الاستماع.", "Try again after listening."));
            }}
            disabled={busy || phase === "done"}
          >
            {ui("أعد المحاولة", "Try again")}
          </button>
          {!recordingRequired ? (
            <button type="button" className="kid-btn" onClick={() => void skipWithoutRecord()} disabled={busy}>
              {ui("التالي", "Next")}
            </button>
          ) : null}
        </div>
        <FeedbackBanner kind={feedback} />
      </div>
    </KidGameCard>
  );
}
