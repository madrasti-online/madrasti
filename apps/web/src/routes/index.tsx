import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ClientOnly } from "@tanstack/react-router";
import { getClassToken } from "@/lib/livekit.functions";
import madrastiLogo from "@/assets/madrasti-logo.png";

const Classroom = lazy(() => import("@/components/classroom/Classroom"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Madrasti — Live Classroom" },
      {
        name: "description",
        content: "Madrasti live classroom — Arabic, Quran and English with video, audio and a smart whiteboard.",
      },
      { property: "og:title", content: "Madrasti — Live Classroom" },
      {
        property: "og:description",
        content: "Live Arabic, Quran and English classes with video, audio and a smart whiteboard.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const getToken = useServerFn(getClassToken);
  const [name, setName] = useState("");
  const [room, setRoom] = useState("");
  const [role, setRole] = useState<"student" | "admin">("student");
  const [lang, setLang] = useState<"en" | "ar">("en");
  const L = (en: string, ar: string) => (lang === "en" ? en : ar);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<{ token: string; url: string } | null>(null);

  if (session) {
    return (
      <ClientOnly fallback={<div className="lobby" />}>
        <Suspense
          fallback={
            <div className="lobby">
              <p className="lobby-sub">…</p>
            </div>
          }
        >
          <Classroom
            token={session.token}
            url={session.url}
            name={name}
            isAdmin={role === "admin"}
            lang={lang}
            onLeave={() => setSession(null)}
          />
        </Suspense>
      </ClientOnly>
    );
  }

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const r = await getToken({ data: { name, room, role, adminCode: code } });
      if (r.ok) setSession({ token: r.token, url: r.url });
      else setErr(r.error);
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lobby" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <div className="lang-toggle lobby-lang" role="group" aria-label="Language">
        <button type="button" data-active={lang === "en"} onClick={() => setLang("en")}>
          English
        </button>
        <button type="button" data-active={lang === "ar"} onClick={() => setLang("ar")}>
          العربية
        </button>
      </div>
      <form onSubmit={join} className="lobby-card">
        <img
          className="lobby-mark"
          src={madrastiLogo}
          alt="مدرستي — Madrasti"
          width={1024}
          height={517}
          decoding="async"
        />
        <h1 className="lobby-title">{L("Live Classroom", "الفصل المباشر")}</h1>
        <p className="lobby-sub">
          {L(
            "Quran · Arabic · English — live with your teacher",
            "القرآن · العربية · الإنجليزية — مباشرة مع معلمك",
          )}
        </p>
        <div className="role-switch">
          <button type="button" data-active={role === "student"} onClick={() => setRole("student")}>
            {L("I'm a student", "أنا طالب")}
          </button>
          <button type="button" data-active={role === "admin"} onClick={() => setRole("admin")}>
            {L("I'm a teacher", "أنا معلم")}
          </button>
        </div>
        <label className="field">
          <span>{L("Your name", "اسمك")}</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
        </label>
        <label className="field">
          <span>{L("Class code", "رمز الفصل")}</span>
          <input
            required
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            placeholder="quran-101"
            dir="ltr"
          />
        </label>
        {role === "admin" && (
          <label className="field">
            <span>{L("Teacher code", "رمز المعلم")}</span>
            <input
              type="password"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              dir="ltr"
            />
          </label>
        )}
        {err && <p className="lobby-err">{err}</p>}
        <button className="lobby-join" disabled={busy}>
          {busy ? "…" : L("Join class", "دخول الفصل")}
        </button>
      </form>
    </div>
  );
}
