import type { CSSProperties } from "react";

/** Age-band kids themes for /study student surfaces (matches mobile + design preview). */

export type KidsAgeBand = "4-6" | "7-9" | "10-12" | "13-16" | "adult";

export type KidsThemeTokens = {
  band: KidsAgeBand;
  bg0: string;
  bg1: string;
  bg2: string;
  bg3: string;
  hero0: string;
  hero1: string;
  hero2: string;
  cta: string;
  ctaInk: string;
  ctaShadow: string;
  navOn: string;
  cardBorder: string;
  ink: string;
  muted: string;
  playful: boolean;
  showStars: boolean;
};

const THEMES: Record<KidsAgeBand, Omit<KidsThemeTokens, "band">> = {
  "4-6": {
    bg0: "#FFE8D6",
    bg1: "#FFF3E8",
    bg2: "#FFF9F0",
    bg3: "#FFEFD9",
    hero0: "#E8914A",
    hero1: "#F0A35C",
    hero2: "#F5C06A",
    cta: "#FF8A5B",
    ctaInk: "#4A2410",
    ctaShadow: "#d96a3e",
    navOn: "#FFD7B8",
    cardBorder: "#f0d5bc",
    ink: "#4A2410",
    muted: "#8A6A50",
    playful: true,
    showStars: true,
  },
  "7-9": {
    bg0: "#D8F3EE",
    bg1: "#EEF9F6",
    bg2: "#FFF9EF",
    bg3: "#E8F5E4",
    hero0: "#0a5f68",
    hero1: "#11818F",
    hero2: "#1aa39a",
    cta: "#E5B445",
    ctaInk: "#3D3114",
    ctaShadow: "#c9a23a",
    navOn: "#B8E4DE",
    cardBorder: "#cfe4e0",
    ink: "#1A353F",
    muted: "#6B818A",
    playful: true,
    showStars: true,
  },
  "10-12": {
    bg0: "#D6E8F8",
    bg1: "#EAF3FB",
    bg2: "#F5F9FD",
    bg3: "#E0EDF8",
    hero0: "#2A5F8F",
    hero1: "#3A78B0",
    hero2: "#5A9AD0",
    cta: "#3A78B0",
    ctaInk: "#FFFFFF",
    ctaShadow: "#2A5F8F",
    navOn: "#C5DCF0",
    cardBorder: "#c5d6e8",
    ink: "#1A353F",
    muted: "#5A7088",
    playful: true,
    showStars: true,
  },
  "13-16": {
    bg0: "#E6EBE8",
    bg1: "#F2F5F3",
    bg2: "#F7F8F6",
    bg3: "#E8ECE9",
    hero0: "#2F4A45",
    hero1: "#3D5C55",
    hero2: "#527A70",
    cta: "#3D5C55",
    ctaInk: "#FFFFFF",
    ctaShadow: "#2F4A45",
    navOn: "#D5E0DC",
    cardBorder: "#d0d8d4",
    ink: "#1A353F",
    muted: "#6B818A",
    playful: false,
    showStars: false,
  },
  adult: {
    bg0: "#F7F3EB",
    bg1: "#F7F3EB",
    bg2: "#F7F3EB",
    bg3: "#EFE9DF",
    hero0: "#1A5560",
    hero1: "#2A8A7A",
    hero2: "#11818F",
    cta: "#11818F",
    ctaInk: "#FFFFFF",
    ctaShadow: "#0d6f7a",
    navOn: "#E8F4F6",
    cardBorder: "#E4E0D6",
    ink: "#1A353F",
    muted: "#6B818A",
    playful: false,
    showStars: false,
  },
};

export function parseKidsAgeBand(raw: unknown): KidsAgeBand | null {
  const s = String(raw || "");
  if (s === "4-6" || s === "7-9" || s === "10-12" || s === "13-16" || s === "adult") return s;
  return null;
}

export function ageBandFromYears(age: number | null | undefined, learnerKind?: string | null): KidsAgeBand {
  if (learnerKind === "adult") return "adult";
  if (age == null || !Number.isFinite(age)) return "7-9";
  if (age >= 4 && age <= 6) return "4-6";
  if (age >= 7 && age <= 9) return "7-9";
  if (age >= 10 && age <= 12) return "10-12";
  if (age >= 13 && age <= 16) return "13-16";
  if (age > 16) return "adult";
  return "7-9";
}

export function kidsThemeFor(band: KidsAgeBand): KidsThemeTokens {
  return { band, ...THEMES[band] };
}

export function kidsCssVars(theme: KidsThemeTokens): CSSProperties {
  return {
    ["--kids-bg0" as string]: theme.bg0,
    ["--kids-bg1" as string]: theme.bg1,
    ["--kids-bg2" as string]: theme.bg2,
    ["--kids-bg3" as string]: theme.bg3,
    ["--kids-hero0" as string]: theme.hero0,
    ["--kids-hero1" as string]: theme.hero1,
    ["--kids-hero2" as string]: theme.hero2,
    ["--kids-cta" as string]: theme.cta,
    ["--kids-cta-ink" as string]: theme.ctaInk,
    ["--kids-cta-shadow" as string]: theme.ctaShadow,
    ["--kids-nav-on" as string]: theme.navOn,
    ["--kids-card-border" as string]: theme.cardBorder,
    ["--kids-ink" as string]: theme.ink,
    ["--kids-muted" as string]: theme.muted,
  };
}
