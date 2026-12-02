import type { LessonDocument } from "./documents";

export type BreakoutGroup = { id: string; name: string; members: string[]; open: boolean };
export type Assignment = {
  id: string;
  title: string;
  document: LessonDocument;
  studentIds: string[];
  groupId?: string;
  createdAt: number;
};
export type GroupMessage = {
  id: string;
  groupId: string;
  from: string;
  name: string;
  text: string;
  time: number;
};

export function groupForStudent(
  groups: BreakoutGroup[],
  identity: string,
): BreakoutGroup | undefined {
  return groups.find((group) => group.open && group.members.includes(identity));
}
export function assignmentRecipients(
  assignment: Pick<Assignment, "studentIds" | "groupId">,
  groups: BreakoutGroup[],
): string[] {
  const group = assignment.groupId
    ? groups.find((item) => item.id === assignment.groupId)
    : undefined;
  return [...new Set([...assignment.studentIds, ...(group?.members ?? [])])];
}
export function canOpenAssignment(
  assignment: Assignment,
  identity: string,
  isAdmin: boolean,
  groups: BreakoutGroup[],
): boolean {
  return isAdmin || assignmentRecipients(assignment, groups).includes(identity);
}
export function assignmentBoardId(assignment: Assignment, identity: string): string {
  return `assignment:${assignment.id}:${assignment.groupId ? `group:${assignment.groupId}` : `student:${identity}`}`;
}
export function assignmentBoards(assignment: Assignment): string[] {
  return assignment.groupId
    ? [assignmentBoardId(assignment, "")]
    : assignment.studentIds.map((id) => assignmentBoardId(assignment, id));
}
export function canHearParticipant(
  groups: BreakoutGroup[],
  viewer: string,
  speaker: string,
  speakerTeacher: boolean,
  monitorGroup?: string,
): boolean {
  if (speakerTeacher) return true;
  if (viewer === "teacher") {
    if (!monitorGroup) return true;
    const focused = groups.find((group) => group.id === monitorGroup && group.open);
    return focused ? focused.members.includes(speaker) : true;
  }
  const own = groupForStudent(groups, viewer);
  if (own) return own.members.includes(speaker);
  return !groupForStudent(groups, speaker);
}
