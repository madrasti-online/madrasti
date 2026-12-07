import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import {
  ageBandFromYears,
  kidsThemeFor,
  parseKidsAgeBand,
  type KidsAgeBand,
  type KidsThemeTokens,
} from "./kidsThemes";

type KidsThemeState = {
  /** True only for student role — teachers/parents stay off. */
  enabled: boolean;
  band: KidsAgeBand;
  theme: KidsThemeTokens;
  starCount: number;
  setStarCount: (n: number) => void;
  refresh: () => void;
};

const KidsThemeContext = createContext<KidsThemeState | null>(null);

type LearnerMe = {
  learner: {
    age_band?: string | null;
    age_years?: number | null;
    learner_kind?: string | null;
    date_of_birth?: string | null;
  } | null;
};

/**
 * The design zip has no kids themes (students get Playful / Clean styles instead), so the kids
 * look is switched off. Flip this to bring the old kids themes back.
 */
export const KIDS_THEME_ENABLED = false;

export function KidsThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, role } = useAuth();
  const enabled = KIDS_THEME_ENABLED && role === "student";
  const [band, setBand] = useState<KidsAgeBand>("7-9");
  const [starCount, setStarCount] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled || !user) {
      setBand("7-9");
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const me = await api<LearnerMe>("/modules/self_study/learners/me");
        if (cancelled) return;
        const learner = me.learner;
        if (learner) {
          const fromApi = parseKidsAgeBand(learner.age_band || undefined);
          if (fromApi) {
            setBand(fromApi);
            return;
          }
          setBand(ageBandFromYears(learner.age_years, learner.learner_kind));
          return;
        }
      } catch {
        /* school students may have no self-study learner */
      }
      if (!cancelled) setBand("7-9");
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, user?.id, tick]);

  const value = useMemo<KidsThemeState>(
    () => ({
      enabled,
      band: enabled ? band : "adult",
      theme: kidsThemeFor(enabled ? band : "adult"),
      starCount,
      setStarCount,
      refresh: () => setTick((n) => n + 1),
    }),
    [enabled, band, starCount],
  );

  return <KidsThemeContext.Provider value={value}>{children}</KidsThemeContext.Provider>;
}

export function useKidsTheme() {
  const ctx = useContext(KidsThemeContext);
  if (!ctx) {
    const theme = kidsThemeFor("adult");
    return {
      enabled: false,
      band: "adult" as KidsAgeBand,
      theme,
      starCount: 0,
      setStarCount: (_n: number) => undefined,
      refresh: () => undefined,
    };
  }
  return ctx;
}
