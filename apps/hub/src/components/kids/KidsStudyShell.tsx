import type { ReactNode } from "react";
import {
  ageBandFromYears,
  kidsCssVars,
  kidsThemeFor,
  parseKidsAgeBand,
  type KidsAgeBand,
} from "@/lib/kids-themes";

export function resolveLearnerBand(learner: Record<string, unknown> | null | undefined): KidsAgeBand {
  if (!learner) return "7-9";
  const fromApi = parseKidsAgeBand(learner.age_band);
  if (fromApi) return fromApi;
  const years = typeof learner.age_years === "number" ? learner.age_years : null;
  return ageBandFromYears(years, String(learner.learner_kind || ""));
}

/** Soft age-themed shell for /study student home (wider on tablet). */
export function KidsStudyShell({
  band,
  children,
  title,
  subtitle,
}: {
  band: KidsAgeBand;
  children: ReactNode;
  title?: string;
  subtitle?: string;
}) {
  const theme = kidsThemeFor(band);
  const adult = band === "adult";

  return (
    <div
      className="min-h-[70vh] w-full"
      data-kids-band={band}
      style={{
        ...kidsCssVars(theme),
        background: adult
          ? undefined
          : `linear-gradient(180deg, ${theme.bg0} 0%, ${theme.bg1} 40%, ${theme.bg2} 72%, ${theme.bg3} 100%)`,
      }}
    >
      <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 md:max-w-5xl md:space-y-8 md:px-8 md:py-8 lg:max-w-6xl">
        {!adult ? (
          <header
            className="overflow-hidden rounded-b-[28px] px-4 py-5 text-white md:rounded-3xl md:px-6 md:py-6"
            style={{
              background: `linear-gradient(145deg, ${theme.hero0} 0%, ${theme.hero1} 50%, ${theme.hero2} 100%)`,
            }}
          >
            <p className="text-xs font-extrabold uppercase tracking-wide opacity-90">مدرستي · Study</p>
            <h1 className="mt-1 text-2xl font-black md:text-3xl">{title || "لوحة التعلم"}</h1>
            {subtitle ? <p className="mt-2 text-sm opacity-90 md:text-base">{subtitle}</p> : null}
            <span
              className="mt-3 inline-flex rounded-full px-3 py-1 text-[11px] font-extrabold"
              style={{ background: "rgba(255,255,255,0.2)", border: "1px solid rgba(255,255,255,0.35)" }}
            >
              {band}
            </span>
          </header>
        ) : null}
        {children}
      </div>
    </div>
  );
}
