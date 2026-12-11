import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_BASE } from "@/lib/api";
import { LanguageProvider } from "@/lib/i18n";
import { useQuranTranslation } from "./useQuranTranslation";

const catalog = "/modules/quran/translations";
const pref = "madrasti.quran.translation.edition.v1";
const editions = [
  { id: 21, language: "English", name: "First English edition" },
  { id: 22, language: "English", name: "Second English edition" },
  { id: 33, language: "Japanese", name: "Japanese edition" },
  { id: 44, language: "Unlisted language", name: "Another edition" },
];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function Player({ chapter, enabled }: { chapter: number; enabled: boolean }) {
  const translation = useQuranTranslation(chapter, enabled);
  return (
    <>
      <p>النص العربي</p>
      <audio data-testid="audio" />
      {translation.picker}
      {translation.loading && <p>Loading verse translation</p>}
      {translation.error && (
        <p role="alert">
          {translation.error} <button onClick={translation.retry}>Try again</button>
        </p>
      )}
      <output lang={translation.languageTag}>{translation.data[`${chapter}:1`]}</output>
      <cite>{translation.edition?.name}</cite>
    </>
  );
}

function setup(chapter = 1, enabled = true) {
  const client = new QueryClient();
  const ui = (n: number, on: boolean) => (
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <Player chapter={n} enabled={on} />
      </LanguageProvider>
    </QueryClientProvider>
  );
  const view = render(ui(chapter, enabled));
  return { ...view, go: (n: number, on = true) => view.rerender(ui(n, on)) };
}

const fetchMock = vi.fn<typeof fetch>();
function serve(verseRequest: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith(catalog)) return json({ editions });
    return verseRequest(url, init);
  });
}
const choose = async (label: string) => {
  fireEvent.click(screen.getByRole("button", { name: /^Translation/ }));
  const dialog = screen.getByRole("dialog");
  fireEvent.click(await within(dialog).findByRole("button", { name: label }));
};
beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Quran translation preference", () => {
  it("does not read storage or fetch while rendering on the server", () => {
    localStorage.setItem(pref, "21");
    const read = vi.spyOn(Storage.prototype, "getItem");
    const html = renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <Player chapter={1} enabled />
      </QueryClientProvider>,
    );
    expect(html).toContain("Translation");
    expect(read).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads on demand, searches native names, attributes an edition, restores it, and remembers off", async () => {
    localStorage.setItem("madrasti.api.access", "reader-token");
    serve(() => json({ verses: { "1:1": "Verse in Japanese" } }));
    const view = setup();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Translation" }));
    const dialog = screen.getByRole("dialog", { name: "Translation" });
    expect(await within(dialog).findByText("Unlisted language")).toBeVisible();
    expect(within(dialog).getByRole("group", { name: "English" })).toContainElement(
      within(dialog).getByRole("button", { name: "Second English edition" }),
    );
    fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "日本語" } });
    expect(within(dialog).queryByText("Second English edition")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /Japanese · 日本語/ }));
    expect(await screen.findByText("Verse in Japanese")).toHaveAttribute("lang", "ja");
    expect(screen.getByText("Japanese edition")).toBeVisible();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      `${API_BASE}${catalog}`,
      `${API_BASE}${catalog}/33/chapters/1`,
    ]);
    expect(
      fetchMock.mock.calls.every(
        ([, init]) => new Headers(init?.headers).get("Authorization") === "Bearer reader-token",
      ),
    ).toBe(true);
    expect(localStorage.getItem(pref)).toBe("33");
    view.unmount();
    const next = setup();
    expect(await screen.findByText("Verse in Japanese")).toBeVisible();
    await choose("No translation");
    expect(screen.queryByText("Verse in Japanese")).not.toBeInTheDocument();
    expect(localStorage.getItem(pref)).toBeNull();
    next.unmount();
    fetchMock.mockClear();
    setup();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves keyboard focus and lets the reader clear a retired edition", async () => {
    localStorage.setItem(pref, "retired");
    serve(() => {
      throw new Error("Unlisted editions must not be fetched");
    });
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer available");
    const trigger = screen.getByRole("button", { name: "Translation" });
    fireEvent.click(trigger);
    const input = screen.getByRole("searchbox");
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "No such edition" } });
    expect(screen.getByText("No translations found.")).toBeVisible();
    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() => expect(trigger).toHaveFocus());
    await choose("No translation");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps translations isolated when chapters, editions, or visibility change mid-request", async () => {
    localStorage.setItem(pref, "21");
    const pending = new Map<string, { resolve: (value: Response) => void; signal: AbortSignal }>();
    serve(
      (url, init) =>
        new Promise((resolve) =>
          pending.set(url.split(catalog)[1]!, { resolve, signal: init!.signal! }),
        ),
    );
    const view = setup();
    await waitFor(() => expect(pending.has("/21/chapters/1")).toBe(true));
    view.go(2);
    await waitFor(() => expect(pending.has("/21/chapters/2")).toBe(true));
    expect(pending.get("/21/chapters/1")?.signal.aborted).toBe(true);
    await choose("Second English edition");
    await waitFor(() => expect(pending.has("/22/chapters/2")).toBe(true));
    expect(pending.get("/21/chapters/2")?.signal.aborted).toBe(true);
    await act(async () => {
      pending.get("/22/chapters/2")?.resolve(json({ verses: { "2:1": "Current verse" } }));
      pending.get("/21/chapters/2")?.resolve(json({ verses: { "2:1": "Old edition" } }));
      pending.get("/21/chapters/1")?.resolve(json({ verses: { "1:1": "Old chapter" } }));
    });
    expect(await screen.findByText("Current verse")).toBeVisible();
    expect(screen.queryByText(/Old edition|Old chapter/)).not.toBeInTheDocument();
    view.go(3, false);
    expect(screen.queryByText("Current verse")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Translation/ })).not.toBeInTheDocument();
    expect(pending.size).toBe(3);
    expect(localStorage.getItem(pref)).toBe("22");
  });

  it("lets a reader retry failed catalog and chapter loads without replacing the Arabic or audio", async () => {
    fetchMock
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({ editions }))
      .mockResolvedValueOnce(json({ verses: { "2:1": "Mismatched chapter" } }))
      .mockResolvedValueOnce(json({ verses: { "1:1": "Recovered translation" } }));
    setup();
    const audio = screen.getByTestId("audio");
    fireEvent.click(screen.getByRole("button", { name: "Translation" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(await within(dialog).findByRole("button", { name: "Retry" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "First English edition" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The translation for this surah could not be loaded.",
    );
    expect(screen.queryByText("Mismatched chapter")).not.toBeInTheDocument();
    expect(screen.getByText("النص العربي")).toBeVisible();
    expect(screen.getByTestId("audio")).toBe(audio);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Recovered translation")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("uses the Arabic site locale and still lets the reader choose when saving is blocked", async () => {
    localStorage.setItem("madrasti-lang", "ar");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    serve(() => json({ verses: { "1:1": "Chosen translation" } }));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "ترجمة المعاني" }));
    const dialog = screen.getByRole("dialog", { name: "ترجمة المعاني" });
    expect(dialog).toHaveAttribute("dir", "rtl");
    expect(within(dialog).getByRole("button", { name: "إغلاق" })).toBeVisible();
    expect(await within(dialog).findByText("الإنجليزية")).toBeVisible();
    fireEvent.change(within(dialog).getByRole("searchbox", { name: "بحث عن لغة أو إصدار" }), {
      target: { value: "Second English" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Second English edition" }));
    expect(await screen.findByText("Chosen translation")).toBeVisible();
    expect(localStorage.getItem(pref)).toBeNull();
  });
});
