import type { PageSpec } from "@/data/dashboards";
import type { Role } from "@/lib/demo-accounts";

export type EditorField = { key: string; label: string; type: "text" | "textarea" | "number" | "date" | "time" | "url" | "email" | "select"; options?: string[]; required?: boolean };
export type RecordFields = Record<string, string>;
export type PageSettings = { enabled: boolean; notifications: boolean; defaultStatus: string; description: string };
export type EditableRecord = { id: string; fields: RecordFields };
export const defaultPageSettings: PageSettings = { enabled: true, notifications: true, defaultStatus: "Draft", description: "" };
const keyFor = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "_");
const protectedPages = new Set(["audit", "activity", "system", "earnings", "payouts", "transactions", "payroll", "subscription-plan", "subscriptions", "apiOps", "jobs", "adminStaff", "users", "bank", "verification", "teacherVerification", "approvals", "refunds", "returns", "gdpr", "safeguarding", "risk"]);
export function canEditRecords(role: Role, page: string) { return role !== "parent" && !protectedPages.has(page); }
export function editorFields(spec: PageSpec, role: Role): EditorField[] {
  const columns = (spec.cols ?? "Title,Status").split(",");
  const fields: EditorField[] = columns.map((label, index) => ({ key: keyFor(label), label, type: label === "Status" ? "select" : /^(Email|Contact email)$/.test(label) ? "email" : "text", ...(label === "Status" ? { options: ["Draft", "Active", "Open", "Scheduled", "Published", "Archived", "Completed", "Disabled"] } : {}), ...(index === 0 ? { required: true } : {}) }));
  const add = (field: EditorField) => { if (!fields.some(f => f.key === field.key)) fields.push(field); };
  if (["homework", "assessments"].includes(spec.id)) {
    for (const field of fields) {
      if (["due", "date", "set"].includes(field.key)) field.type = "date";
      if (field.key === "class") { field.type = "select"; field.options = []; field.required = true; }
    }
    add({ key: "class", label: "Class", type: "select", options: [], required: true });
    add({ key: "instructions", label: "Instructions", type: "textarea", required: true });
    add({ key: "subject", label: "Subject", type: "text" });
    add({ key: "attachment_url", label: "Resource link", type: "url" });
    if (spec.id === "assessments") {
      add({ key: "max_marks", label: "Maximum marks", type: "number", required: true });
      add({ key: "questions", label: "Questions", type: "textarea", required: true });
    }
  } else if (["classes", "onlineOps"].includes(spec.id)) {
    add({ key: "subject", label: "Subject", type: "text" });
    add({ key: "description", label: "Description", type: "textarea" });
    add({ key: "day", label: "Day", type: "select", options: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] });
    add({ key: "start_time", label: "Start time", type: "time" });
    add({ key: "duration", label: "Duration (minutes)", type: "number" });
    add({ key: "capacity", label: "Maximum students", type: "number" });
    add({ key: "meeting_url", label: "Meeting link", type: "url" });
    if (role === "tutor") add({ key: "teacher", label: "Teacher", type: "text" });
  } else {
    add({ key: "notes", label: "Notes", type: "textarea" });
    if (["resources", "recordings", "documents", "content", "products", "schools", "shop"].includes(spec.id)) add({ key: "resource_url", label: "Image or resource link", type: "url" });
  }
  return fields;
}
export function validateRecord(fields: EditorField[], values: RecordFields): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const value = values[field.key]?.trim() ?? "";
    if (field.required && !value) errors[field.key] = `Enter ${field.label.toLowerCase()}`;
    else if (value && field.type === "number" && (!Number.isFinite(Number(value)) || Number(value) <= 0)) errors[field.key] = "Enter a number greater than zero";
    else if (value && field.type === "url") {
      try { const url = new URL(value); if (!["http:", "https:"].includes(url.protocol)) errors[field.key] = "Enter an http or https link"; } catch { errors[field.key] = "Enter a valid link"; }
    }
  }
  return errors;
}
export function demoRecords(spec: PageSpec): EditableRecord[] {
  const columns = (spec.cols ?? "").split(",").filter(Boolean);
  return (spec.rows ?? "").split(";").filter(Boolean).map((row, index) => ({ id: `demo-${spec.id}-${index}`, fields: Object.fromEntries(row.split(",").map((value, i) => [keyFor(columns[i] ?? `Field ${i}`), value.trim()])) }));
}
export function columnKey(label: string) { return keyFor(label); }