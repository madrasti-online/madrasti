import { api } from "./client";

export type InteractiveHomeworkItem = {
  key: string;
  kind?: string;
  title?: string;
  instructions?: string;
  lesson_id?: number | null;
  activity_id?: number | null;
  required?: boolean;
  depends_on_lesson?: boolean;
};

export type InteractiveHomework = {
  id: number;
  homework_assignment_id?: number | null;
  organisation_id: number;
  title: string;
  description?: string | null;
  due_at?: string | null;
  items: InteractiveHomeworkItem[];
  status: string;
  mode?: string;
  read_only?: boolean;
};

/** School Interactive Learning homework (study module). */
export const studySchoolApi = {
  mine: () => api<InteractiveHomework[]>("/modules/study/school/homework/mine"),
  get: (id: number) =>
    api<{
      id: number;
      title: string;
      description?: string | null;
      items: InteractiveHomeworkItem[];
      due_at?: string | null;
      status: string;
      homework_assignment_id?: number | null;
    }>(`/modules/study/school/homework/${id}`),
  itemProgress: (
    assignmentId: number,
    body: {
      item_key: string;
      status: "completed" | "in_progress" | "skipped";
      score?: number;
      max_score?: number;
      result?: Record<string, unknown>;
    },
  ) =>
    api(`/modules/study/school/homework/${assignmentId}/item-progress`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
