import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { setTokens } from "@/lib/api-auth";
import logo from "@/assets/madrasti-logo.png.asset.json";

type Lookup = {
  email: string;
  teacher_name?: string | null;
  short_code?: string | null;
  role?: string | null;
  account_exists?: boolean;
  school?: { id: number; name: string; slug: string } | null;
};

function roleLabel(role?: string | null) {
  const r = (role || "teacher").replace(/_/g, " ");
  return r.charAt(0).toUpperCase() + r.slice(1);
}

export const Route = createFileRoute("/invite/teacher")({
  validateSearch: (s: Record<string, unknown>): { code?: string; token?: string } => ({
    code: typeof s.code === "string" ? s.code : undefined,
    token: typeof s.token === "string" ? s.token : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Staff invite — Madrasti" },
      { name: "description", content: "Accept your school staff invite on Madrasti." },
    ],
  }),
  component: TeacherInvitePage,
});

function TeacherInvitePage() {
  const { code, token } = Route.useSearch();
  const navigate = useNavigate();
  const [info, setInfo] = useState<Lookup | null>(null);
  const [error, setError] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!code && !token) {
      setError("Missing invite code");
      return;
    }
    const sp = new URLSearchParams();
    if (code) sp.set("code", code);
    if (token) sp.set("token", token);
    void fetch(`${API_BASE}/modules/academic/teacher-invites/lookup?${sp}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || `Lookup failed (${res.status})`);
        setInfo(data as Lookup);
        if (data.teacher_name) setFullName(String(data.teacher_name));
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Invalid invite"));
  }, [code, token]);

  const accept = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/academic/teacher-invites/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          token,
          full_name: fullName.trim(),
          password: info?.account_exists ? undefined : password,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      setTokens(data);
      toast.success(
        info?.account_exists
          ? `${roleLabel(info?.role)} access linked`
          : `Welcome — ${roleLabel(info?.role)} account ready`,
      );
      void navigate({ to: "/dashboard" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Accept failed");
    } finally {
      setBusy(false);
    }
  };

  const label = roleLabel(info?.role);

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
      <img src={logo.url} alt="مدرستي" className="mb-6 h-14 w-auto self-start object-contain" />
      <h1 className="text-3xl font-extrabold">Staff invite</h1>
      {error ? (
        <p className="mt-4 text-sm text-destructive">{error}</p>
      ) : !info ? (
        <p className="mt-4 text-muted-foreground">Loading invite…</p>
      ) : (
        <>
          <p className="mt-3 text-muted-foreground">
            Join <b>{info.school?.name || "your school"}</b> as {label.toLowerCase()} ({info.email}).
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            School account only — private tutoring needs a separate email.
          </p>
          <form onSubmit={accept} className="mt-6 space-y-3 rounded-3xl border bg-card p-6">
            <label className="block text-sm font-medium">
              Full name
              <input
                className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </label>
            {info.account_exists ? (
              <p className="text-xs text-muted-foreground">
                An account already uses this email. Accepting adds {label.toLowerCase()} access for this school. Sign in later with your existing password.
              </p>
            ) : (
              <label className="block text-sm font-medium">
                Password
                <input
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {info.account_exists ? `Link ${label.toLowerCase()} access` : `Create ${label.toLowerCase()} account`}
            </Button>
          </form>
        </>
      )}
      <Button asChild variant="link" className="mt-4 self-start px-0">
        <Link to="/auth">Already have an account? Sign in</Link>
      </Button>
    </div>
  );
}
