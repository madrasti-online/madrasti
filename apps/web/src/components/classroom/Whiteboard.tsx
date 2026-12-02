import { useCallback, useEffect, useRef, useState } from "react";
import type { Room } from "livekit-client";
import {
  Pencil,
  Highlighter,
  Eraser,
  Minus,
  MoveRight,
  Square,
  Circle,
  Type,
  ImagePlus,
  Undo2,
  Redo2,
  BrushCleaning,
  Download,
  Crosshair,
  Maximize2,
  Minimize2,
  ChevronDown,
} from "lucide-react";
import { sendMsg, onMsg } from "./bus";
import { t, type Lang } from "./templates";
import { isTeacher } from "./policy";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const W = 1600,
  H = 1000;
type Tool =
  "pen" | "highlighter" | "eraser" | "line" | "arrow" | "rect" | "ellipse" | "text" | "laser";
type El = {
  id: string;
  t: Exclude<Tool, "eraser" | "laser"> | "image";
  c: string;
  s: number;
  p?: number[];
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  text?: string;
  src?: string;
  by: string;
  pg?: string;
};
export type BoardPage = { key: string; text?: string; images: string[] };
type Bg = "plain" | "grid" | "lines" | "dots";

const COLORS = [
  "#1f2937",
  "#dc2626",
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#9333ea",
  "#0891b2",
  "#ffffff",
];
const SIZES = [3, 6, 12, 22];
const uid = () => Math.random().toString(36).slice(2, 10);

export function Whiteboard({
  room,
  me,
  isAdmin,
  canDraw,
  studentDraw,
  lang,
  page,
  preview = false,
  boardId = "main",
  syncOwner,
  canDownload = true,
}: {
  room: Room;
  me: string;
  isAdmin: boolean;
  canDraw: boolean;
  studentDraw: boolean;
  lang: Lang;
  page?: BoardPage;
  preview?: boolean;
  boardId?: string;
  syncOwner?: boolean;
  canDownload?: boolean;
}) {
  const pageKey = page?.key ?? "";
  const ownsSync = syncOwner ?? isAdmin;
  const [fullScreen, setFullScreen] = useState(false);
  const pageKeyRef = useRef(pageKey);
  pageKeyRef.current = pageKey;
  const pageRef = useRef(page);
  pageRef.current = page;
  const onPage = (e: El) => (e.pg ?? "") === pageKeyRef.current;
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [els, setEls] = useState<El[]>([]);
  const elsRef = useRef<El[]>([]);
  elsRef.current = els;
  const [redo, setRedo] = useState<El[]>([]);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]!);
  const [size, setSize] = useState(SIZES[1]!);
  const [colorOpen, setColorOpen] = useState(false);
  const [sizeOpen, setSizeOpen] = useState(false);
  const [bg, setBg] = useState<Bg>("plain");
  const draft = useRef<El | null>(null);
  const [lasers, setLasers] = useState<Record<string, { x: number; y: number; at: number }>>({});
  const [textBox, setTextBox] = useState<{ x: number; y: number; v: string } | null>(null);
  const imgCache = useRef(new Map<string, HTMLImageElement>());
  const fileRef = useRef<HTMLInputElement>(null);
  const [, force] = useState(0);

  const getImg = (src: string) => {
    let im = imgCache.current.get(src);
    if (!im) {
      im = new Image();
      im.onload = () => force((n) => n + 1);
      im.src = src;
      imgCache.current.set(src, im);
    }
    return im;
  };

  const drawEl = (ctx: CanvasRenderingContext2D, e: El) => {
    ctx.save();
    ctx.strokeStyle = e.c;
    ctx.fillStyle = e.c;
    ctx.lineWidth = e.s;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (e.t === "highlighter") {
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = e.s * 3;
    }
    const p = e.p ?? [];
    if ((e.t === "pen" || e.t === "highlighter") && p.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(p[0]!, p[1]!);
      for (let i = 2; i < p.length - 2; i += 2) {
        const mx = (p[i]! + p[i + 2]!) / 2,
          my = (p[i + 1]! + p[i + 3]!) / 2;
        ctx.quadraticCurveTo(p[i]!, p[i + 1]!, mx, my);
      }
      ctx.lineTo(p[p.length - 2]!, p[p.length - 1]!);
      ctx.stroke();
    } else if ((e.t === "line" || e.t === "arrow") && p.length === 4) {
      const [x1, y1, x2, y2] = p as [number, number, number, number];
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (e.t === "arrow") {
        const a = Math.atan2(y2 - y1, x2 - x1),
          L = 14 + e.s * 2;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - L * Math.cos(a - 0.45), y2 - L * Math.sin(a - 0.45));
        ctx.lineTo(x2 - L * Math.cos(a + 0.45), y2 - L * Math.sin(a + 0.45));
        ctx.closePath();
        ctx.fill();
      }
    } else if (e.t === "rect" && p.length === 4) {
      ctx.strokeRect(
        Math.min(p[0]!, p[2]!),
        Math.min(p[1]!, p[3]!),
        Math.abs(p[2]! - p[0]!),
        Math.abs(p[3]! - p[1]!),
      );
    } else if (e.t === "ellipse" && p.length === 4) {
      ctx.beginPath();
      ctx.ellipse(
        (p[0]! + p[2]!) / 2,
        (p[1]! + p[3]!) / 2,
        Math.abs(p[2]! - p[0]!) / 2,
        Math.abs(p[3]! - p[1]!) / 2,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    } else if (e.t === "text" && e.text) {
      ctx.font = `${12 + e.s * 4}px ${getComputedStyle(canvasRef.current ?? document.body).getPropertyValue("--font-board") || "sans-serif"}`;
      ctx.textBaseline = "top";
      e.text.split("\n").forEach((ln, i) => ctx.fillText(ln, e.x!, e.y! + i * (16 + e.s * 4.5)));
    } else if (e.t === "image" && e.src) {
      const im = getImg(e.src);
      if (im.complete && im.naturalWidth) ctx.drawImage(im, e.x!, e.y!, e.w!, e.h!);
    }
    ctx.restore();
  };

  const render = useCallback(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#e5e7eb";
    ctx.fillStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    if (bg === "grid") {
      for (let x = 0; x < W; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y < H; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
    }
    if (bg === "lines") {
      ctx.strokeStyle = "#bfdbfe";
      for (let y = 80; y < H; y += 60) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
    }
    if (bg === "dots") {
      for (let x = 30; x < W; x += 30)
        for (let y = 30; y < H; y += 30) ctx.fillRect(x - 1, y - 1, 2.5, 2.5);
    }
    const pg = pageRef.current;
    if (pg) {
      const imgs = pg.images.map(getImg).filter((im) => im.complete && im.naturalWidth);
      const textH = pg.text ? (imgs.length ? 220 : H) : 0;
      if (pg.text) {
        ctx.save();
        ctx.fillStyle = "#1f2937";
        ctx.font = `30px ${getComputedStyle(canvasRef.current ?? document.body).getPropertyValue("--font-board") || "sans-serif"}`;
        ctx.textBaseline = "top";
        let y = 50;
        const lines: string[] = [];
        for (const para of pg.text.split("\n")) {
          let ln = "";
          for (const w of para.split(" ")) {
            const tr = ln ? ln + " " + w : w;
            if (ctx.measureText(tr).width > W - 120 && ln) {
              lines.push(ln);
              ln = w;
            } else ln = tr;
          }
          lines.push(ln);
        }
        for (const ln of lines) {
          if (y > textH - 40) break;
          ctx.fillText(ln, 60, y);
          y += 42;
        }
        ctx.restore();
      }
      if (imgs.length) {
        const slot = (H - textH) / imgs.length;
        imgs.forEach((im, i) => {
          const k = Math.min(W / im.naturalWidth, slot / im.naturalHeight);
          const w = im.naturalWidth * k,
            h = im.naturalHeight * k;
          ctx.drawImage(im, (W - w) / 2, textH + i * slot + (slot - h) / 2, w, h);
        });
      }
    }
    for (const e of elsRef.current) if (onPage(e)) drawEl(ctx, e);
    if (draft.current) drawEl(ctx, draft.current);
    const now = Date.now();
    for (const l of Object.values(lasers)) {
      if (now - l.at > 1500) continue;
      ctx.save();
      ctx.fillStyle = "rgba(239,68,68,0.9)";
      ctx.shadowColor = "#ef4444";
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(l.x, l.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bg, lasers, page]);

  useEffect(() => {
    render();
  }, [els, render]);

  // Each workspace has its own operation stream. Teachers can clear; students can erase only their own marks.
  useEffect(() => {
    const off = onMsg(room, (m, from) => {
      if (!from || String(m["board"] ?? "main") !== boardId) return;
      const teacher = isTeacher(from.metadata);
      if (m.type === "wb-add" && m["el"]) {
        const el = m["el"] as El;
        setEls((s) => [...s.filter((e) => e.id !== el.id), el]);
      }
      if (m.type === "wb-del" && Array.isArray(m["ids"])) {
        const ids = m["ids"] as string[];
        setEls((s) => s.filter((e) => !ids.includes(e.id) || (!teacher && e.by !== from.identity)));
      }
      if (m.type === "wb-clear" && teacher) {
        const pg = String(m["pg"] ?? "");
        setEls((s) => s.filter((e) => (e.pg ?? "") !== pg));
      }
      if (m.type === "wb-bg" && teacher) setBg(m["bg"] as Bg);
      if (m.type === "wb-laser" && (teacher || canDraw))
        setLasers((s) => ({
          ...s,
          [from.identity]: { x: m["x"] as number, y: m["y"] as number, at: Date.now() },
        }));
      if (m.type === "wb-sync" && Array.isArray(m["els"])) {
        const incoming = m["els"] as El[];
        setEls((current) => [
          ...current.filter((local) => !incoming.some((remote) => remote.id === local.id)),
          ...incoming,
        ]);
        if (teacher) setBg(m["bg"] as Bg);
      }
      if (m.type === "wb-req" && (ownsSync || elsRef.current.length))
        void sendMsg(room, { type: "wb-sync", board: boardId, els: elsRef.current, bg }, [
          from.identity,
        ]);
    });
    const requestSync = () => {
      void sendMsg(room, { type: "wb-req", board: boardId }).catch(() => undefined);
    };
    if (room.state === "connected") requestSync();
    room.on("connected", requestSync);
    return () => {
      off();
      room.off("connected", requestSync);
    };
  }, [room, bg, boardId, canDraw, ownsSync, preview]);

  useEffect(() => {
    if (canDraw) return;
    draft.current = null;
    setTextBox(null);
    render();
  }, [canDraw, render]);

  useEffect(() => {
    if (!Object.keys(lasers).length) return;
    const id = setInterval(render, 100);
    return () => clearInterval(id);
  }, [lasers, render]);

  const add = (raw: El) => {
    if (!canDraw) return;
    const el: El = pageKeyRef.current ? { ...raw, pg: pageKeyRef.current } : raw;
    setEls((s) => [...s, el]);
    setRedo([]);
    sendMsg(room, { type: "wb-add", board: boardId, el });
  };
  const del = (ids: string[]) => {
    if (!ids.length) return;
    setEls((s) => s.filter((e) => !ids.includes(e.id)));
    sendMsg(room, { type: "wb-del", board: boardId, ids });
  };
  const clearMarks = () => {
    setEls((s) => s.filter((e) => !onPage(e)));
    setRedo([]);
    sendMsg(room, { type: "wb-clear", board: boardId, pg: pageKey });
  };
  const hasMarks = els.some(onPage);

  const pos = (ev: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H };
  };

  const hit = (x: number, y: number) =>
    elsRef.current
      .filter((e) => {
        if (!onPage(e)) return false;
        if (!isAdmin && e.by !== me) return false;
        const p = e.p ?? [];
        if (e.t === "pen" || e.t === "highlighter") {
          for (let i = 0; i < p.length; i += 2)
            if (Math.hypot(p[i]! - x, p[i + 1]! - y) < e.s + 12) return true;
          return false;
        }
        if (p.length === 4)
          return (
            x >= Math.min(p[0]!, p[2]!) - 10 &&
            x <= Math.max(p[0]!, p[2]!) + 10 &&
            y >= Math.min(p[1]!, p[3]!) - 10 &&
            y <= Math.max(p[1]!, p[3]!) + 10
          );
        return (
          x >= e.x! && x <= e.x! + (e.w ?? 300) && y >= e.y! && y <= e.y! + (e.h ?? 12 + e.s * 5)
        );
      })
      .map((e) => e.id);

  const lastLaser = useRef(0);
  const down = (ev: React.PointerEvent) => {
    if (!canDraw) return;
    const { x, y } = pos(ev);
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    if (tool === "text") {
      setTextBox({ x, y, v: "" });
      return;
    }
    if (tool === "eraser") {
      del(hit(x, y));
      draft.current = { id: "eraser", t: "pen", c: "", s: 0, by: me };
      return;
    }
    if (tool === "laser") {
      draft.current = { id: "laser", t: "pen", c: "", s: 0, by: me };
      return;
    }
    draft.current = {
      id: uid(),
      t: tool,
      c: color,
      s: size,
      p: tool === "pen" || tool === "highlighter" ? [x, y] : [x, y, x, y],
      by: me,
    };
  };
  const move = (ev: React.PointerEvent) => {
    const d = draft.current;
    if (!d) return;
    const { x, y } = pos(ev);
    if (d.id === "eraser") {
      del(hit(x, y));
      return;
    }
    if (d.id === "laser") {
      setLasers((s) => ({ ...s, me: { x, y, at: Date.now() } }));
      if (Date.now() - lastLaser.current > 60) {
        lastLaser.current = Date.now();
        sendMsg(room, { type: "wb-laser", board: boardId, x, y });
      }
      return;
    }
    if (d.t === "pen" || d.t === "highlighter") d.p!.push(x, y);
    else {
      d.p![2] = x;
      d.p![3] = y;
    }
    render();
  };
  const up = () => {
    const d = draft.current;
    draft.current = null;
    if (!d || d.id === "eraser" || d.id === "laser") return;
    add(d);
  };

  const commitText = () => {
    if (textBox?.v.trim())
      add({
        id: uid(),
        t: "text",
        c: color,
        s: size,
        x: textBox.x,
        y: textBox.y,
        text: textBox.v,
        w: textBox.v.length * (6 + size * 2.2),
        by: me,
      });
    setTextBox(null);
  };

  const undo = () => {
    const mine = [...elsRef.current].reverse().find((e) => e.by === me && onPage(e));
    if (!mine) return;
    setRedo((r) => [...r, mine]);
    del([mine.id]);
  };
  const doRedo = () => {
    const el = redo[redo.length - 1];
    if (!el) return;
    setRedo((r) => r.slice(0, -1));
    setEls((s) => [...s, el]);
    sendMsg(room, { type: "wb-add", board: boardId, el });
  };

  const onFile = async (f?: File) => {
    if (!f || !f.type.startsWith("image/")) return;
    const url = URL.createObjectURL(f);
    const im = new Image();
    im.src = url;
    await im.decode();
    const max = 1000,
      k = Math.min(1, max / Math.max(im.width, im.height));
    const c = document.createElement("canvas");
    c.width = im.width * k;
    c.height = im.height * k;
    c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
    const src = c.toDataURL("image/jpeg", 0.8);
    URL.revokeObjectURL(url);
    const fit = Math.min(1, (W * 0.6) / c.width, (H * 0.6) / c.height);
    const w = c.width * fit,
      h = c.height * fit;
    add({ id: uid(), t: "image", c: "", s: 0, src, x: (W - w) / 2, y: (H - h) / 2, w, h, by: me });
  };

  const toggleFullScreen = () => {
    const el = rootRef.current;
    if (fullScreen) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      setFullScreen(false);
      return;
    }
    setFullScreen(true);
    if (el?.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
  };
  useEffect(() => {
    const sync = () => {
      if (!document.fullscreenElement) setFullScreen(false);
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const exportPng = () => {
    if (!canDownload) return;
    const a = document.createElement("a");
    a.href = canvasRef.current!.toDataURL("image/png");
    a.download = page ? "lesson-page.png" : "whiteboard.png";
    a.click();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "TEXTAREA") return;
      if ((e.ctrlKey || e.metaKey) && e.key === "z") {
        e.preventDefault();
        undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "y") {
        e.preventDefault();
        doRedo();
      }
      if (e.key === "Escape" && fullScreen) toggleFullScreen();
    };
    const onPaste = (e: ClipboardEvent) => {
      const f = e.clipboardData?.files[0];
      if (f && canDraw) void onFile(f);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
    };
  });

  const tools: [Tool, typeof Pencil][] = [
    ["pen", Pencil],
    ["highlighter", Highlighter],
    ["eraser", Eraser],
    ["line", Minus],
    ["arrow", MoveRight],
    ["rect", Square],
    ["ellipse", Circle],
    ["text", Type],
    ["laser", Crosshair],
  ];
  const r = canvasRef.current?.getBoundingClientRect();

  return (
    <div
      ref={rootRef}
      className="whiteboard"
      data-fullscreen={fullScreen}
      data-preview={preview}
      data-student-draw={studentDraw}
    >
      {!preview && (
        <div className="board-toolbar" dir="ltr">
          {tools.map(([id, Icon]) => (
            <button
              key={id}
              title={t(lang, id)}
              data-active={tool === id}
              disabled={!canDraw}
              className="tool-btn"
              onClick={() => setTool(id)}
            >
              <Icon size={18} />
            </button>
          ))}
          <button
            title={t(lang, "image")}
            disabled={!canDraw}
            className="tool-btn"
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus size={18} />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <span className="tool-sep" />
          <Popover open={colorOpen} onOpenChange={setColorOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                title={t(lang, "color")}
                aria-label={t(lang, "color")}
                className="tool-btn tool-menu-btn"
                disabled={!canDraw}
              >
                <span className="swatch swatch-current" style={{ background: color }} />
                <ChevronDown size={12} />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="tool-menu-pop w-auto p-2" sideOffset={6}>
              <div className="swatch-grid">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    title={c}
                    className="swatch"
                    data-active={color === c}
                    style={{ background: c }}
                    onClick={() => {
                      setColor(c);
                      setColorOpen(false);
                    }}
                  />
                ))}
              </div>
            </PopoverContent>
          </Popover>
          <Popover open={sizeOpen} onOpenChange={setSizeOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                title={t(lang, "size")}
                aria-label={t(lang, "size")}
                className="tool-btn tool-menu-btn"
                disabled={!canDraw}
              >
                <span
                  className="rounded-full bg-current"
                  style={{ width: Math.min(18, size + 2), height: Math.min(18, size + 2) }}
                />
                <ChevronDown size={12} />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="tool-menu-pop w-auto p-2" sideOffset={6}>
              <div className="size-grid">
                {SIZES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="tool-btn"
                    data-active={size === s}
                    title={`${s}px`}
                    onClick={() => {
                      setSize(s);
                      setSizeOpen(false);
                    }}
                  >
                    <span
                      className="rounded-full bg-current"
                      style={{ width: Math.min(18, s + 2), height: Math.min(18, s + 2) }}
                    />
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          <span className="tool-sep" />
          <button title={t(lang, "undo")} className="tool-btn" disabled={!canDraw} onClick={undo}>
            <Undo2 size={18} />
          </button>
          <button title={t(lang, "redo")} className="tool-btn" disabled={!canDraw} onClick={doRedo}>
            <Redo2 size={18} />
          </button>
          {isAdmin && !page && (
            <select
              className="tool-select"
              value={bg}
              onChange={(e) => {
                const v = e.target.value as Bg;
                setBg(v);
                sendMsg(room, { type: "wb-bg", board: boardId, bg: v });
              }}
            >
              {(["plain", "grid", "lines", "dots"] as Bg[]).map((b) => (
                <option key={b} value={b}>
                  {t(lang, b)}
                </option>
              ))}
            </select>
          )}
          {isAdmin && hasMarks && (
            <button
              title={t(lang, "clear")}
              aria-label={t(lang, "clear")}
              className="tool-btn clear-marks"
              onClick={clearMarks}
            >
              <BrushCleaning size={18} />
            </button>
          )}
          <span className="tool-sep toolbar-end" />
          <button
            title={canDownload ? t(lang, "save") : t(lang, "downloadLocked")}
            aria-label={t(lang, "save")}
            className="tool-btn"
            disabled={!canDownload}
            onClick={exportPng}
          >
            <Download size={18} />
          </button>
          <button
            title={fullScreen ? t(lang, "exitFullScreen") : t(lang, "fullScreen")}
            aria-label={fullScreen ? t(lang, "exitFullScreen") : t(lang, "fullScreen")}
            className="tool-btn fullscreen-btn"
            data-exit={fullScreen}
            onClick={toggleFullScreen}
          >
            {fullScreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      )}
      <div
        ref={wrapRef}
        className="board-surface"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (canDraw) void onFile(e.dataTransfer.files[0]);
        }}
      >
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="board-canvas"
          data-tool={tool}
          data-locked={!canDraw}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerLeave={up}
        />
        {!canDraw && !preview && <div className="board-lock">{t(lang, "locked")}</div>}
        {textBox && r && (
          <textarea
            autoFocus
            dir="auto"
            className="board-text"
            placeholder={t(lang, "typeHere")}
            value={textBox.v}
            style={{
              left: `${(textBox.x / W) * 100}%`,
              top: `${(textBox.y / H) * 100}%`,
              color,
              fontSize: ((12 + size * 4) * r.width) / W,
            }}
            onChange={(e) => setTextBox({ ...textBox, v: e.target.value })}
            onBlur={commitText}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                commitText();
              }
              if (e.key === "Escape") setTextBox(null);
            }}
          />
        )}
      </div>
    </div>
  );
}
