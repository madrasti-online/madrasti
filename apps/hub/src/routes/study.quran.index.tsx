import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { quranApi } from "@/lib/quran-api";

export const Route = createFileRoute("/study/quran/")({
  component: QuranHomePage,
});

function QuranHomePage() {
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [reciters, setReciters] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const [s, r] = await Promise.all([
      quranApi.me.status(),
      quranApi.me.reciters().catch(() => ({ reciters: [] as Array<Record<string, unknown>> })),
    ]);
    setStatus(s);
    setReciters(r.reciters || []);
  };

  useEffect(() => {
    void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const programme = status?.programme as Record<string, unknown> | null | undefined;
  const currentReciterId = Number(programme?.reciter_id || "") || "";

  const changeReciter = async (reciterId: number) => {
    setBusy(true);
    setError("");
    try {
      await quranApi.me.adjust({ reciter_id: reciterId });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4" dir="rtl">
      <div>
        <h1 className="text-2xl font-extrabold">القرآن</h1>
        <p className="text-sm text-muted-foreground">الخطة الشخصية · المراجعات · واجبات المدرسة</p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {status && !status.personal_ok ? (
        <p className="rounded-lg border px-3 py-2 text-sm">{String(status.personal_reason || "Quran locked")}</p>
      ) : null}

      {status?.personal_ok && reciters.length ? (
        <label className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm" dir="ltr">
          <span className="font-medium">Reciter</span>
          <select
            className="min-w-[14rem] flex-1 rounded-md border bg-background px-3 py-2"
            disabled={busy || !programme}
            value={currentReciterId}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v) void changeReciter(v);
            }}
          >
            {!currentReciterId ? <option value="">Default (Maher)</option> : null}
            {reciters.map((r) => (
              <option key={String(r.id)} value={Number(r.id)}>
                {String(r.name_en)}
                {r.is_default ? " · default" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Button asChild className="h-auto justify-start py-4">
          <Link to="/study/quran/plan">
            <span className="block text-left" dir="ltr">
              <span className="block font-semibold">Personal plan</span>
              <span className="text-xs opacity-80">
                {programme ? `${String(programme.status)} · ${String(programme.goal_kind)}` : "Create programme"}
              </span>
            </span>
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-auto justify-start py-4">
          <Link to="/study/quran/revision">
            <span className="block text-left" dir="ltr">
              <span className="block font-semibold">Today / revision</span>
              <span className="text-xs opacity-80">New + recent + older</span>
            </span>
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-auto justify-start py-4">
          <Link to="/study/quran/progress">
            <span className="block text-left" dir="ltr">
              <span className="block font-semibold">Progress</span>
              <span className="text-xs opacity-80">Ayah mastery</span>
            </span>
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-auto justify-start py-4">
          <Link to="/study/quran/homework">
            <span className="block text-left" dir="ltr">
              <span className="block font-semibold">School homework</span>
              <span className="text-xs opacity-80">Teacher assignments</span>
            </span>
          </Link>
        </Button>
      </div>
    </div>
  );
}
