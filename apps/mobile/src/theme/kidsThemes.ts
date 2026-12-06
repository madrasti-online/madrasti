/** Age-band kids themes for student surfaces only (matches design preview). */

export type KidsAgeBand = "4-6" | "7-9" | "10-12" | "13-16" | "adult";

export type KidsThemeTokens = {
  band: KidsAgeBand;
  /** Soft page wash */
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
  /** Rounded avatar / icon shape */
  radiusAvatar: number;
  radiusCard: number;
  radiusIcon: number;
  /** Show playful doodles / bigger type */
  playful: boolean;
  showStars: boolean;
};

const THEMES: Record<KidsAgeBand, Omit<KidsThemeTokens, "band">> = {
  "4-6": {
    // Soft orange wash — same family as hero (no cream clash)
    bg0: "#FFE4CC",
    bg1: "#FFF0E4",
    bg2: "#FFF5EC",
    bg3: "#FFEADB",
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
    radiusAvatar: 999,
    radiusCard: 24,
    radiusIcon: 999,
    playful: true,
    showStars: true,
  },
  "7-9": {
    // Soft teal wash — matches brand hero (drop cream mid-stop)
    bg0: "#CDEAE7",
    bg1: "#E3F4F2",
    bg2: "#EEF8F6",
    bg3: "#D6EFEB",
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
    radiusAvatar: 22,
    radiusCard: 22,
    radiusIcon: 14,
    playful: true,
    showStars: true,
  },
  "10-12": {
    // Soft blue wash — same family as hero
    bg0: "#D0E4F6",
    bg1: "#E6F0FA",
    bg2: "#F0F6FC",
    bg3: "#DAE8F6",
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
    radiusAvatar: 16,
    radiusCard: 18,
    radiusIcon: 10,
    playful: true,
    showStars: true,
  },
  "13-16": {
    // Soft sage wash — same family as hero
    bg0: "#DDE6E3",
    bg1: "#EBF1EF",
    bg2: "#F2F6F4",
    bg3: "#E2EAE7",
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
    radiusAvatar: 14,
    radiusCard: 16,
    radiusIcon: 8,
    playful: false,
    showStars: false,
  },
  adult: {
    bg0: "#E4F2F1",
    bg1: "#EEF6F5",
    bg2: "#F3F9F8",
    bg3: "#E8F4F3",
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
    radiusAvatar: 15,
    radiusCard: 20,
    radiusIcon: 10,
    playful: false,
    showStars: false,
  },
};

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

export function parseKidsAgeBand(raw: string | null | undefined): KidsAgeBand | null {
  if (!raw) return null;
  if (raw === "4-6" || raw === "7-9" || raw === "10-12" || raw === "13-16" || raw === "adult") return raw;
  return null;
}

export function kidsThemeFor(band: KidsAgeBand): KidsThemeTokens {
  return { band, ...THEMES[band] };
}

export function yearsFromDob(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = new Date(iso.slice(0, 10));
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  let years = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) years -= 1;
  return years;
}
