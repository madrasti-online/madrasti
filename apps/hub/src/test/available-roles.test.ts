import { describe, expect, it } from "vitest";
import { listAvailableRoles, type ApiAuthUser } from "@/lib/api-auth";

function user(partial: Partial<ApiAuthUser>): ApiAuthUser {
  return {
    id: 1,
    email: "school@example.com",
    full_name: "School Admin",
    preferred_language: "en",
    global_role: "user",
    memberships: [],
    tutor_profile: null,
    ...partial,
  };
}

describe("One email one profile", () => {
  it("keeps a school login on the school profile even if it was labelled parent", () => {
    expect(
      listAvailableRoles(
        user({
          account_kind: "parent",
          memberships: [{ organisation_id: 19, role: "school_admin" }],
        }),
      ),
    ).toEqual(["school"]);
  });

  it("does not add a parent switch beside a school profile", () => {
    expect(
      listAvailableRoles(
        user({
          account_kind: "parent",
          memberships: [
            { organisation_id: 19, role: "school_admin" },
            { organisation_id: 19, role: "parent" },
          ],
        }),
      ),
    ).toEqual(["school"]);
  });

  it("keeps a parent login on the parent profile", () => {
    expect(
      listAvailableRoles(
        user({
          email: "parent@example.com",
          account_kind: "parent",
          memberships: [{ organisation_id: 3, role: "parent" }],
        }),
      ),
    ).toEqual(["parent"]);
  });
});
