import type { TemplateId, Lang } from "./templates";
export const DEFAULT_CLASS = {
  template: "quran" as TemplateId,
  lang: "en" as Lang,
  allowDraw: false,
  allowDownload: false,
  microphones: true,
  cameras: true,
  screenShare: true,
  recordingWanted: false,
};
export type ClassState = typeof DEFAULT_CLASS & { startedAt: number; recordingError?: string };
export function parseState(metadata?: string): ClassState {
  try {
    const v = JSON.parse(metadata || "{}") as Partial<ClassState>;
    return { ...DEFAULT_CLASS, ...v, startedAt: typeof v.startedAt === "number" ? v.startedAt : 0 };
  } catch {
    return { ...DEFAULT_CLASS, startedAt: 0 };
  }
}
export function isTeacher(metadata?: string): boolean {
  try {
    return (JSON.parse(metadata || "{}") as { role?: string }).role === "admin";
  } catch {
    return false;
  }
}
export function canModerate(
  claims: { video?: { room?: string; roomAdmin?: boolean; roomJoin?: boolean }; sub?: string },
  room: string,
): boolean {
  return Boolean(
    claims.sub &&
    claims.video?.room === room &&
    claims.video.roomAdmin === true &&
    claims.video.roomJoin === true,
  );
}
export function publishSources(
  microphones: boolean,
  cameras: boolean,
  screenShare: boolean,
): number[] {
  return [...(cameras ? [1] : []), ...(microphones ? [2] : []), ...(screenShare ? [3, 4] : [])];
}
export function drawingAllowed(
  attributes: Record<string, string | undefined>,
  classDefault: boolean,
  assignment = false,
): boolean {
  if (attributes["drawing"] === "false") return false;
  return assignment || attributes["drawing"] === "true" || classDefault;
}
export function formatTime(start: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - start) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
