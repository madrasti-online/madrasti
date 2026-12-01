import { describe, expect, it } from "vitest";
import { schoolSignupStepNumbers, schoolSignupSteps, tutorSignupSteps, registrationDetails, validateRegistrationStep } from "@/data/registration";

describe("Simple registration rules", () => {
  it("keeps exactly school steps 1, 3, 4, 7, 8, 14", () => {
    expect(schoolSignupStepNumbers).toEqual([1, 3, 4, 7, 8, 14]);
    expect(schoolSignupSteps).toHaveLength(6);
  });
  for (const [role, steps] of [["school", schoolSignupSteps], ["tutor", tutorSignupSteps]] as const) {
    it(`${role} requires only name email mobile and accepted terms`, () => {
      expect(steps.flatMap(s => s.fields.filter(f => f.required).map(f => f.key))).toEqual(["firstName", role === "school" ? "workEmail" : "email", "mobile", "terms"]);
      const step = steps[0];
      expect(step).toBeDefined(); if (!step) return;
      const data = { firstName: "Alex Ahmed", [role === "school" ? "workEmail" : "email"]: "alex@example.com", mobile: "07700900123", terms: true };
      expect(validateRegistrationStep(step, data)).toEqual([]);
      expect(validateRegistrationStep(step, { ...data, terms: false })).toContain("I accept the Terms & Conditions");
      expect(validateRegistrationStep(step, { ...data, firstName: " " })).toContain("Full name");
    });
    it(`${role} allows every optional signup step to be skipped`, () => {
      expect(steps.slice(1).flatMap(s => validateRegistrationStep(s, {}))).toEqual([]);
    });
  }
  it("preserves removed information for dashboard completion", () => {
    expect(registrationDetails.school).toHaveLength(13);
    expect(registrationDetails.tutor).toHaveLength(7);
    expect(registrationDetails.tutor.flatMap(s => s.fields.map(f => f.key))).toContain("idFront");
    expect(registrationDetails.school.flatMap(s => s.fields.map(f => f.key))).toContain("legalName");
  });
});