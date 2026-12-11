import { describe, expect, it } from "vitest";
import {
  PUBLIC_LOCALES,
  PUBLIC_LOCALE_META,
  detectPublicLocale,
  matchPublicLocaleTag,
  publicLocaleDir,
  withPublicLocale,
} from "@/lib/public-locales";
import { translatePublic } from "@/lib/public-i18n";

describe("public locales", () => {
  it("lists 24 locales with Arabic first and English second", () => {
    expect(PUBLIC_LOCALES).toHaveLength(24);
    expect(PUBLIC_LOCALES[0]).toBe("ar");
    expect(PUBLIC_LOCALES[1]).toBe("en");
  });

  it("uses the UK flag for English", () => {
    expect(PUBLIC_LOCALE_META.en.flagCode).toBe("gb");
    expect(PUBLIC_LOCALE_META.en.flag).toBe("🇬🇧");
  });

  it("maps regional browser tags", () => {
    expect(matchPublicLocaleTag("nb-NO")).toBe("nb");
    expect(matchPublicLocaleTag("no")).toBe("nb");
    expect(matchPublicLocaleTag("fr-BE")).toBe("fr");
    expect(matchPublicLocaleTag("de-CH")).toBe("de");
    expect(detectPublicLocale("sv-SE,en;q=0.8")).toBe("sv");
    expect(detectPublicLocale("zh-CN")).toBe("en");
  });

  it("marks RTL locales", () => {
    expect(publicLocaleDir("ar")).toBe("rtl");
    expect(publicLocaleDir("ur")).toBe("rtl");
    expect(publicLocaleDir("fa")).toBe("rtl");
    expect(publicLocaleDir("fr")).toBe("ltr");
  });

  it("builds locale URLs and preserves query strings", () => {
    expect(withPublicLocale("fr", "/schools")).toBe("/fr/schools");
    expect(withPublicLocale("ar", "/")).toBe("/ar");
    expect(withPublicLocale("en", "/auth?mode=register")).toBe("/en/auth?mode=register");
  });

  it("translates catalog keys for every locale", () => {
    for (const locale of PUBLIC_LOCALES) {
      const home = translatePublic(locale, "nav.home");
      expect(home.length).toBeGreaterThan(0);
      expect(home).not.toBe("nav.home");
    }
  });

  it("translates live hero copy for non-English locales", () => {
    expect(translatePublic("fr", "home.hero_sub_little")).toBe("Petits apprenants.");
    expect(translatePublic("fr", "Little learners.")).toBe("Petits apprenants.");
    expect(translatePublic("ar", "home.hero_blurb")).toContain("المدرسة");
    expect(translatePublic("de", "home.section_tagline")).toContain("Träume");
  });

  it("translates the self-study assessment block", () => {
    expect(translatePublic("fr", "home.assessment_title")).toContain("arabe");
    expect(translatePublic("ar", "home.assessment_p3")).toContain("مدرستي");
    expect(translatePublic("de", "home.assessment_badge")).toContain("Kostenlos");
  });
});
