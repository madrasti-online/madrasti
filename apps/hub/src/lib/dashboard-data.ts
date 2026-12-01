import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { DashboardUser } from "@/lib/dashboard-session";
import { defaultPageSettings, demoRecords, type EditableRecord, type PageSettings, type RecordFields } from "@/data/dashboard-editor";
import type { PageSpec } from "@/data/dashboards";

export type DashboardData = { records: EditableRecord[]; settings: PageSettings };
function stringFields(raw: unknown): RecordFields {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}
export function dashboardQuery(user: DashboardUser, spec: PageSpec) {
  return queryOptions({
    queryKey: ["dashboard-data", user.mode, user.id, user.role, spec.id],
    staleTime: user.mode === "demo" ? Infinity : 30_000,
    queryFn: async (): Promise<DashboardData> => {
      if (user.mode === "demo") return { records: demoRecords(spec), settings: { ...defaultPageSettings } };
      const [records, settings] = await Promise.all([
        supabase.from("dashboard_records").select("id,fields").eq("owner_id", user.id).eq("role_scope", user.role).eq("page_id", spec.id).order("created_at", { ascending: false }),
        supabase.from("dashboard_settings").select("settings").eq("owner_id", user.id).eq("role_scope", user.role).eq("page_id", spec.id).maybeSingle(),
      ]);
      if (records.error || settings.error) throw new Error("Could not load your saved dashboard. Please try again.");
      const raw = settings.data?.settings;
      const config = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      return { records: (records.data ?? []).map(r => ({ id: r.id, fields: stringFields(r.fields) })), settings: {
        enabled: typeof config["enabled"] === "boolean" ? config["enabled"] : true,
        notifications: typeof config["notifications"] === "boolean" ? config["notifications"] : true,
        defaultStatus: typeof config["defaultStatus"] === "string" ? config["defaultStatus"] : "Draft",
        description: typeof config["description"] === "string" ? config["description"] : "",
      } };
    },
  });
}
export async function persistRecord(user: DashboardUser, page: string, record: EditableRecord, creating: boolean) {
  if (user.mode === "demo") return;
  const result = creating
    ? await supabase.from("dashboard_records").insert({ id: record.id, owner_id: user.id, role_scope: user.role, page_id: page, fields: record.fields })
    : await supabase.from("dashboard_records").update({ fields: record.fields, updated_at: new Date().toISOString() }).eq("id", record.id).eq("owner_id", user.id);
  if (result.error) throw new Error("Your changes could not be saved. Please try again.");
}
export async function removeRecord(user: DashboardUser, id: string) {
  if (user.mode === "demo") return;
  const { error } = await supabase.from("dashboard_records").delete().eq("id", id).eq("owner_id", user.id);
  if (error) throw new Error("This record could not be deleted. Please try again.");
}
export async function persistSettings(user: DashboardUser, page: string, settings: PageSettings) {
  if (user.mode === "demo") return;
  const { error } = await supabase.from("dashboard_settings").upsert({ owner_id: user.id, role_scope: user.role, page_id: page, settings, updated_at: new Date().toISOString() }, { onConflict: "owner_id,role_scope,page_id" });
  if (error) throw new Error("Your settings could not be saved. Please try again.");
}