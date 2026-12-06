import { useMemo, useState } from "react";
import { Puzzle } from "lucide-react";
import { toast } from "sonner";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt, shuffle } from "./game-utils";

import { ui } from "@/lib/i18n";
type Zone = { id: string; label: string; answer: string };

export function DragDropGame({
  title,
  zones,
  lessonId,
  activityId,
  lessonVersion,
}: {
  title: string;
  zones: Zone[];
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const chips = useMemo(() => shuffle(zones.map((z) => ({ id: z.id, word: z.answer }))), [zones]);
  const [pool, setPool] = useState(chips);
  const [placed, setPlaced] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const dropOn = (zoneId: string) => {
    if (done || !selected) return;
    const chip = chips.find((c) => c.id === selected);
    if (!chip) return;
    sound.playTap();
    setPlaced((prev) => {
      const next = { ...prev };
      const displacedId = next[zoneId];
      if (displacedId && displacedId !== selected) {
        const displaced = chips.find((c) => c.id === displacedId);
        if (displaced) setPool((p) => (p.some((x) => x.id === displaced.id) ? p : [...p, displaced]));
      }
      // remove selected from any previous zone
      Object.keys(next).forEach((k) => {
        if (next[k] === selected) delete next[k];
      });
      next[zoneId] = selected;
      return next;
    });
    setPool((p) => p.filter((c) => c.id !== selected));
    setSelected(null);
  };

  const check = async () => {
    if (done) return;
    let score = 0;
    zones.forEach((z) => {
      const chipId = placed[z.id];
      const chip = chips.find((c) => c.id === chipId);
      if (chip?.word === z.answer) score += 1;
    });
    const ok = score === zones.length;
    if (ok) {
      sound.playCorrect();
      sound.playWin();
      setFeedback("correct");
      setDone(true);
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
    try {
      await saveGameAttempt({
        lessonId,
        activityId,
        lessonVersion,
        score,
        maxScore: zones.length,
        source: "kid-drag-drop",
        result: { placed },
      });
      toast.success(`${ui("تم حفظ النتيجة", "Score saved")} ${score}/${zones.length}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <KidGameCard title={title || ui("أسقط في المكان الصحيح", "Drop in the right place")} eyebrow={ui("سحب وإفلات", "Drag and drop")} icon={<Puzzle />}>
      <div className="kid-drop-zones">
        {zones.map((z, i) => {
          const chipId = placed[z.id];
          const chip = chips.find((c) => c.id === chipId);
          return (
            <button key={z.id} type="button" className={`kid-drop-zone tone-${i % 4}`} onClick={() => dropOn(z.id)} disabled={done}>
              <span className="kid-drop-label">{z.label}</span>
              <span className="kid-drop-slot">{chip ? chip.word : ui("أفلت هنا", "Drop here")}</span>
            </button>
          );
        })}
      </div>
      <div className="kid-word-bank">
        {pool.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`kid-word-chip ${selected === c.id ? "selected" : ""}`}
            disabled={done}
            onClick={() => {
              sound.playTap();
              setSelected(c.id);
            }}
          >
            {c.word}
          </button>
        ))}
      </div>
      <div className="kid-actions">
        <button
          type="button"
          className="kid-btn primary"
          onClick={() => void check()}
          disabled={done || Object.keys(placed).length < zones.length}
        >
          {ui("تحقق", "Check")}
        </button>
      </div>
      <FeedbackBanner kind={feedback} />
    </KidGameCard>
  );
}
