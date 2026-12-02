import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Participant, Room } from "livekit-client";
import { GroupsPanel, type BreakoutState } from "@/components/classroom/GroupsPanel";
import { AssignmentsPanel, type AssignmentState } from "@/components/classroom/AssignmentsPanel";
import { readLesson, type LessonDocument } from "@/components/classroom/documents";

vi.mock("@/components/classroom/documents", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/classroom/documents")>();
  return { ...actual, readLesson: vi.fn() };
});

const document: LessonDocument = {
  name: "task.txt",
  original: "data:text/plain;base64,",
  mime: "text/plain",
  pages: [{ text: "Solve this", images: [] }],
};
const students = [
  { identity: "s1", name: "Student One", metadata: "{}" },
  { identity: "s2", name: "Student Two", metadata: "{}" },
] as Participant[];
const room = { localParticipant: { identity: "teacher" } } as Room;

describe("teacher collaboration panels", () => {
  it("creates a group with the two chosen students and activates their media", () => {
    const publish = vi.fn();
    const onActivate = vi.fn();
    const breakout = {
      groups: [],
      messages: [],
      unread: {},
      active: "",
      select: vi.fn(),
      publish,
    } as unknown as BreakoutState;
    render(
      <GroupsPanel
        room={room}
        isAdmin
        lang="en"
        students={students}
        breakout={breakout}
        busy={false}
        monitorGroup=""
        onMonitor={vi.fn()}
        onInterrupt={vi.fn()}
        onActivate={onActivate}
      />,
    );
    fireEvent.click(screen.getByText("Student One"));
    fireEvent.click(screen.getByText("Student Two"));
    fireEvent.click(screen.getByRole("button", { name: "Create group" }));
    const group = { id: expect.any(String), name: "Group A", members: ["s1", "s2"], open: true };
    expect(publish).toHaveBeenCalledWith([group]);
    expect(onActivate).toHaveBeenCalledWith(group);
  });

  it("sends one uploaded assignment to each selected student", async () => {
    vi.mocked(readLesson).mockResolvedValue(document);
    const create = vi.fn().mockResolvedValue(undefined);
    const assignments = { items: [], create } as unknown as AssignmentState;
    render(
      <AssignmentsPanel
        room={room}
        isAdmin
        lang="en"
        students={students}
        groups={[]}
        assignments={assignments}
        onOpen={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText("Assignment title"), { target: { value: "Fractions" } });
    fireEvent.change(screen.getByLabelText(/Choose PDF/), {
      target: { files: [new File(["Solve"], "task.txt", { type: "text/plain" })] },
    });
    fireEvent.click(screen.getByText("Student One"));
    fireEvent.click(screen.getByText("Student Two"));
    fireEvent.click(screen.getByRole("button", { name: "Send assignment" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith("Fractions", document, ["s1", "s2"], undefined),
    );
  });
});
