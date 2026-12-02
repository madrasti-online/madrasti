import { describe, expect, it } from "vitest";
import {
  DEFAULT_CLASS,
  canModerate,
  drawingAllowed,
  publishSources,
} from "@/components/classroom/policy";
describe("classroom rules", () => {
  it("starts in English with automatic recording and teacher-only drawing", () => {
    expect(DEFAULT_CLASS.lang).toBe("en");
    expect(DEFAULT_CLASS.recordingWanted).toBe(false);
    expect(DEFAULT_CLASS.allowDraw).toBe(false);
  });
  it("only lets a teacher token moderate its own room", () => {
    expect(
      canModerate({ sub: "teacher", video: { room: "a", roomAdmin: true, roomJoin: true } }, "a"),
    ).toBe(true);
    expect(canModerate({ sub: "student", video: { room: "a", roomJoin: true } }, "a")).toBe(false);
    expect(
      canModerate({ sub: "teacher", video: { room: "b", roomAdmin: true, roomJoin: true } }, "a"),
    ).toBe(false);
  });
  it("removes muted media from student publishing permission", () =>
    expect(publishSources(false, true, false)).toEqual([1]));
  it("can allow one student microphone without enabling camera or screen sharing", () =>
    expect(publishSources(true, false, false)).toEqual([2]));
  it("blocks every media source when all media settings are off", () =>
    expect(publishSources(false, false, false)).toEqual([]));
  it("lets the teacher enable drawing for one student while the class default is off", () =>
    expect(drawingAllowed({ drawing: "true" }, false)).toBe(true));
  it("lets the teacher disable drawing for one student while the class default is on", () =>
    expect(drawingAllowed({ drawing: "false" }, true)).toBe(false));
  it("keeps assignment drawing available unless that student is explicitly disabled", () => {
    expect(drawingAllowed({}, false, true)).toBe(true);
    expect(drawingAllowed({ drawing: "false" }, false, true)).toBe(false);
  });
});
