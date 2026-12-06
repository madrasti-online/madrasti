import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/api";
import { apiLogin, getAccessToken, setTokens } from "@/lib/api-auth";
import logo from "@/assets/madrasti-logo.png.asset.json";

type Info =
  | { valid: true; email: string; student_name: string | null; class_title: string | null; tutor_name: string | null }
  | { valid: false; reason: string };

export const Route = createFileRoute("/tutor-invite/$token")({
  head: () => ({
    meta: [{ title: "Join your class — Madrasti" }, { name: "description", content: "Accept your class invite on Madrasti." }],
  }),
  component: TutorInvitePage,
});

const REASON: Record<string, string> = {
  not_found: "This invite link is not valid.",
  used: "This invite was already used. Sign in to see your work.",
  expired: "This invite has expired. Ask your tutor for a new one.",
};

function TutorInvitePage() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const [info, setInfo] = useState<Info | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const loggedIn = Boolean(getAccessToken());

  useEffect(() => {
    void fetch(`${API_BASE}/modules/tutor_tools/tutor-invites/public/${encodeURIComponent(token)}`)
      .then(async (res) => setInfo((await res.json()) as Info))
      .catch(() => setInfo({ valid: false, reason: "not_found" }));
  }, [token]);

  const accept = async () => {
    setBusy(true);
    try {
      let access = getAccessToken();
      if (!access) {
        if (!email.trim() || password.length < 8) throw new Error("Enter the email this invite was sent to, and your password.");
        const tokens = await apiLogin(email.trim(), password);
        setTokens(tokens);
        access = tokens.access_token;
      }
      const res = await fetch(`${API_BASE}/modules/tutor_tools/tutor-invites/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${access}` },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json().catch(() => ({}))) as { detail?: string; class_title?: string };
      if (!res.ok) throw new Error(data.detail || `Could not join (${res.status})`);
      toast.success(`Joined ${data.class_title || "your class"}`);
      void navigate({ to: "/dashboard/$page", params: { page: "tutorWork" } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not join");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
      <img src={logo.url} alt="مدرستي" className="mb-6 h-14 w-auto self-start object-contain" />
      <h1 className="text-3xl font-extrabold">Join your class</h1>

      {!info ? (
        <p className="mt-4 text-muted-foreground">Checking invite…</p>
      ) : !info.valid ? (
        <div className="mt-6 space-y-3 rounded-3xl border bg-card p-6">
          <p className="text-muted-foreground">{REASON[info.reason] || REASON["not_found"]}</p>
          <Button asChild variant="outline">
            <Link to="/dashboard/$page" params={{ page: "tutorWork" }}>Go to my work</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-6 space-y-4 rounded-3xl border bg-card p-6">
          <p className="text-muted-foreground">
            <b>{info.tutor_name || "Your tutor"}</b> invited <b>{info.student_name || "you"}</b> to{" "}
            <b>{info.class_title || "a class"}</b>. You will see homework and lessons they send here.
          </p>
          {!loggedIn ? (
            <>
              <label className="block text-sm font-medium">
                Email this invite was sent to
                <input
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                  type="email"
                  dir="ltr"
                  placeholder={info.email}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="block text-sm font-medium">
                Password
                <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
              <p className="text-xs text-muted-foreground">
                No account yet? <Link to="/auth" className="text-primary underline">Create one</Link> with the same email, then open this link again.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Signed in. Tap join to link your account.</p>
          )}
          <Button className="w-full" disabled={busy} onClick={() => void accept()}>
            Join {info.class_title || "class"}
          </Button>
        </div>
      )}
    </div>
  );
}
