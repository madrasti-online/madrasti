import { describe, expect, it } from "vitest";
import {
  assignmentBoardId,
  assignmentBoards,
  assignmentRecipients,
  canHearParticipant,
  type Assignment,
  type BreakoutGroup,
} from "@/components/classroom/collaboration";
import type { LessonDocument } from "@/components/classroom/documents";

const groups: BreakoutGroup[] = [
  { id: "a", name: "Group A", members: ["s1", "s2"], open: true },
  { id: "b", name: "Group B", members: ["s3"], open: true },
];
const document: LessonDocument = {
  name: "work.pdf",
  original: "data:application/pdf;base64,",
  mime: "application/pdf",
  pages: [{ text: "Solve", images: [] }],
};
const assignment: Assignment = {
  id: "task",
  title: "Fractions",
  document,
  studentIds: ["s1", "s2", "s3"],
  createdAt: 1,
};

describe("breakout groups and assignments", () => {
  it("lets group members hear each other but not another group", () => {
    expect(canHearParticipant(groups, "s1", "s2", false)).toBe(true);
    expect(canHearParticipant(groups, "s1", "s3", false)).toBe(false);
  });
  it("always lets students hear the teacher and lets the teacher monitor every group", () => {
    expect(canHearParticipant(groups, "s1", "teacher", true)).toBe(true);
    expect(canHearParticipant(groups, "teacher", "s3", false)).toBe(true);
  });
  it("limits focused teacher listening to the selected group", () => {
    expect(canHearParticipant(groups, "teacher", "s1", false, "a")).toBe(true);
    expect(canHearParticipant(groups, "teacher", "s3", false, "a")).toBe(false);
  });
  it("creates a separate assignment board for every individual student", () => {
    expect(assignmentBoards(assignment)).toEqual([
      "assignment:task:student:s1",
      "assignment:task:student:s2",
      "assignment:task:student:s3",
    ]);
  });
  it("uses one shared board and all group members for a group assignment", () => {
    const groupTask = { ...assignment, studentIds: [], groupId: "a" };
    expect(assignmentRecipients(groupTask, groups)).toEqual(["s1", "s2"]);
    expect(assignmentBoardId(groupTask, "s1")).toBe("assignment:task:group:a");
    expect(assignmentBoardId(groupTask, "s2")).toBe("assignment:task:group:a");
  });
});
