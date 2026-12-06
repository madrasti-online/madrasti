import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { mediaUrl } from "@/lib/api";

type Props = {
  audioUrl?: string | null;
  label?: string;
  hint?: string;
  size?: "md" | "lg";
  className?: string;
  autoPlay?: boolean;
};

/** Compact clean listen control (design B). */
export function KidSpeakButton({
  audioUrl,
  label = "استمع",
  hint = "مرة أو مرتين ثم أجب",
  size = "lg",
  className,
  autoPlay = false,
}: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const src = (mediaUrl(String(audioUrl || "")) || String(audioUrl || "")).trim();

  useEffect(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(false);
    if (!src) return;
    const a = new Audio(src);
    audioRef.current = a;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onEnded);
    if (autoPlay) void a.play().catch(() => undefined);
    return () => {
      a.pause();
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onEnded);
      audioRef.current = null;
    };
  }, [src, autoPlay]);

  const toggle = () => {
    if (!src) {
      toast.message("لا يوجد مقطع صوتي بعد");
      return;
    }
    const el = audioRef.current;
    if (!el) {
      toast.error("تعذّر تشغيل الصوت");
      return;
    }
    if (el.paused) void el.play().catch(() => toast.error("تعذّر تشغيل الصوت"));
    else el.pause();
  };

  const replay = () => {
    const el = audioRef.current;
    if (!el || !src) {
      toast.message("لا يوجد مقطع صوتي بعد");
      return;
    }
    el.currentTime = 0;
    void el.play().catch(() => toast.error("تعذّر تشغيل الصوت"));
  };

  return (
    <div className={`kid-speak-b ${size === "md" ? "is-md" : ""} ${playing ? "is-playing" : ""} ${className || ""}`}>
      <button
        type="button"
        className="kid-speak-b-play"
        onClick={toggle}
        aria-label={playing ? "إيقاف الصوت" : label}
        disabled={!src}
      >
        {playing ? <Pause size={22} /> : <Play size={22} />}
      </button>
      <div className="kid-speak-b-meta">
        <strong>{playing ? "إيقاف" : label}</strong>
        <span>{src ? hint : "الصوت غير جاهز بعد"}</span>
      </div>
      {src ? (
        <button type="button" className="kid-speak-b-again" onClick={replay} aria-label="إعادة">
          <RotateCcw size={15} />
          إعادة
        </button>
      ) : null}
    </div>
  );
}
