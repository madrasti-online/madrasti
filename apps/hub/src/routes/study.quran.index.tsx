import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { quranApi } from "@/lib/quran-api";

export const Route = createFileRoute("/study/quran/")({
  component: QuranHomePage,
});

function QuranHomePage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [reciters, setReciters] = useState<Array<Record<string, unknown>>>([]);
  const [today, setToday] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const [s, r, t] = await Promise.all([
      quranApi.me.status(),
      quranApi.me.reciters().catch(() => ({ reciters: [] as Array<Record<string, unknown>> })),
      quranApi.me.today().catch(() => null),
    ]);
    setStatus(s);
    setReciters(r.reciters || []);
    setToday(t);
  };

  useEffect(() => {
    void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const programme = status?.programme as Record<string, unknown> | null | undefined;
  const session = (today?.session || null) as Record<string, unknown> | null;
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

  const continueSession = async () => {
    setBusy(true);
    setError("");
    try {
      if (session?.id) {
        void navigate({ to: "/study/quran/session/$id", params: { id: String(session.id) } });
        return;
      }
      const started = await quranApi.me.startSession();
      const sid = (started.session as { id?: number } | undefined)?.id;
      if (sid) void navigate({ to: "/study/quran/session/$id", params: { id: String(sid) } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4" dir="ltr">
      {error ? <p className="muted" style={{ color: "var(--q-rose)" }}>{error}</p> : null}
      {status && !status.personal_ok ? (
        <div className="card-pad">
          <h2>Quran locked</h2>
          <p className="muted">{String(status.personal_reason || "Quran is not available yet.")}</p>
        </div>
      ) : null}

      <div className="self-quran-hero">
        <div className="eyebrow">Current Surah</div>
        <h2 className="self-surah" lang="ar" dir="rtl" style={{ textAlign: "center", direction: "rtl" }}>
          الفاتحة
        </h2>
        <p className="muted" style={{ textAlign: "center", direction: "rtl" }}>
          {programme
            ? `${String(programme.status)} · ${String(programme.goal_kind || "personal plan")}`
            : "Create a personal plan to start"}
        </p>
        <div className="row" style={{ marginTop: 16 }}>
          <div>
            <small className="muted">Today&apos;s session</small>
            <b style={{ display: "block" }}>
              {session ? `Session #${String(session.id)} · ${String(session.status)}` : "No session yet"}
            </b>
          </div>
          <button type="button" className="btn primary" disabled={busy || !status?.personal_ok} onClick={() => void continueSession()}>
            Continue memorisation
          </button>
        </div>
      </div>

      <div className="card-pad">
        <div className="list-item">
          <div className="list-icon">
            <svg viewBox="0 0 24 24">
              <path d="M17 1v4M7 1v4M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
            </svg>
          </div>
          <div className="list-body">
            <b>Today / revision</b>
            <small>New ayahs + SRS queue</small>
          </div>
          <Link to="/study/quran/revision" className="btn soft">
            Open
          </Link>
        </div>
        <div className="list-item">
          <div className="list-icon">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="8" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </div>
          <div className="list-body">
            <b>Personal plan</b>
            <small>Days, goal, reciter</small>
          </div>
          <Link to="/study/quran/plan" className="btn soft">
            Open
          </Link>
        </div>
        <div className="list-item">
          <div className="list-icon">
            <svg viewBox="0 0 24 24">
              <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
            </svg>
          </div>
          <div className="list-body">
            <b>Progress</b>
            <small>Ayah mastery</small>
          </div>
          <Link to="/study/quran/progress" className="btn soft">
            Open
          </Link>
        </div>
        <div className="list-item">
          <div className="list-icon">
            <svg viewBox="0 0 24 24">
              <path d="M6 3h9l3 3v15H6zM15 3v4h4" />
            </svg>
          </div>
          <div className="list-body">
            <b>School homework</b>
            <small>Teacher assignments</small>
          </div>
          <Link to="/study/quran/homework" className="btn soft">
            Open
          </Link>
        </div>

        {status?.personal_ok && reciters.length ? (
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="quran-home-reciter" className="muted" style={{ display: "block", marginBottom: 6 }}>
              Reciter
            </label>
            <select
              id="quran-home-reciter"
              className="self-reciter"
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
          </div>
        ) : null}
      </div>
    </div>
  );
}
