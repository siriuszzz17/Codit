import type { ProfileRole, ProfileRow } from "@/lib/supabase/database.types";

export type RoleGuardProfile = Pick<ProfileRow, "role">;

/**
 * O papel `founder` só existe numa conta: o banco garante isso com CHECK,
 * índice único parcial e o trigger `prevent_profile_role_escalation`, e o
 * cliente não consegue alterar `profiles.role`. Por isso basta ler o papel,
 * e o e-mail do fundador não vai para o bundle público.
 */
export function isFounder(profile: RoleGuardProfile | null | undefined): boolean {
  return profile?.role === "founder";
}

export function isAdmin(profile: RoleGuardProfile | null | undefined): boolean {
  return profile?.role === "founder" || profile?.role === "admin";
}

export function canManageAdmins(profile: RoleGuardProfile | null | undefined): boolean {
  return isFounder(profile);
}

export function canManageBadges(profile: RoleGuardProfile | null | undefined): boolean {
  return isAdmin(profile);
}

export function isFounderAccount(profile: RoleGuardProfile | null | undefined): boolean {
  return isFounder(profile);
}

export function isStaffRole(role: ProfileRole | string | null | undefined): boolean {
  return role === "founder" || role === "admin";
}

export function isStaffAccount(profile: RoleGuardProfile | null | undefined): boolean {
  return isAdmin(profile);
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
