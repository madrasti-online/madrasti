import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

const MIN_SCALE = 0.3;

/**
 * Shrinks its content (CSS transform) so it always fits the available height —
 * no scrolling inside the lesson. Content is only ever scaled down, never up.
 * The content is laid out at a wider width (width / scale) so text reflows and
 * the visual result fills the stage instead of leaving empty side margins.
 */
export function FitStage({
  children,
  className,
  enabled = true,
  stageRef,
}: {
  children: ReactNode;
  className?: string;
  enabled?: boolean;
  stageRef?: RefObject<HTMLDivElement | null>;
}) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const setOuter = (el: HTMLDivElement | null) => {
    outerRef.current = el;
    if (stageRef) stageRef.current = el;
  };

  useLayoutEffect(() => {
    if (!enabled) return;
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    let raf = 0;
    let busy = false;

    const apply = (w: number, s: number, h: number, avail: number) => {
      const ty = Math.max(0, (avail - h * s) / 2);
      inner.style.width = `${w}px`;
      inner.style.transform = `translate(-50%, ${ty}px) scale(${s})`;
    };

    const fit = () => {
      if (busy) return;
      busy = true;
      try {
        const avail = outer.clientHeight;
        const ow = outer.clientWidth;
        if (avail <= 0 || ow <= 0) return;
        inner.style.transform = "none";
        inner.style.width = `${ow}px`;
        let h = inner.offsetHeight;
        let s = 1;
        if (h > avail) {
          for (let i = 0; i < 6; i++) {
            s = Math.min(1, Math.max(MIN_SCALE, avail / h));
            inner.style.width = `${ow / s}px`;
            h = inner.offsetHeight;
            if (h * s <= avail + 0.5) break;
          }
          s = Math.min(s, Math.max(MIN_SCALE, avail / h));
        }
        apply(ow / s, s, h, avail);
        outer.style.overflowY = h * s <= avail + 1 ? "hidden" : "auto";
      } finally {
        busy = false;
      }
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    };

    fit();
    const ro = new ResizeObserver(schedule);
    ro.observe(outer);
    ro.observe(inner);
    const mo = new MutationObserver(schedule);
    mo.observe(inner, { childList: true, subtree: true, characterData: true });
    inner.addEventListener("load", schedule, true);
    window.addEventListener("resize", schedule);
    void document.fonts?.ready?.then(schedule);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      inner.removeEventListener("load", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [enabled]);

  if (!enabled) {
    return (
      <div ref={setOuter} className={className} dir="rtl">
        {children}
      </div>
    );
  }
  return (
    <div ref={setOuter} className={`${className ?? ""} kid-fit-stage`} dir="rtl">
      <div ref={innerRef} className="kid-fit-inner">
        {children}
      </div>
    </div>
  );
}
