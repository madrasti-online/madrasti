import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AssessmentFlow } from "@/components/self-study/AssessmentFlow";
import { selfStudyApi } from "@/lib/self-study-api";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: unknown }) => <a>{children as never}</a>,
}));
vi.mock("@/components/site/SiteHeader", () => ({ SiteHeader: () => <div data-testid="site-header" /> }));

function setup() {
  window.localStorage.setItem("madrasti.api.access", "tok");
  vi.spyOn(selfStudyApi, "publicStatus").mockResolvedValue({ module_enabled: true, public_assessment_enabled: true });
  vi.spyOn(selfStudyApi, "mine").mockResolvedValue({ session: null });
  vi.spyOn(selfStudyApi, "start").mockResolvedValue({ session_token: "s", status: "in_progress", screen: null } as never);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (embedded: boolean) =>
    render(
      <QueryClientProvider client={qc}>
        <AssessmentFlow embedded={embedded} />
      </QueryClientProvider>,
    );
}

describe("AssessmentFlow", () => {
  it("opens inside the dashboard without the public site chrome", async () => {
    setup()(true);
    await waitFor(() => expect(screen.getByText("Start assessment")).toBeTruthy());
    expect(screen.queryByTestId("site-header")).toBeNull();
    expect(screen.queryByText("Sign in")).toBeNull();
    expect(screen.queryByText("Create account")).toBeNull();
    fireEvent.click(screen.getByText("Start assessment"));
  });

  it("after the result it goes straight to plan creation: no email box, no reference code", async () => {
    setup();
    vi.spyOn(selfStudyApi, "mine").mockResolvedValue({
      session: { session_token: "s", status: "completed", subject: "arabic", reference_code: "ABC123", has_result: true, learner_id: 1, created_at: null },
    });
    vi.spyOn(selfStudyApi, "result").mockResolvedValue({ result: {}, reference_code: "ABC123" });
    const onOpen = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AssessmentFlow embedded onOpenLearning={onOpen} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getAllByText("Create my plan →").length).toBeGreaterThan(0));
    expect(screen.queryByText("Send report")).toBeNull();
    expect(screen.queryByText("Send report to your email")).toBeNull();
    expect(screen.queryByText("Reference number")).toBeNull();
    fireEvent.click(screen.getAllByText("Create my plan →")[0]!);
    expect(onOpen).toHaveBeenCalled();
  });

  it("keeps the public page chrome when not embedded", async () => {
    setup()(false);
    await waitFor(() => expect(screen.getByText("Start assessment")).toBeTruthy());
    expect(screen.getByTestId("site-header")).toBeTruthy();
  });
});
