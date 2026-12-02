import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatPanel, type ChatState } from "@/components/classroom/ChatPanel";

const teacher = {
  identity: "teacher-1",
  name: "Teacher Test",
  metadata: JSON.stringify({ role: "admin" }),
};
const student = {
  identity: "student-1",
  name: "Student Test",
  metadata: JSON.stringify({ role: "student" }),
};

vi.mock("@livekit/components-react", () => ({
  useRoomContext: () => ({ localParticipant: student }),
  useParticipants: () => [student, teacher],
}));

function chatState(send: (to: string, text: string) => Promise<void>): ChatState {
  return {
    messages: [],
    unread: {},
    total: 0,
    active: "",
    setActive: vi.fn(),
    markRead: vi.fn(),
    send,
    last: null,
    clearLast: vi.fn(),
  } as unknown as ChatState;
}

describe("student chat", () => {
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("enables the message box and sends a private message to the teacher", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    render(<ChatPanel isAdmin={false} lang="en" chat={chatState(send)} />);
    const message = screen.getByLabelText("Message");
    expect(message).toBeEnabled();
    fireEvent.change(message, { target: { value: "Teacher, please allow my microphone." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    });
    expect(send).toHaveBeenCalledWith("teacher-1", "Teacher, please allow my microphone.");
    expect(message).toHaveValue("");
  });
});
