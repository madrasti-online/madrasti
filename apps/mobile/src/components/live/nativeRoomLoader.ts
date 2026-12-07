import type { ClassroomMediaRoom } from "./ClassroomMediaRoom";

// Metro resolves .native.ts in an APK / iOS build. No WebRTC import on web.
export function loadMediaRoom(): typeof ClassroomMediaRoom | null {
  return null;
}
