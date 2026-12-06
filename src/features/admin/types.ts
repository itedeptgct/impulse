import type { AccountType, IdVerification, Profile } from "@auth/types";

export type VerificationFilter = "all" | "pending" | "approved" | "rejected";
export type VerificationAccountTypeFilter = "all" | AccountType;
export type VerificationIntakeMode = "manual" | "auto_approve" | "auto_reject";
export type AdminPostVisibilityFilter = "all" | "public" | "house";
export type AdminPostSortBy =
	| "newest"
	| "oldest"
	| "most_upvoted"
	| "most_discussed";
export type AdminUserStatusFilter = "all" | "restricted";

export interface PlatformSettings {
	id: number;
	verification_intake_mode: VerificationIntakeMode;
	auto_reject_reason: string;
	updated_by?: string | null;
	updated_at: string;
}

export interface AdminVerificationItem extends IdVerification {
	profile?: Profile | null;
	documentSignedUrl?: string | null;
}

export interface AdminStats {
	totalUsers: number;
	totalPosts?: number;
	pendingVerifications: number;
	approvedVerifications: number;
	rejectedVerifications: number;
	openReports?: number;
	pendingAppeals?: number;
	activeRestrictions?: number;
}

export interface AdminUserItem extends Profile {
	restricted_until?: string | null;
	verification?: IdVerification | null;
}

export interface BulkDeleteUsersResult {
	success: boolean;
	deletedIds: string[];
	skippedIds: string[];
	failed: Array<{ userId: string; error: string }>;
	r2Warnings?: string[];
}

export interface VerificationReviewPayload {
	verificationId: string;
	adminId: string;
	status: "approved" | "rejected";
	rejectionReason?: string;
}

export interface AdminUpdateUserPayload {
	targetUserId: string;
	username?: string;
	email?: string;
	password?: string;
	firstName?: string | null;
	lastName?: string | null;
}
