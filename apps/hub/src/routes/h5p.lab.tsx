import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

export const Route = createFileRoute("/h5p/lab")({
  ssr: false,
  component: H5pLab,
});

const SAMPLES = [
  { id: "true-false", path: "/h5p-content/sample-true-false", label: "True/False" },
  { id: "blanks", path: "/h5p-content/sample-blanks", label: "Fill blanks" },
  { id: "drag-text", path: "/h5p-content/sample-drag-text", label: "Drag words" },
  { id: "matching", path: "/h5p-content/sample-matching", label: "Matching" },
] as const;

function H5pLab() {
  const [active, setActive] = useState<(typeof SAMPLES)[number]>(SAMPLES[1]);
  const [log, setLog] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    let cancelled = false;
    void (async () => {
      try {
        setReady(false);
        const mod = await import("h5p-standalone");
        const H5PStandalone = mod.H5P as new (el: HTMLElement, opts: Record<string, unknown>) => Promise<unknown>;
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = "";
        await new H5PStandalone(hostRef.current, {
          h5pJsonPath: active.path,
          frameJs: "/h5p-standalone/frame.bundle.js",
          frameCss: "/h5p-standalone/styles/h5p.css",
        });
        setReady(true);
        setLog((prev) => [`loaded ${active.path}`, ...prev].slice(0, 20));
        const w = window as unknown as {
          H5P?: { externalDispatcher?: { on: (e: string, cb: (ev: { data: unknown }) => void) => void } };
        };
        w.H5P?.externalDispatcher?.on("xAPI", (event) => {
          setLog((prev) => [`xAPI ${JSON.stringify(event.data).slice(0, 240)}`, ...prev].slice(0, 20));
        });
      } catch (e) {
        setLog((prev) => [`error ${String(e)}`, ...prev]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active]);

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: 16 }} dir="rtl">
      <h1>H5P Lab (public smoke)</h1>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {SAMPLES.map((s) => (
          <button key={s.id} type="button" onClick={() => setActive(s)} style={{ padding: "8px 12px" }}>
            {s.label}
          </button>
        ))}
      </div>
      <p>{ready ? "ready" : "loading…"} — {active.path}</p>
      <div ref={hostRef} style={{ minHeight: 320, border: "1px solid #ccc", padding: 8 }} />
      <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, background: "#111", color: "#9f9", padding: 12 }}>
        {log.join("\n") || "no events yet — interact with the activity"}
      </pre>
    </div>
  );
}
