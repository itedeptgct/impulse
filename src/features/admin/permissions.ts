import type { UserRole } from "@auth/types";

import type { GuildId } from "@/features/guilds/types";

export type StaffRole = "admin" | "mod" | "house_mod";

export type AdminCapability =
	| "view_verifications"
	| "review_verifications"
	| "require_reverification"
	| "manage_intake_mode"
	| "view_analytics"
	| "view_user_directory"
	| "edit_user_identity"
	| "change_user_role"
	| "change_user_house"
	| "delete_users"
	| "restrict_users"
	| "review_reports"
	| "bulk_triage_reports"
	| "review_appeals"
	| "manage_cases"
	| "view_safety_timeline"
	| "view_safety_signals"
	| "delete_posts"
	| "view_audit_log";

export type PermissionScope = "global" | "house" | "none";

export interface RolePermissionEntry {
	allowed: boolean;
	scope: PermissionScope;
	note?: string;
}

export interface CapabilityMeta {
	key: AdminCapability;
	label: string;
	category:
		| "VERIFICATION & IDENTITY"
		| "MODERATION & CASES"
		| "USERS & SYSTEM";
	destructive?: boolean;
	roles: Record<StaffRole, RolePermissionEntry>;
}

export const STAFF_PERMISSION_MATRIX: readonly CapabilityMeta[] = [
	{
		key: "view_verifications",
		label: "View verification queue & IDs",
		category: "VERIFICATION & IDENTITY",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: false, scope: "none" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "review_verifications",
		label: "Approve or reject ID submissions",
		category: "VERIFICATION & IDENTITY",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: false, scope: "none" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "require_reverification",
		label: "Require user ID reverification",
		category: "VERIFICATION & IDENTITY",
		destructive: true,
		roles: {
			admin: {
				allowed: true,
				scope: "global",
				note: "Non-admin accounts only; audited",
			},
			mod: { allowed: false, scope: "none" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "manage_intake_mode",
		label: "Change verification intake mode",
		category: "VERIFICATION & IDENTITY",
		destructive: true,
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: false, scope: "none" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "review_reports",
		label: "Review, assign & resolve reports",
		category: "MODERATION & CASES",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: true, scope: "house" },
		},
	},
	{
		key: "bulk_triage_reports",
		label: "Previewed bulk report & appeal triage",
		category: "MODERATION & CASES",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: true, scope: "house" },
		},
	},
	{
		key: "review_appeals",
		label: "Approve or reject restriction appeals",
		category: "MODERATION & CASES",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: true, scope: "house" },
		},
	},
	{
		key: "manage_cases",
		label: "Claim, assign & annotate unified cases",
		category: "MODERATION & CASES",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: true, scope: "house" },
		},
	},
	{
		key: "view_safety_timeline",
		label: "Inspect chronological user safety timeline",
		category: "MODERATION & CASES",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: true, scope: "house" },
		},
	},
	{
		key: "view_safety_signals",
		label: "View aggregate abuse/block counts (audited)",
		category: "MODERATION & CASES",
		roles: {
			admin: {
				allowed: true,
				scope: "global",
				note: "Counts only; raw block graph hidden",
			},
			mod: {
				allowed: true,
				scope: "global",
				note: "Counts only; raw block graph hidden",
			},
			house_mod: {
				allowed: true,
				scope: "house",
				note: "Counts only; house members",
			},
		},
	},
	{
		key: "delete_posts",
		label: "Purge posts & bulk delete content",
		category: "MODERATION & CASES",
		destructive: true,
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: true, scope: "house" },
		},
	},
	{
		key: "restrict_users",
		label: "Restrict (1h/6h/1d/3d/1w) or lift restrictions",
		category: "USERS & SYSTEM",
		destructive: true,
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "view_user_directory",
		label: "Browse full user directory",
		category: "USERS & SYSTEM",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "edit_user_identity",
		label: "Edit user profile, house & account type",
		category: "USERS & SYSTEM",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: false, scope: "none" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "change_user_role",
		label: "Assign staff & moderator roles",
		category: "USERS & SYSTEM",
		destructive: true,
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: false, scope: "none" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "delete_users",
		label: "Permanently delete user accounts",
		category: "USERS & SYSTEM",
		destructive: true,
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: false, scope: "none" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "view_analytics",
		label: "View operational analytics & trends",
		category: "USERS & SYSTEM",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: false, scope: "none" },
		},
	},
	{
		key: "view_audit_log",
		label: "Inspect moderation & admin audit logs",
		category: "USERS & SYSTEM",
		roles: {
			admin: { allowed: true, scope: "global" },
			mod: { allowed: true, scope: "global" },
			house_mod: { allowed: true, scope: "house" },
		},
	},
];

export function isStaffRole(
	role: UserRole | (string & {}) | null | undefined,
): role is StaffRole {
	return role === "admin" || role === "mod" || role === "house_mod";
}

export function getCapabilityEntry(
	role: UserRole | (string & {}) | null | undefined,
	capability: AdminCapability,
): RolePermissionEntry {
	if (!isStaffRole(role)) {
		return { allowed: false, scope: "none" };
	}
	const meta = STAFF_PERMISSION_MATRIX.find((c) => c.key === capability);
	return meta ? meta.roles[role] : { allowed: false, scope: "none" };
}

export function hasAdminCapability(
	role: UserRole | (string & {}) | null | undefined,
	capability: AdminCapability,
): boolean {
	return getCapabilityEntry(role, capability).allowed;
}

export function canActOnHouseTarget(
	role: UserRole | (string & {}) | null | undefined,
	actorGuild: GuildId | null | undefined,
	targetGuild: GuildId | null | undefined,
	capability: AdminCapability,
): boolean {
	const entry = getCapabilityEntry(role, capability);
	if (!entry.allowed) return false;
	if (entry.scope === "global") return true;
	if (entry.scope === "house") {
		return Boolean(actorGuild && targetGuild && actorGuild === targetGuild);
	}
	return false;
}
