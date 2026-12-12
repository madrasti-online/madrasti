import { fireEvent, render, screen, waitFor, within, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudioPublishing } from "@/components/study/StudioPublishingQueue";
import { StudioLessonPreview } from "@/components/study/StudioLessonPreview";
import { StudioDashboard } from "@/components/study/StudioPages";
import {
  inQueue,
  nextHref,
  previewHref,
  studioQueueExit,
  type LessonRow,
  type ReviewComment,
  type StudioQueue,
} from "@/lib/studio-review";

const user = { id: "42", role: "admin" };
vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  getRouteApi: () => ({ useRouteContext: () => ({ user }) }),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
const navigate = vi.fn();
const originalLocation = window.location;
let rows: LessonRow[];
let comments: Map<number, ReviewComment[]>;
let writes: { path: string; body: Record<string, unknown> }[];
let failAfterCommit = false;
let failQueue = false;
let waitForComment: Promise<void> | null = null;
const requests = new Map<string, ReviewComment>();
const row = (id: number, status: string | null): LessonRow => ({
  id,
  status,
  title: `درس ${id}`,
  version: { objectives: "القراءة" },
  linguistic_approved: true,
  educational_approved: true,
});
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
function mount(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}
const preview = (id: number, queue: StudioQueue | string) => (
  <StudioLessonPreview
    id={id}
    search={new URLSearchParams(`from=publishing&preview=1&queue=${queue}`)}
  >
    <p>محتوى الطالب</p>
  </StudioLessonPreview>
);
beforeEach(() => {
  user.role = "admin";
  rows = [
    row(100, "approved"),
    row(99, "draft"),
    row(98, "approved"),
    row(97, "archived"),
    row(96, "published"),
  ];
  comments = new Map();
  requests.clear();
  writes = [];
  failQueue = false;
  failAfterCommit = false;
  waitForComment = null;
  sessionStorage.clear();
  navigate.mockClear();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign: navigate },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url, "http://localhost");
      const path = u.pathname.split("/modules/study")[1]!;
      if (path === "/studio/nav-counts")
        return response({
          lessons_total: rows.length,
          approved: rows.filter((l) => l.status === "approved").length,
          published: rows.filter((l) => l.status === "published").length,
          review: rows.filter((l) => l.status === "review").length,
        });
      if (path === "/studio/lesson-queue") {
        if (failQueue) return response({ detail: "تعذّر تحميل القائمة" }, 503);
        return response(
          rows.filter((l) => inQueue(u.searchParams.get("queue") as StudioQueue, l.status)),
        );
      }
      if (path === "/curriculum" || path === "/admin/monitoring")
        return response(path === "/curriculum" ? [] : {});
      const id = Number(path.match(/^\/lessons\/(\d+)/)?.[1]);
      const lesson = rows.find((l) => Number(l.id) === id);
      if (!lesson) throw Error(`Unexpected request: ${path}`);
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        writes.push({ path, body });
        if (path.endsWith("/review-comments")) {
          const key = `${id}:${body.request_id}`;
          if (requests.has(key)) return response(requests.get(key));
          if (!inQueue(body.expected_queue, lesson.status))
            return response({ detail: "تغيّرت حالة الدرس" }, 409);
          const c = {
            id: writes.length,
            comment: body.comment,
            author_name: "مشرف",
            created_at: "2026-12-08T12:00:00Z",
            returned_to_review: body.return_to_review,
          };
          comments.set(id, [c, ...(comments.get(id) || [])]);
          requests.set(key, c);
          if (body.return_to_review) lesson.status = "review";
          if (waitForComment) await waitForComment;
          if (failAfterCommit) {
            failAfterCommit = false;
            throw Error("انقطع الاتصال");
          }
          return response(c);
        }
        if (path.endsWith("/status")) {
          if (!inQueue(body.expected_queue, lesson.status))
            return response({ detail: "تغيّرت حالة الدرس" }, 409);
          lesson.status = body.status;
        }
        return response(lesson);
      }
      if (path.endsWith("/review-comments")) return response(comments.get(id) || []);
      return response(lesson);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
});

describe("Studio review queues", () => {
  it("uses the complete selected index, irrespective of old session IDs, and never wraps", async () => {
    sessionStorage.setItem(
      "madrasti.publishQueue",
      JSON.stringify({ queue: "review", ids: [100, 96] }),
    );
    expect(await nextHref("silent")).toBe(previewHref("silent", 99));
    rows.find((l) => l.id === 99)!.status = "published";
    expect(await nextHref("holding")).toBe(previewHref("holding", 97));
    expect(await nextHref("holding", 97)).toBe("/study/creation/experimental");
    expect(await nextHref("review")).toBe("/study/creation/review");
    expect(await nextHref("approved", 98)).toBe("/study/creation/publishing");
    failQueue = true;
    await expect(nextHref("approved")).rejects.toThrow();
  });
  it("shows a lesson beyond both /lessons limits, with its real status and scoped link", async () => {
    rows = Array.from({ length: 1014 }, (_, i) => ({
      ...row(i + 1, i < 2 ? "archived" : "draft"),
      category: "الاستماع والمحادثة",
    }));
    rows.push(row(2000, "approved"), row(3000, "published"));
    const audio = mount(<StudioPublishing mode="review" />);
    expect(await screen.findByRole("heading", { name: "قيد المراجعة (صوت)" })).toBeVisible();
    expect(await screen.findByText("لا دروس مطابقة.")).toBeVisible();
    audio.unmount();
    const list = mount(<StudioPublishing mode="holding" />);
    expect(await screen.findByRole("heading", { name: "تجريبي و مؤرشف" })).toBeVisible();
    expect(await screen.findByText("1014")).toBeVisible();
    expect(screen.getAllByRole("article")).toHaveLength(12);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "#1" } });
    const card = (await screen.findByRole("heading", { name: "درس 1" })).closest("article")!;
    expect(within(card).getByText("مؤرشف")).toBeVisible();
    expect(within(card).getByRole("link", { name: "معاينة" })).toHaveAttribute(
      "href",
      previewHref("holding", 1),
    );
    list.unmount();
    mount(preview(1, "holding"));
    expect(await screen.findByText("محتوى الطالب")).toBeVisible();
    expect(screen.getByText(/1014 \/ 1014/)).toBeVisible();
    fireEvent.click(screen.getByText("تخطّي للتالي"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/study/creation/experimental"));
  });
  it("lists a non-audio draft in review without audio", async () => {
    rows.push({ ...row(94, "draft"), category: "الحروف والكتابة" });
    rows.find((l) => l.id === 99)!.category = "الاستماع والمحادثة";
    const view = mount(<StudioPublishing mode="silent" />);
    expect(await screen.findByRole("heading", { name: "قيد المراجعة (بدون صوت)" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "درس 94" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "درس 99" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "درس 97" })).not.toBeInTheDocument();
    view.unmount();
  });
  it("shows dashboard counts from the full totals, including unknown and archived statuses", async () => {
    rows.push(row(95, "awaiting_fix"));
    mount(<StudioDashboard />);
    const tile = screen.getByText("قيد المراجعة").closest(".stat-card")!;
    await waitFor(() => expect(within(tile as HTMLElement).getByText("3")).toBeVisible());
  });
  it("starts from fresh membership even after another admin changed the first lesson", async () => {
    mount(<StudioPublishing mode="approved" />);
    await screen.findByRole("heading", { name: "درس 100" });
    rows.find((l) => l.id === 100)!.status = "published";
    fireEvent.click(screen.getByText("ابدأ المعاينة والنشر"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(previewHref("approved", 98)));
  });
  it("does not display another queue's lesson or offer publish on a stale Review link", async () => {
    mount(preview(100, "review"));
    await screen.findByText("لم يعد هذا الدرس ضمن القائمة المحددة.");
    expect(screen.queryByText("محتوى الطالب")).not.toBeInTheDocument();
    expect(screen.queryByText("نشر والانتقال للتالي")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("تخطّي للتالي"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/study/creation/review"));
    expect(writes).toEqual([]);
  });
  it("does not infer a fallback queue from invalid links or follow a conflicting return URL", async () => {
    const qs = new URLSearchParams(
      "from=publishing&queue=review&return=/study/creation/publishing",
    );
    expect(studioQueueExit(qs)).toBe("/study/creation/review");
    mount(preview(100, "invalid"));
    expect(await screen.findByRole("alert")).toHaveTextContent("قائمة الدروس غير معروفة");
    expect(screen.queryByText("محتوى الطالب")).not.toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });
  it("only approves from Review and then skips a concurrently moved candidate", async () => {
    mount(preview(99, "silent"));
    const approve = await screen.findByText("اعتماد والانتقال للتالي");
    rows.find((l) => l.id === 97)!.status = "approved";
    fireEvent.click(approve);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/study/creation/review-silent"));
    expect(writes).toEqual([
      {
        path: "/lessons/99/status",
        body: { expected_queue: "review", status: "approved", force: false },
      },
    ]);
  });
  it("keeps an unsaved note accessible; only explicit publish can publish and stays in Approved", async () => {
    mount(preview(100, "approved"));
    await screen.findByText("محتوى الطالب");
    const note = screen.getByLabelText("تعليق على هذا الدرس");
    fireEvent.change(note, { target: { value: "تحقّق من الصورة" } });
    fireEvent.click(screen.getByText("نشر والانتقال للتالي"));
    expect(writes).toEqual([]);
    expect(note).toHaveValue("تحقّق من الصورة");
    fireEvent.click(screen.getByText("حفظ التعليق"));
    await screen.findByText("حُفظ التعليق");
    await waitFor(() => expect(screen.getByText("نشر والانتقال للتالي")).toBeEnabled());
    fireEvent.click(screen.getByText("نشر والانتقال للتالي"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(previewHref("approved", 98)));
    expect(writes.map((w) => w.path)).toEqual(["/lessons/100/review-comments", "/lessons/100/status"]);
    expect(writes[1]?.body).toMatchObject({ status: "published", expected_queue: "approved" });
  });
  it("targets a specified approved lesson from the top, then saves a comment without publishing", async () => {
    mount(<StudioPublishing mode="approved" />);
    await screen.findByRole("heading", { name: "درس 98" });
    fireEvent.change(screen.getByRole("combobox", { name: "تعليقات درس محدد" }), {
      target: { value: "98" },
    });
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "أصلح الترجمة" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "حفظ التعليق" }));
    await within(dialog).findByText("أصلح الترجمة");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      path: "/lessons/98/review-comments",
      body: { return_to_review: false, expected_queue: "approved" },
    });
    expect(rows.find((l) => l.id === 98)?.status).toBe("approved");
  });
  it("keeps a failed return draft and request ID on reload; shows the saved note in Review", async () => {
    failAfterCommit = true;
    let view = mount(preview(100, "approved"));
    await screen.findByText("محتوى الطالب");
    fireEvent.change(screen.getByLabelText("تعليق على هذا الدرس"), {
      target: { value: "راجع الصورة" },
    });
    fireEvent.click(screen.getByText("حفظ وإعادة إلى المراجعة"));
    await screen.findByText("انقطع الاتصال");
    view.unmount();
    view = mount(preview(98, "approved"));
    await screen.findByText("محتوى الطالب");
    expect(screen.getByLabelText("تعليق على هذا الدرس")).toHaveValue("");
    view.unmount();
    view = mount(preview(100, "approved"));
    const retry = await screen.findByRole("button", { name: "حفظ وإعادة إلى المراجعة" });
    expect(screen.getByLabelText("تعليق على هذا الدرس")).toHaveValue("راجع الصورة");
    fireEvent.click(retry);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(previewHref("approved", 98)));
    expect(writes).toHaveLength(2);
    expect(writes[1]).toEqual(writes[0]);
    expect(comments.get(100)).toHaveLength(1);
    view.unmount();
    mount(preview(100, "review"));
    expect(await screen.findByText("راجع الصورة")).toBeVisible();
    expect(screen.queryByText("حفظ وإعادة إلى المراجعة")).not.toBeInTheDocument();
  });
  it("retains unsaved text when a concurrent publisher moves the lesson before return", async () => {
    mount(preview(100, "approved"));
    await screen.findByText("محتوى الطالب");
    fireEvent.change(screen.getByLabelText("تعليق على هذا الدرس"), {
      target: { value: "ملاحظة لم تُحفظ" },
    });
    rows.find((l) => l.id === 100)!.status = "published";
    fireEvent.click(screen.getByText("حفظ وإعادة إلى المراجعة"));
    await screen.findByText("تغيّرت حالة الدرس");
    expect(screen.getByLabelText("تعليق على هذا الدرس")).toHaveValue("ملاحظة لم تُحفظ");
    expect(comments.size).toBe(0);
    expect(navigate).not.toHaveBeenCalled();
    expect(rows.find((l) => l.id === 100)?.status).toBe("published");
  });
  it("does not erase a newer draft if a save completes after leaving and reopening a lesson", async () => {
    let release!: () => void;
    waitForComment = new Promise((resolve) => {
      release = resolve;
    });
    let view = mount(preview(100, "approved"));
    await screen.findByText("محتوى الطالب");
    fireEvent.change(screen.getByLabelText("تعليق على هذا الدرس"), { target: { value: "الأولى" } });
    fireEvent.click(screen.getByText("حفظ التعليق"));
    await waitFor(() => expect(writes).toHaveLength(1));
    view.unmount();
    view = mount(preview(100, "approved"));
    await screen.findByText("محتوى الطالب");
    fireEvent.change(screen.getByLabelText("تعليق على هذا الدرس"), {
      target: { value: "مسودة جديدة" },
    });
    release();
    await waitFor(() => expect(screen.getByText("الأولى")).toBeVisible());
    view.unmount();
    mount(preview(100, "approved"));
    await screen.findByText("محتوى الطالب");
    expect(screen.getByLabelText("تعليق على هذا الدرس")).toHaveValue("مسودة جديدة");
  });
  it("keeps internal comments off non-admin Studio previews", async () => {
    user.role = "tutor";
    mount(preview(100, "approved"));
    await screen.findByText("محتوى الطالب");
    expect(screen.queryByLabelText("تعليقات المراجعة")).not.toBeInTheDocument();
    expect(
      vi.mocked(fetch).mock.calls.every(([u]) => !String(u).includes("/review-comments")),
    ).toBe(true);
  });
});
