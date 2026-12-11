import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Volume2, VolumeX, Star } from "lucide-react";

import { ui } from "@/lib/i18n";
type SoundApi = {
  muted: boolean;
  toggleMute: () => void;
  playCorrect: () => void;
  playWrong: () => void;
  playTap: () => void;
  playWin: () => void;
};

const SoundCtx = createContext<SoundApi | null>(null);

export function useKidSound() {
  const ctx = useContext(SoundCtx);
  if (!ctx) {
    return {
      muted: true,
      toggleMute: () => undefined,
      playCorrect: () => undefined,
      playWrong: () => undefined,
      playTap: () => undefined,
      playWin: () => undefined,
    } satisfies SoundApi;
  }
  return ctx;
}

function beep(ctx: AudioContext, freq: number, duration: number, type: OscillatorType = "sine", gain = 0.04) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.value = gain;
  osc.connect(g);
  g.connect(ctx.destination);
  const now = ctx.currentTime;
  g.gain.setValueAtTime(gain, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function KidSoundProvider({ children }: { children: ReactNode }) {
  const [muted, setMuted] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);

  const ensure = () => {
    if (typeof window === "undefined") return null;
    if (!audioRef.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioRef.current = new AC();
    }
    return audioRef.current;
  };

  const api = useMemo<SoundApi>(
    () => ({
      muted,
      toggleMute: () => setMuted((m) => !m),
      playCorrect: () => {
        if (muted) return;
        const ctx = ensure();
        if (!ctx) return;
        void ctx.resume();
        beep(ctx, 660, 0.12, "triangle", 0.05);
        setTimeout(() => beep(ctx, 880, 0.16, "triangle", 0.05), 90);
      },
      playWrong: () => {
        if (muted) return;
        const ctx = ensure();
        if (!ctx) return;
        void ctx.resume();
        beep(ctx, 220, 0.18, "sawtooth", 0.03);
      },
      playTap: () => {
        if (muted) return;
        const ctx = ensure();
        if (!ctx) return;
        void ctx.resume();
        beep(ctx, 520, 0.05, "square", 0.02);
      },
      playWin: () => {
        if (muted) return;
        const ctx = ensure();
        if (!ctx) return;
        void ctx.resume();
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(ctx, f, 0.14, "triangle", 0.05), i * 110));
      },
    }),
    [muted],
  );

  return <SoundCtx.Provider value={api}>{children}</SoundCtx.Provider>;
}

export function MuteButton() {
  const { muted, toggleMute } = useKidSound();
  return (
    <button type="button" className="kid-mute" onClick={toggleMute} aria-label={muted ? ui("تشغيل الصوت", "Turn sound on") : ui("كتم الصوت", "Mute")}>
      {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
      <span>{muted ? ui("صامت", "Muted") : ui("صوت", "Sound")}</span>
    </button>
  );
}

export function StarsBurst({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="kid-stars" aria-hidden>
      {Array.from({ length: 6 }).map((_, i) => (
        <Star key={i} className={`kid-star kid-star-${i}`} fill="currentColor" />
      ))}
    </div>
  );
}

export function FeedbackBanner({
  kind,
  correctText = ui("أحسنت! إجابة رائعة ⭐", "Well done! Great answer ⭐"),
  wrongText = ui("إجابة غير صحيحة — سُجّلت في التقرير، يمكنك المتابعة", "Not correct — it is recorded in your report, you can continue"),
}: {
  kind: "correct" | "wrong" | null;
  correctText?: string;
  wrongText?: string;
}) {
  if (!kind) return null;
  return (
    <div className={`kid-feedback ${kind}`}>
      <StarsBurst show={kind === "correct"} />
      <span>{kind === "correct" ? correctText : wrongText}</span>
    </div>
  );
}

export function KidGameCard({
  title,
  eyebrow,
  children,
  icon,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <section className="kid-game lt-game-shell" dir="rtl">
      <header className="kid-game-head lt-game-head">
        <div className="kid-game-title lt-game-title">
          {icon ? <span className="kid-game-icon lt-game-icon">{icon}</span> : null}
          <div>
            {eyebrow ? <div className="kid-eyebrow lt-game-eyebrow">{eyebrow}</div> : null}
            <h2 className="lt-game-heading">{title}</h2>
          </div>
        </div>
        <MuteButton />
      </header>
      <div className="kid-game-body lt-game-body">{children}</div>
    </section>
  );
}

export function useAutoClearFeedback(ms = 1600) {
  const [feedback, setFeedback] = useState<"correct" | "wrong" | null>(null);
  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), ms);
    return () => window.clearTimeout(t);
  }, [feedback, ms]);
  return { feedback, setFeedback };
}
