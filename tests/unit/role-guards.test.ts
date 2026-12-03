import { describe, expect, it } from "vitest";
import {
  FOUNDER_EMAIL,
  canManageAdmins,
  canManageBadges,
  getRoleDisplayLabel,
  isAdmin,
  isFounder,
  isFounderEmail,
} from "@/modules/auth/role-guards";

describe("role-guards", () => {
  it("recognizes official founder only when role and email match", () => {
    const founderProfile = {
      role: "founder" as const,
      email: "Gustavo.MNF12@gmail.com",
    };

    expect(isFounderEmail(founderProfile.email)).toBe(true);
    expect(isFounder(founderProfile)).toBe(true);
    expect(isAdmin(founderProfile)).toBe(true);
    expect(canManageAdmins(founderProfile)).toBe(true);
    expect(canManageBadges(founderProfile)).toBe(true);
  });

  it("rejects spoofed founder role with non-founder email", () => {
    const spoofedProfile = {
      role: "founder" as const,
      email: "outro@codit.dev",
    };

    expect(isFounder(spoofedProfile)).toBe(false);
    expect(isAdmin(spoofedProfile)).toBe(false);
    expect(canManageAdmins(spoofedProfile)).toBe(false);
    expect(canManageBadges(spoofedProfile)).toBe(false);
  });

  it("rejects founder if auth user email mismatches founder email", () => {
    const profile = {
      role: "founder" as const,
      email: FOUNDER_EMAIL,
    };

    expect(isFounder(profile, { email: "spoof@codit.dev" })).toBe(false);
    expect(canManageAdmins(profile, { email: "spoof@codit.dev" })).toBe(false);
  });

  it("grants admin badge permissions but blocks admin management", () => {
    const adminProfile = {
      role: "admin" as const,
      email: "admin@codit.dev",
    };

    expect(isFounder(adminProfile)).toBe(false);
    expect(isAdmin(adminProfile)).toBe(true);
    expect(canManageAdmins(adminProfile)).toBe(false);
    expect(canManageBadges(adminProfile)).toBe(true);
  });

  it("denies privileged guards for student and null profiles", () => {
    const studentProfile = {
      role: "student" as const,
      email: "aluno@codit.dev",
    };

    expect(isFounder(studentProfile)).toBe(false);
    expect(isAdmin(studentProfile)).toBe(false);
    expect(canManageAdmins(studentProfile)).toBe(false);
    expect(canManageBadges(studentProfile)).toBe(false);

    expect(isFounder(null)).toBe(false);
    expect(isAdmin(undefined)).toBe(false);
    expect(canManageAdmins(null)).toBe(false);
  });

  it("returns expected Portuguese role labels", () => {
    expect(getRoleDisplayLabel("founder")).toBe("Fundador");
    expect(getRoleDisplayLabel("admin")).toBe("Admin");
    expect(getRoleDisplayLabel("student")).toBe("Estudante");
    expect(getRoleDisplayLabel(null)).toBe("Estudante");
  });
});
