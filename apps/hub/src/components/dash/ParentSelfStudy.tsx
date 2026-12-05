import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { getAccessToken } from "@/lib/api-auth";

const API_BASE =
  (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://127.0.0.1:8000/api/v1";

export function ParentSelfStudy() {
  const q = useQuery({
    queryKey: ["ss-parent-children"],
    queryFn: async () => {
      const token = getAccessToken();
      const res = await fetch(`${API_BASE}/modules/self_study/parent/children`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json() as Promise<{
        children: Array<{
          learner: { id: number; display_name: string };
          entitlements: { has_active_subscription: boolean; arabic_access: boolean; quran_access: boolean };
        }>;
      }>;
    },
    retry: false,
  });

  return (
    <div className="space-y-4 p-6">
      <h1 className="text-xl font-bold">Self Study</h1>
      <p className="text-sm text-muted-foreground">
        School reports stay under school pages. This view is for independent Self Study only.
      </p>
      {q.isLoading ? <p className="text-sm">Loading…</p> : null}
      {q.isError ? (
        <p className="text-sm text-muted-foreground">Self Study is unavailable or disabled.</p>
      ) : null}
      {(q.data?.children || []).length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-sm">
          No Self Study learners linked yet.
          <div className="mt-3">
            <Button asChild>
              <Link to="/self-study/assessment">Free placement assessment</Link>
            </Button>
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {q.data!.children.map((c) => (
            <li key={c.learner.id} className="rounded-lg border border-border p-4 text-sm">
              <div className="font-semibold">{c.learner.display_name}</div>
              <div className="mt-1 text-muted-foreground">
                Subscription: {c.entitlements.has_active_subscription ? "active" : "none"} · Arabic:{" "}
                {c.entitlements.arabic_access ? "yes" : "no"} · Quran: {c.entitlements.quran_access ? "yes" : "no"}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
