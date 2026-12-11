import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuranPlayer, type PlayerPayload } from "./QuranPlayer";

const pref = vi.hoisted(() => ({ tag: "en", name: "M.A.S. Abdel Haleem", enabled: true }));
beforeEach(() => Object.assign(pref, { tag: "en", name: "M.A.S. Abdel Haleem", enabled: true }));
vi.mock("./useQuranTranslation", () => ({
  useQuranTranslation: () => ({
    edition: pref.enabled ? { id: "85", language: pref.tag, name: pref.name } : null,
    languageTag: pref.tag,
    data: { "1:2": "Translation B", "1:1": "Translation A" },
    picker: <button>Translation</button>,
    loading: false,
    error: null,
  }),
}));

const payload: PlayerPayload = {
  chapter: { chapter_number: 1, name_simple: "Al-Fatihah" },
  verses: [1, 2, 3].map((n) => ({
    verse_number: n,
    verse_key: `1:${n}`,
    text_uthmani: `Arabic fixture ${n}`,
    words: [],
  })),
  timestamps: [],
  word_sync_ready: false,
  mode: "text_only",
};

describe.each(["studio", "default"] as const)("%s Quran reader translations", (variant) => {
  it("places each translation after its own Arabic, within the requested ayah range", () => {
    const view = render(<QuranPlayer payload={payload} variant={variant} ayahTo={2} />);
    const first = screen.getByText("Arabic fixture 1");
    const second = screen.getByText("Arabic fixture 2");
    const firstBlock = screen.getByRole("region", { name: "Ayah 1:1" });
    const secondBlock = screen.getByRole("region", { name: "Ayah 1:2" });
    expect(firstBlock).toContainElement(first);
    expect(secondBlock).toContainElement(second);
    expect(firstBlock.lastElementChild).toBe(screen.getByText("Translation A"));
    expect(secondBlock.lastElementChild).toBe(screen.getByText("Translation B"));
    expect(first.closest("p")).toHaveAttribute("dir", "rtl");
    expect(first.closest("p")).toHaveAttribute("lang", "ar");
    expect(screen.getByText("Translation A")).toHaveAttribute("dir", "ltr");
    expect(screen.queryByText("Arabic fixture 3")).toBeNull();
    view.rerender(<QuranPlayer payload={payload} variant={variant} hideText />);
    expect(screen.queryByText("Translation A")).toBeNull();
    expect(screen.queryByRole("button", { name: "Translation" })).toBeNull();
  });

  it.each([
    ["ur", "Urdu edition", "rtl"],
    ["ur", "Roman Urdu", "ltr"],
    ["fa", "Persian edition", "rtl"],
    ["fr", "French edition", "ltr"],
    ["", "Unknown script", "auto"],
  ])("aligns %s / %s by its own writing direction", (tag, name, dir) => {
    Object.assign(pref, { tag, name });
    render(<QuranPlayer payload={payload} variant={variant} />);
    expect(screen.getByText("Translation A")).toHaveAttribute("dir", dir);
    expect(screen.getByText("Arabic fixture 1").closest("p")).toHaveAttribute("dir", "rtl");
  });

  it("restores the original continuous reading layout when translation is off", () => {
    pref.enabled = false;
    render(<QuranPlayer payload={payload} variant={variant} />);
    expect(screen.queryByRole("region", { name: "Ayah 1:1" })).toBeNull();
    expect(screen.getByText("Arabic fixture 1")).toBeVisible();
    expect(screen.queryByText("Translation A")).toBeNull();
  });

  it("keeps translations on the same page as their verse, including when a translation is missing", () => {
    const width = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(320);
    const height = vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (
      this: Element,
    ) {
      return this.childElementCount > 2 ? 2000 : 20;
    });
    try {
      render(<QuranPlayer payload={payload} variant={variant} />);
      expect(screen.getByText("Translation A")).toBeVisible();
      expect(screen.queryByText("Translation B")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(screen.queryByText("Translation A")).toBeNull();
      expect(screen.getByText("Translation B")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(
        screen.getByText("Arabic fixture 3", { selector: ":not([aria-hidden] *)" }),
      ).toBeVisible();
      expect(screen.getByText("No translation available for this ayah.")).toBeVisible();
    } finally {
      height.mockRestore();
      width.mockRestore();
    }
  });
});
