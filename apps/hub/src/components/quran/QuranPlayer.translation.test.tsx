import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QuranPlayer, type PlayerPayload } from "./QuranPlayer";

vi.mock("./useQuranTranslation", () => ({
  useQuranTranslation: () => ({
    edition: { id: "85", language: "English", name: "M.A.S. Abdel Haleem" },
    languageTag: "en",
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
    expect(first.nextElementSibling?.nextElementSibling).toBe(screen.getByText("Translation A"));
    expect(second.nextElementSibling?.nextElementSibling).toBe(screen.getByText("Translation B"));
    expect(screen.queryByText("Arabic fixture 3")).toBeNull();
    view.rerender(<QuranPlayer payload={payload} variant={variant} hideText />);
    expect(screen.queryByText("Translation A")).toBeNull();
    expect(screen.queryByRole("button", { name: "Translation" })).toBeNull();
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
