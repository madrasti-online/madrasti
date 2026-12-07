/**
 * Self Study navigation helpers — ports of the zip's selfStopAll(), sGo(), selfOpenSlot(),
 * selfParentGate() and selfTranslateText(). No navigation library inside: the app passes its own
 * `go` / handlers, the screens stay presentational.
 */

type Stopper = () => void;
const stoppers = new Set<Stopper>();

/** Audio players / recorders / speech register a stop callback; returns the unregister fn. */
export function registerSelfStopper(stop: Stopper): () => void {
  stoppers.add(stop);
  return () => {
    stoppers.delete(stop);
  };
}

/** selfStopAll(): stop recording, playback timers and speech before leaving a page. */
export function selfStopAll(): void {
  stoppers.forEach((stop) => {
    try {
      stop();
    } catch {
      /* a stopped player may throw; the zip ignores it too */
    }
  });
}

/** sGo(page, extra): stop all audio, apply extra state, then go(page). */
export function sGo<P extends string>(go: (page: P) => void, page: P, extra?: () => void): void {
  selfStopAll();
  extra?.();
  go(page);
}

export type SlotTarget = "" | "r" | "q" | "p" | "a" | string;

/** selfOpenSlot(t): timetable slot → revision / new verses / practice / assessments / lesson. */
export function selfOpenSlot(
  target: SlotTarget,
  h: {
    startQuran: (kind: "revision" | "new") => void;
    goPractice: () => void;
    goAssessments: () => void;
    /** Lesson status (done/current/upcoming/locked) for a lesson id. */
    lessonStatus: (id: string) => string | null;
    currentLessonId: () => string | undefined;
    openLesson: (id: string | undefined) => void;
  },
): void {
  if (target === "r") return h.startQuran("revision");
  if (target === "q") return h.startQuran("new");
  if (target === "p") return h.goPractice();
  if (target === "a") return h.goAssessments();
  if (target) {
    const st = h.lessonStatus(target);
    h.openLesson(st === "done" || st === "current" ? target : h.currentLessonId());
  }
}

/** selfParentGate(action): students get the "Ask a parent" drawer (action text capped at 80). */
export function selfParentGate(action: string, isParent: boolean, openGate: (action: string) => void): boolean {
  if (!isParent) {
    openGate(String(action).slice(0, 80));
    return false;
  }
  return true;
}

/** selfTranslateText(t): Arabic for the Self Study templated strings, or null if none matches. */
export function selfTranslateText(t: string, AR: Record<string, string>): string | null {
  const subs: [RegExp, (...m: string[]) => string][] = [
    [/^Unit (\d+) · (.+)$/, (_, n, v) => "الوحدة " + n + " · " + (AR[v!] || v)],
    [/^Ayah (\d+)$/, (_, n) => "الآية " + n],
    [/^(\d+) of (\d+) completed$/, (_, a, b) => a + " من " + b + " مكتمل"],
    [/^(\d+) min studied this week$/, (_, n) => n + " دقيقة تعلّم هذا الأسبوع"],
    [/^Daily goal · (\d+)\/(\d+) min$/, (_, a, b) => "الهدف اليومي · " + a + "/" + b + " دقيقة"],
    [/^(\d+)-day$/, (_, n) => n + " أيام"],
    [/^(\d+)% complete$/, (_, n) => n + "٪ مكتمل"],
    [/^(\d+) to review$/, (_, n) => n + " للمراجعة"],
    [/^(\d+) stars earned$/, (_, n) => n + " نجمة مكتسبة"],
    [/^(\d+) of 6 lessons completed$/, (_, n) => n + " من ٦ دروس مكتملة"],
    [/^40% · about (\d+) min left$/, (_, n) => "٤٠٪ · نحو " + n + " دقائق متبقية"],
    [/^Surah Al-Mulk · Ayah (\d+)$/, (_, n) => "سورة الملك · الآية " + n],
    [/^Arabic · Week (\d+)$/, (_, n) => "العربية · الأسبوع " + n],
    [/^Arabic · (.+)$/, (_, v) => "العربية · " + (AR[v!] || v)],
    [/^Quran · Ayah (.+)$/, (_, v) => "القرآن · الآية " + v],
    [/^Revision · (.+)$/, (_, v) => "مراجعة · " + (AR[v!] || v)],
    [/^17:(\d+) · (\d+) min$/, (_, a, b) => "١٧:" + a + " · " + b + " دقيقة"],
    [/^Repeat group 1–(\d+)$/, (_, n) => "تكرار المجموعة ١–" + n],
    [/^Lesson · (\d+) min$/, (_, n) => "درس · " + n + " دقائق"],
    [/^Revision checkpoint · (\d+) min$/, (_, n) => "نقطة مراجعة · " + n + " دقائق"],
    [/^Monthly assessment · (\d+) min$/, (_, n) => "تقييم شهري · " + n + " دقيقة"],
    [/^(\d+)% · practise to improve$/, (_, n) => n + "٪ · تدرب للتحسّن"],
  ];
  for (const [r, f] of subs) {
    if (r.test(t)) return t.replace(r, f as (substring: string, ...args: string[]) => string);
  }
  return null;
}
