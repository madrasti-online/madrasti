import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { clearDemoUser } from "@/lib/demo-accounts";
import { getDashboardUser } from "@/lib/dashboard-session";
import { setTokens } from "@/lib/api-auth";
import { toast } from "sonner";

export const Route = createFileRoute("/auth/callback")({
  validateSearch: (s: Record<string, unknown>) => ({
    access_token: typeof s.access_token === "string" ? s.access_token : undefined,
    refresh_token: typeof s.refresh_token === "string" ? s.refresh_token : undefined,
  }),
  head: () => ({ meta: [{ title: "Signing in — Madrasti" }] }),
  component: OAuthCallback,
});

function OAuthCallback() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [message, setMessage] = useState("Finishing sign-in…");

  useEffect(() => {
    void (async () => {
      if (!search.access_token || !search.refresh_token) {
        setMessage("Missing tokens from social login");
        return;
      }
      try {
        clearDemoUser();
        setTokens({
          access_token: search.access_token,
          refresh_token: search.refresh_token,
          token_type: "bearer",
        });
        await getDashboardUser();
        toast.success("Signed in");
        void navigate({ to: "/dashboard" });
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "Social login failed");
      }
    })();
  }, [search, navigate]);

  return (
    <div className="grid min-h-screen place-items-center px-6">
      <p className="text-muted-foreground">{message}</p>
    </div>
  );
}
