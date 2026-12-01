import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { apiLogin, getAccessToken, setTokens } from "@/lib/api-auth";
import logo from "@/assets/madrasti-logo.png.asset.json";

type Lookup = {
  join_code: string;
  school: { id: number; name: string; slug: string; city?: string | null };
  join_url: string;
};

export const Route = createFileRoute("/join/$code")({
  validateSearch: (search: Record<string, unknown>): { class?: string } => ({
    class: typeof search.class === "string" ? search.class : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Join school — Madrasti" },
      { name: "description", content: "Join your school on Madrasti with a QR code or join code." },
    ],
  }),
  component: JoinByCodePage,
});

function JoinByCodePage() {
  const { code } = Route.useParams();
  const { class: classId } = Route.useSearch();
  const navigate = useNavigate();
  const [info, setInfo] = useState<Lookup | null>(null);
  const [className, setClassName] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const loggedIn = Boolean(getAccessToken());

  useEffect(() => {
    void fetch(`${API_BASE}/modules/academic/join/${encodeURIComponent(code)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || `Invalid code (${res.status})`);
        setInfo(data as Lookup);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Invalid join code"));
  }, [code]);

  useEffect(() => {
    if (!info?.school?.slug || !classId) {
      setClassName(null);
      return;
    }
    void fetch(`${API_BASE}/modules/directory/schools/${encodeURIComponent(info.school.slug)}`)
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { classes?: { id: number; name: string }[] };
        const match = (data.classes || []).find((c) => String(c.id) === String(classId));
        setClassName(match?.name || null);
      })
      .catch(() => setClassName(null));
  }, [info?.school?.slug, classId]);

  const join = async () => {
    setBusy(true);
    try {
      let token = getAccessToken();
      if (!token) {
        if (!email.trim() || password.length < 8) throw new Error("Sign in with your parent account first");
        const tokens = await apiLogin(email.trim(), password);
        setTokens(tokens);
        token = tokens.access_token;
      }
      const res = await fetch(`${API_BASE}/modules/academic/join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Join failed (${res.status})`);
      toast.success(data.message || "Joined");
      void navigate({ to: "/dashboard/children" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Join failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
      <img src={logo.url} alt="مدرستي" className="mb-6 h-14 w-auto self-start object-contain" />
      <h1 className="text-3xl font-extrabold">Join school</h1>
      {error ? (
        <p className="mt-4 text-sm text-destructive">{error}</p>
      ) : !info ? (
        <p className="mt-4 text-muted-foreground">Checking code…</p>
      ) : (
        <div className="mt-6 space-y-4 rounded-3xl border bg-card p-6">
          <p className="text-muted-foreground">
            Join <b>{info.school.name}</b>
            {info.school.city ? ` · ${info.school.city}` : ""} with code{" "}
            <span className="font-mono font-bold">{info.join_code}</span>.
          </p>
          {className ? (
            <p className="rounded-2xl bg-muted/50 px-3 py-2 text-sm">
              Preferred class: <b>{className}</b>. After you join, the school can enrol your child.
            </p>
          ) : null}
          {!loggedIn ? (
            <>
              <label className="block text-sm font-medium">
                Parent email
                <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="block text-sm font-medium">
                Password
                <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
              <p className="text-xs text-muted-foreground">
                No account? Ask the school for an email invite, or{" "}
                <Link to="/invite/parent" className="text-primary underline">use an invite link</Link>.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Signed in — tap join to link this school.</p>
          )}
          <Button className="w-full" disabled={busy} onClick={() => void join()}>
            Join {info.school.name}
          </Button>
        </div>
      )}
    </div>
  );
}
