import { api } from "./client";
import { opsApi, type LiveSessionRow } from "./ops";

export type ClassroomMode = "student" | "teacher" | "tutor";
export type HostClasses = {
  organisation_id: number;
  classes: { id: number; name: string }[];
};
export type ClassroomSession = LiveSessionRow & {
  class_group_id?: number | null;
  organisation_id?: number | null;
  scheduled_end?: string | null;
  is_past?: boolean;
};
export type RoomCredentials = {
  token: string;
  url: string;
  title?: string;
  classroom_url?: string | null;
};

const root = "/modules/classroom";
const orgQuery = (id?: number) =>
  id ? `?organisation_id=${encodeURIComponent(id)}` : "";

export const classroomApi = {
  hostClasses(organisationId?: number) {
    return api<HostClasses>(
      `${root}/school/host-classes${orgQuery(organisationId)}`,
    );
  },
  list(
    mode: ClassroomMode,
    organisationId?: number,
    classId?: number | null,
  ): Promise<ClassroomSession[]> {
    const query = [
      mode !== "student" && `host_scope=${mode}`,
      mode === "teacher" &&
        organisationId &&
        `organisation_id=${organisationId}`,
      classId && `class_id=${classId}`,
    ]
      .filter(Boolean)
      .join("&");
    return api(`${root}/sessions/live${query ? `?${query}` : ""}`);
  },
  createSchoolSession(
    title: string,
    organisationId: number,
    classGroupId: number | "school",
  ) {
    // Join promotes this row to live and notifies its audience only once the
    // teacher actually obtains credentials. The create response is not a token.
    return api<ClassroomSession>(
      `${root}/sessions${orgQuery(organisationId)}`,
      {
        method: "POST",
        body: JSON.stringify({
          title,
          delivery_mode: "online",
          start_now: false,
          class_group_id: classGroupId === "school" ? null : classGroupId,
        }),
      },
    );
  },
  startTutor: opsApi.tutorLiveStart,
  join: opsApi.liveJoin,
  access: opsApi.liveAccess,
  cancelSession(id: number, reason: string) {
    return api<{ id: number; status: "cancelled"; notified: number }>(
      `${root}/sessions/${id}/cancel`,
      {
        method: "POST",
        body: JSON.stringify({ reason }),
      },
    );
  },
};
