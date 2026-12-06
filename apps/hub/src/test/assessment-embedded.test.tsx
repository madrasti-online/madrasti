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

  it("keeps the public page chrome when not embedded", async () => {
    setup()(false);
    await waitFor(() => expect(screen.getByText("Start assessment")).toBeTruthy());
    expect(screen.getByTestId("site-header")).toBeTruthy();
  });
});
