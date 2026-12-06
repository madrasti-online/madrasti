import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ArabicPlanWizard } from "@/components/self-study/ArabicPlanWizard";
import { selfStudyApi, type ArabicPlanOverview } from "@/lib/self-study-api";

const overview: ArabicPlanOverview = {
  learner_id: 1,
  entitled: true,
  placement: { has_result: true, starting_level: "A1", strengths: ["letters"], weak: ["vocabulary"], limited: [], recommended_goals: ["vocabulary"] },
  plan: null,
  state: "none",
  curriculum: null,
  skills_progress: [],
  upcoming: [],
  week: [],
  completed_sessions: 0,
  missed_count: 0,
  today: "2026-12-06",
};

const preview = {
  starting_level: "A1",
  goals: ["vocabulary"],
  skills_included: ["letters", "vocabulary"],
  skills_attention: ["vocabulary"],
  objectives_ar: ["يتعرف على الحروف"],
  study_days: ["mon", "tue", "wed", "thu"],
  session_minutes: 20,
  weekly_minutes: 80,
  start_on: "2026-12-07",
  item_count: 4,
  path: [
    { skill: "letters", lessons: 2, minutes: 30 },
    { skill: "vocabulary", lessons: 2, minutes: 30 },
  ],
  items: [],
  first_four_weeks: [
    { date: "2026-12-07", weekday: "Monday", session_kind: "lesson", titles: ["درس الحروف"] },
    { date: "2026-12-14", weekday: "Monday", session_kind: "monthly_assessment", title_en: "Monthly assessment", title_ar: "تقييم شهري" },
  ],
  lesson_sessions: 1,
  milestones: [],
  sufficient_content: true,
  limitation: null,
};

describe("ArabicPlanWizard", () => {
  it("walks all five steps and saves the chosen plan", async () => {
    const prev = vi.spyOn(selfStudyApi, "arabicPreview").mockResolvedValue({ preview } as never);
    const save = vi.spyOn(selfStudyApi, "arabicSave").mockResolvedValue(overview);
    const done = vi.fn();
    render(<ArabicPlanWizard learnerId={1} overview={overview} onDone={done} />);

    fireEvent.click(screen.getByText(/Set up my plan/));
    expect(screen.getByText("Your starting point")).toBeTruthy();
    expect(screen.getByText("A1")).toBeTruthy();
    fireEvent.click(screen.getByText(/Next/));

    expect(screen.getByText("What do you want to focus on?")).toBeTruthy();
    expect(screen.getByText("Suggested")).toBeTruthy();
    fireEvent.click(screen.getByText("Reading"));
    fireEvent.click(screen.getByText(/Next/));

    expect(screen.getByText("When would you like to learn?")).toBeTruthy();
    fireEvent.click(screen.getByText("Fri"));
    fireEvent.click(screen.getByText("30 min"));
    fireEvent.click(screen.getByText(/Next/));

    await waitFor(() => expect(screen.getByText("Your learning path")).toBeTruthy());
    await waitFor(() => expect(screen.getByText("Letter recognition")).toBeTruthy());
    expect(prev).toHaveBeenCalledTimes(1);
    expect(prev.mock.calls[0]![1]).toMatchObject({ goals: ["vocabulary", "reading"], session_minutes: 30 });
    expect((prev.mock.calls[0]![1] as { study_days: string[] }).study_days).toContain("fri");
    fireEvent.click(screen.getByText(/Next/));

    expect(screen.getByText("Your plan is ready to review")).toBeTruthy();
    expect(screen.getByText("Monthly assessment")).toBeTruthy();
    expect(prev).toHaveBeenCalledTimes(1); // step 5 does not refetch
    fireEvent.click(screen.getByText("Confirm my plan"));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("shows the content limitation instead of inventing lessons", async () => {
    vi.spyOn(selfStudyApi, "arabicPreview").mockResolvedValue({
      preview: { ...preview, item_count: 0, path: [], first_four_weeks: [], limitation: { en: "No approved lessons yet", ar: "لا دروس" } },
    } as never);
    render(<ArabicPlanWizard learnerId={1} overview={overview} onDone={() => {}} />);
    fireEvent.click(screen.getByText(/Set up my plan/));
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByText(/Next/));
    await waitFor(() => expect(screen.getByText("Your path is waiting for approved lessons")).toBeTruthy());
    expect(screen.getByText("No approved lessons yet")).toBeTruthy();
  });
});
