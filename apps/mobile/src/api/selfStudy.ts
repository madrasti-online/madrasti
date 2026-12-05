import { api } from "./client";

export type SelfStudyPublicStatus = {
  module_enabled: boolean;
  public_assessment_enabled: boolean;
};

export const selfStudyApi = {
  publicStatus: () => api<SelfStudyPublicStatus>("/modules/self_study/assessment/public-status", { auth: false }),
};
