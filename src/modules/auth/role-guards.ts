import type { User } from "@supabase/supabase-js";
import type { ProfileRole, ProfileRow } from "@/lib/supabase/database.types";

export const FOUNDER_EMAIL = "gustavo.mnf12@gmail.com";

export type RoleGuardProfile = Pick<ProfileRow, "role"> & {
  email?: string | null;
};

export type RoleGuardUser = Pick<User, "email">;

export function normalizeRoleEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

export function isFounderEmail(email: string | null | undefined): boolean {
  return normalizeRoleEmail(email) === FOUNDER_EMAIL;
}

export function isFounder(
  profile: RoleGuardProfile | null | undefined,
  user?: RoleGuardUser | null,
): boolean {
  if (!profile || profile.role !== "founder") {
    return false;
  }

  const profileEmail = normalizeRoleEmail(profile.email);
  const userEmail = normalizeRoleEmail(user?.email);

  if (profileEmail && profileEmail !== FOUNDER_EMAIL) {
    return false;
  }

  if (userEmail && userEmail !== FOUNDER_EMAIL) {
    return false;
  }

  return profileEmail === FOUNDER_EMAIL || userEmail === FOUNDER_EMAIL;
}

export function isAdmin(
  profile: RoleGuardProfile | null | undefined,
  user?: RoleGuardUser | null,
): boolean {
  if (!profile) {
    return false;
  }
  if (profile.role === "founder") {
    return isFounder(profile, user);
  }
  return profile.role === "admin";
}

export function canManageAdmins(
  profile: RoleGuardProfile | null | undefined,
  user?: RoleGuardUser | null,
): boolean {
  return isFounder(profile, user);
}

export function canManageBadges(
  profile: RoleGuardProfile | null | undefined,
  user?: RoleGuardUser | null,
): boolean {
  return isAdmin(profile, user);
}

export function isFounderAccount(
  profile: Pick<ProfileRow, "role" | "email"> | null | undefined,
  user?: RoleGuardUser | null,
): boolean {
  return isFounder(profile, user);
}

export function isStaffRole(role: ProfileRole | string | null | undefined): boolean {
  return role === "founder" || role === "admin";
}

export function isStaffAccount(
  profile: Pick<ProfileRow, "role" | "email"> | null | undefined,
  user?: RoleGuardUser | null,
): boolean {
  return isAdmin(profile, user);
}

export function getRoleDisplayLabel(
  role: ProfileRole | string | null | undefined,
): string {
  if (role === "founder") {
    return "Fundador";
  }
  if (role === "admin") {
    return "Admin";
  }
  return "Estudante";
}
