import { describe, expect, it } from "vitest";
import { dashboards } from "@/data/dashboards";
import { canEditRecords, editorFields, validateRecord } from "@/data/dashboard-editor";

describe("Dashboard editing", () => {
  it("allows tutors to create homework with a class and instructions", () => {
    const spec = dashboards.tutor.find(p => p.id === "homework");
    if (!spec) throw new Error("Missing homework page");
    expect(canEditRecords("tutor", "homework")).toBe(true);
    const fields = editorFields(spec, "tutor");
    expect(validateRecord(fields, { task: "Tajweed revision", class: "Tajweed Intensive", instructions: "Read pages 4–8" })).toEqual({});
    expect(validateRecord(fields, { task: "Tajweed revision" })).toHaveProperty("class");
    expect(validateRecord(fields, { task: "Tajweed revision", class: "Tajweed Intensive" })).toHaveProperty("instructions");
  });
  it("allows tutors to create their own assessments and questions", () => {
    const spec = dashboards.tutor.find(p => p.id === "assessments");
    if (!spec) throw new Error("Missing assessments page");
    expect(canEditRecords("tutor", "assessments")).toBe(true);
    const fields = editorFields(spec, "tutor");
    expect(validateRecord(fields, { assessment: "Vocabulary quiz", class: "Arabic Level 2", instructions: "Answer all questions", max_marks: "20", questions: "Translate kitab" })).toEqual({});
    expect(validateRecord(fields, { assessment: "Vocabulary quiz", class: "Arabic Level 2", instructions: "Answer all questions", max_marks: "0", questions: "Translate kitab" })).toHaveProperty("max_marks");
  });
  it("provides class configuration for school administrators and tutors", () => {
    for (const role of ["school", "tutor"] as const) {
      const spec = dashboards[role].find(p => p.id === "classes");
      if (!spec) throw new Error("Missing classes page");
      expect(canEditRecords(role, spec.id)).toBe(true);
      expect(editorFields(spec, role).map(f => f.key)).toEqual(expect.arrayContaining(["start_time", "duration", "capacity", "meeting_url"]));
    }
  });
  it("does not turn parent access or financial logs into editable records", () => {
    expect(canEditRecords("parent", "homework")).toBe(false);
    expect(canEditRecords("tutor", "payouts")).toBe(false);
    expect(canEditRecords("admin", "audit")).toBe(false);
  });
});