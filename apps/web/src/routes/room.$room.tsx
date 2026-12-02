import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { ClientOnly } from "@tanstack/react-router";
import madrastiLogo from "@/assets/madrasti-logo.png";

const Classroom = lazy(() => import("@/components/classroom/Classroom"));

type RoomSearch = {
  token?: string;
  url?: string;
  name?: string;
  role?: string;
  lang?: string;
};

export const Route = createFileRoute("/room/$room")({
  validateSearch: (search: Record<string, unknown>): RoomSearch => ({
    token: typeof search.token === "string" ? search.token : undefined,
    url: typeof search.url === "string" ? search.url : undefined,
    name: typeof search.name === "string" ? search.name : undefined,
    role: typeof search.role === "string" ? search.role : undefined,
    lang: typeof search.lang === "string" ? search.lang : undefined,
  }),
  head: () => ({
    meta: [{ title: "Madrasti — Live Classroom" }],
  }),
  component: RoomPage,
});

function RoomPage() {
  const { room } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [left, setLeft] = useState(false);

  const session = useMemo(() => {
    if (search.token && search.url) {
      return {
        token: search.token,
        url: search.url,
        name: search.name || "Guest",
        role: (search.role || "student").toLowerCase(),
        lang: search.lang === "ar" ? ("ar" as const) : ("en" as const),
      };
    }
    if (typeof window === "undefined") return null;
    try {
      const raw = sessionStorage.getItem("madrasti.livekit");
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        token?: string;
        url?: string;
        name?: string;
        role?: string;
        room?: string;
      };
      if (!parsed.token || !parsed.url) return null;
      if (parsed.room && parsed.room !== room) return null;
      return {
        token: parsed.token,
        url: parsed.url,
        name: parsed.name || "Guest",
        role: (parsed.role || "student").toLowerCase(),
        lang: "en" as const,
      };
    } catch {
      return null;
    }
  }, [search, room]);

  if (left) {
    void navigate({ to: "/" });
    return null;
  }

  if (!session) {
    return (
      <div className="lobby">
        <div className="lobby-card">
          <img
            className="lobby-mark"
            src={madrastiLogo}
            alt="مدرستي — Madrasti"
            width={1024}
            height={517}
            decoding="async"
          />
          <h1 className="lobby-title">Join required</h1>
          <p className="lobby-sub">Open this room from Madrasti Hub or the lobby with a valid token.</p>
          <a className="lobby-submit" href={import.meta.env.BASE_URL || "/"}>
            Go to lobby
          </a>
        </div>
      </div>
    );
  }

  const isAdmin = session.role === "teacher" || session.role === "admin";

  return (
    <ClientOnly fallback={<div className="lobby" />}>
      <Suspense
        fallback={
          <div className="lobby">
            <p className="lobby-sub">Connecting…</p>
          </div>
        }
      >
        <Classroom
          token={session.token}
          url={session.url}
          name={session.name}
          isAdmin={isAdmin}
          lang={session.lang}
          onLeave={() => {
            try {
              sessionStorage.removeItem("madrasti.livekit");
            } catch {
              /* ignore */
            }
            setLeft(true);
          }}
        />
      </Suspense>
    </ClientOnly>
  );
}
