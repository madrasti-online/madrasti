import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiLogin, clearTokens, getAccessToken, setTokens } from "@/lib/api-auth";
import { studyApi } from "@/lib/study-api";
import { API_BASE } from "@/lib/api";
import "@/styles/recorder.css";

export const Route = createFileRoute("/recorder")({
  head: () => ({
    meta: [
      { title: "تسجيل النصوص — مدرستي" },
      { name: "description", content: "صفحة تسجيل صوتية للنصوص — بدون صور" },
      { name: "viewport", content: "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" },
      { name: "theme-color", content: "#147a8a" },
    ],
  }),
  component: RecorderPage,
});

type Bucket = { id: string; title_ar: string; subtitle_ar?: string; todo: number; done: number };
type ListItem = {
  id: string;
  activity_title_ar?: string;
  card_label_ar?: string;
  text_preview?: string;
  done: boolean;
  reuse_count?: number;
};
type JobDetail = {
  id: string;
  text: string;
  activity_title_ar?: string;
  card_label_ar?: string;
  done: boolean;
  reuse_count?: number;
  activity_titles?: string[];
  clip?: { public_url?: string; version?: number } | null;
};

type View =
  | { name: "home" }
  | { name: "bucket"; bucket: Bucket }
  | { name: "list"; bucket: Bucket; filter: "todo" | "done" }
  | { name: "job"; bucket: Bucket; filter: "todo" | "done"; jobId: string };

function mediaUrl(url?: string | null) {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("blob:")) return url;
  const base = API_BASE.replace(/\/api\/v1\/?$/, "");
  return `${base}${url.startsWith("/") ? "" : "/"}${url}`;
}

function RecorderPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [email, setEmail] = useState("nabil@nabil.com");
  const [password, setPassword] = useState("");
  const [loginErr, setLoginErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<View>({ name: "home" });
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [items, setItems] = useState<ListItem[]>([]);
  const [job, setJob] = useState<JobDetail | null>(null);
  const [msg, setMsg] = useState("");

  const [recording, setRecording] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<BlobPart[]>([]);

  const title = useMemo(() => {
    if (view.name === "home") return "تسجيل الصوت";
    if (view.name === "bucket") return view.bucket.title_ar;
    if (view.name === "list") return view.filter === "todo" ? "للتسجيل" : "تم التسجيل";
    return job?.card_label_ar || job?.activity_title_ar || "تسجيل";
  }, [view, job]);

  const subtitle = useMemo(() => {
    if (view.name === "home") return "نص واضح · سجّل · استمع · احفظ";
    if (view.name === "bucket") return view.bucket.subtitle_ar || "";
    if (view.name === "list") return view.bucket.title_ar;
    return job?.activity_title_ar || "";
  }, [view, job]);

  const boot = async () => {
    const token = getAccessToken();
    if (!token) {
      setAuthed(false);
      return;
    }
    try {
      await studyApi.recorder.home();
      setAuthed(true);
    } catch {
      clearTokens();
      setAuthed(false);
    }
  };

  useEffect(() => {
    void boot();
  }, []);

  useEffect(() => {
    if (!authed || view.name !== "home") return;
    void refreshBuckets().catch((e) => setMsg(e instanceof Error ? e.message : String(e)));
  }, [authed, view.name]);

  useEffect(() => {
    if (!authed || view.name !== "list") return;
    void (async () => {
      try {
        const res = await studyApi.recorder.bucket(view.bucket.id, view.filter);
        setItems(res.items || []);
      } catch (e) {
        setMsg(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [authed, view]);

  useEffect(() => {
    if (!authed || view.name !== "job") return;
    setBlob(null);
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    setBlobUrl(null);
    void (async () => {
      try {
        const res = await studyApi.recorder.job(view.jobId);
        setJob(res.job);
      } catch (e) {
        setMsg(e instanceof Error ? e.message : String(e));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, view]);

  const login = async () => {
    setBusy(true);
    setLoginErr("");
    try {
      const tokens = await apiLogin(email.trim(), password);
      setTokens(tokens);
      setAuthed(true);
      setView({ name: "home" });
      setPassword("");
    } catch (e) {
      setLoginErr(e instanceof Error ? e.message : "تعذّر تسجيل الدخول");
    } finally {
      setBusy(false);
    }
  };

  const refreshBuckets = async () => {
    const res = await studyApi.recorder.home();
    setBuckets(res.buckets || []);
    return res.buckets || [];
  };

  const logout = () => {
    clearTokens();
    setAuthed(false);
    setView({ name: "home" });
  };

  const openBucket = async (bucket: Bucket) => {
    try {
      const list = await refreshBuckets();
      const fresh = list.find((b) => b.id === bucket.id) || bucket;
      setView({ name: "bucket", bucket: fresh });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const goBack = () => {
    if (view.name === "job") setView({ name: "list", bucket: view.bucket, filter: view.filter });
    else if (view.name === "list") void openBucket(view.bucket);
    else if (view.name === "bucket") setView({ name: "home" });
  };

  const startRec = async () => {
    setMsg("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size) chunks.current.push(ev.data);
      };
      mr.onstop = () => {
        const b = new Blob(chunks.current, { type: "audio/webm" });
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        setBlob(b);
        setBlobUrl(URL.createObjectURL(b));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setMsg("اسمح بالميكروفون من إعدادات المتصفح");
    }
  };

  const stopRec = () => {
    mediaRef.current?.stop();
    setRecording(false);
  };

  const save = async () => {
    if (view.name !== "job" || !blob) {
      setMsg("سجّل أولاً ثم احفظ");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const file = new File([blob], `${view.jobId}.webm`, { type: blob.type || "audio/webm" });
      const res = await studyApi.recorder.save(view.jobId, file);
      setJob(res.job as JobDetail);
      setBlob(null);
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      setBlobUrl(null);
      setMsg("تم الحفظ — يمكنك الاستماع أو إعادة التسجيل");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const savedUrl = mediaUrl(job?.clip?.public_url);
  const listenUrl = blobUrl || savedUrl;

  if (authed === null) {
    return (
      <div className="rec-shell">
        <div className="rec-phone" dir="rtl">
          <div className="rec-top">
            <h1>تسجيل الصوت</h1>
            <p>جاري التحميل…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="rec-shell">
        <div className="rec-phone" dir="rtl">
          <div className="rec-top">
            <h1>تسجيل الصوت</h1>
            <p>سجّل دخول المسجّل</p>
          </div>
          <div className="rec-body">
            <div className="rec-login">
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="البريد"
              />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="كلمة المرور"
              />
              {loginErr ? <div className="rec-err">{loginErr}</div> : null}
              <button type="button" className="rec-btn primary" disabled={busy} onClick={() => void login()}>
                {busy ? "…" : "دخول"}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rec-shell">
      <div className="rec-phone" dir="rtl">
        <div className="rec-top">
          <div className="rec-top-bar">
            {view.name !== "home" ? (
              <button type="button" className="rec-back" onClick={goBack} aria-label="رجوع">
                → رجوع
              </button>
            ) : (
              <button type="button" className="rec-back" onClick={logout} aria-label="خروج">
                خروج
              </button>
            )}
            <span className="rec-top-spacer" />
          </div>
          <h1>{title}</h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>

        <div className="rec-body">
          {msg ? <div className="rec-status">{msg}</div> : null}

          {view.name === "home" ? (
            buckets.map((b) => (
              <button
                key={b.id}
                type="button"
                className="rec-card"
                onClick={() => void openBucket(b)}
              >
                <h2>{b.title_ar}</h2>
                {b.subtitle_ar ? <div className="sub">{b.subtitle_ar}</div> : null}
                <div className="rec-counts">
                  <span className="rec-pill todo">للقراءة {b.todo}</span>
                  <span className="rec-pill done">تم {b.done}</span>
                </div>
              </button>
            ))
          ) : null}

          {view.name === "bucket" ? (
            <>
              <button
                type="button"
                className="rec-card todo-card"
                onClick={() => setView({ name: "list", bucket: view.bucket, filter: "todo" })}
              >
                <h2>للتسجيل</h2>
                <div className="sub">نصوص بانتظار صوتك</div>
                <div className="rec-counts">
                  <span className="rec-pill todo">{view.bucket.todo}</span>
                </div>
              </button>
              <button
                type="button"
                className="rec-card done-card"
                onClick={() => setView({ name: "list", bucket: view.bucket, filter: "done" })}
              >
                <h2>تم التسجيل</h2>
                <div className="sub">مراجعة أو إعادة تسجيل</div>
                <div className="rec-counts">
                  <span className="rec-pill done">{view.bucket.done}</span>
                </div>
              </button>
            </>
          ) : null}

          {view.name === "list" ? (
            items.length ? (
              items.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  className="rec-card rec-list-item"
                  onClick={() =>
                    setView({ name: "job", bucket: view.bucket, filter: view.filter, jobId: it.id })
                  }
                >
                  <span className="label">{it.card_label_ar || it.text_preview || it.id}</span>
                  <span className="meta">{it.activity_title_ar}</span>
                  {(it.reuse_count || 1) > 1 ? (
                    <span className="rec-reuse">تسجيل واحد لـ {it.reuse_count} مواضع</span>
                  ) : null}
                </button>
              ))
            ) : (
              <div className="rec-empty">لا توجد عناصر هنا</div>
            )
          ) : null}

          {view.name === "job" && job ? (
            <>
              {(job.reuse_count || 1) > 1 ? (
                <div className="rec-status">
                  سجّل مرة واحدة — يُستخدم في {job.reuse_count} مواضع
                </div>
              ) : null}
              <div className="rec-script">{job.text}</div>
              {listenUrl ? <audio className="rec-audio" controls src={listenUrl} /> : null}
              <div className="rec-status">
                {recording
                  ? "جاري التسجيل…"
                  : blob
                    ? "تسجيل جديد جاهز للحفظ"
                    : job.done
                      ? `محفوظ (نسخة ${job.clip?.version || 1}) — يمكنك إعادة التسجيل`
                      : "اقرأ النص ثم اضغط تسجيل"}
              </div>
              <div className="rec-actions">
                {!recording ? (
                  <button type="button" className="rec-btn danger" onClick={() => void startRec()}>
                    {job.done || blob ? "تسجيل من جديد" : "تسجيل"}
                  </button>
                ) : (
                  <button type="button" className="rec-btn ghost" onClick={stopRec}>
                    إيقاف
                  </button>
                )}
                <button
                  type="button"
                  className="rec-btn ghost"
                  disabled={!listenUrl}
                  onClick={() => {
                    const a = document.querySelector<HTMLAudioElement>(".rec-audio");
                    void a?.play();
                  }}
                >
                  استماع
                </button>
                <button
                  type="button"
                  className="rec-btn ok"
                  style={{ gridColumn: "1 / -1" }}
                  disabled={!blob || busy || recording}
                  onClick={() => void save()}
                >
                  {busy ? "جارٍ الحفظ…" : job.done ? "حفظ واستبدال القديم" : "حفظ"}
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
