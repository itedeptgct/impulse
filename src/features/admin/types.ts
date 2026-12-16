import type {
	AccountType,
	IdVerification,
	Profile,
	VerificationStatus,
} from "@auth/types";

import type { GuildId } from "@/features/guilds/types";

export type VerificationFilter =
	| "all"
	| "pending"
	| "approved"
	| "rejected"
	| "none";
export type VerificationAccountTypeFilter = "all" | AccountType;
export type VerificationHouseFilter = "all" | "none" | GuildId;
export type VerificationSortBy = "newest" | "oldest";
export type VerificationIntakeMode = "manual" | "auto_approve" | "auto_reject";

export type AdminPostVisibilityFilter = "all" | "public" | "house";
export type AdminPostTypeFilter = "all" | "post" | "dispatch" | "event";
export type AdminPostContentFilter = "all" | "image" | "code" | "edited";
export type AdminPostDateRangeFilter = "all" | "24h" | "7d" | "30d";
export type AdminPostSortBy =
	| "newest"
	| "oldest"
	| "most_upvoted"
	| "most_discussed";

export type AdminUserStatusFilter = "all" | "active" | "restricted";
export type AdminUserVerificationFilter =
	| "all"
	| "approved"
	| "pending"
	| "rejected"
	| "none";
export type AdminUserGuildFilter = "all" | "none" | GuildId;
export type AdminUserAccountTypeFilter = "all" | AccountType;
export type AdminUserSortBy = "newest" | "oldest" | "karma" | "name";

export type AdminAppealsSortBy = "newest" | "oldest";

export interface PlatformSettings {
	id: number;
	verification_intake_mode: VerificationIntakeMode;
	auto_reject_reason: string;
	updated_by?: string | null;
	updated_at: string;
}

export interface AdminVerificationItem extends Omit<IdVerification, "status"> {
	status: VerificationStatus | "none";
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

export interface AdminUsersPage {
	items: AdminUserItem[];
	totalCount: number;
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

export interface ModerationAnalytics {
	avgResolutionHours: number | null;
	medianResolutionHours: number | null;
	resolved30dCount: number;
	reportsLast7d: number;
	reportsPrev7d: number;
	openQueueAge: {
		under24h: number;
		oneToThreeDays: number;
		overThreeDays: number;
	};
	reportCategories: {
		spam: number;
		harassment: number;
		misinformation: number;
		inappropriate: number;
		other: number;
	};
	appealOutcomes: {
		pending: number;
		approved: number;
		rejected: number;
		overturnRatePercent: number | null;
	};
}

export interface BulkPreviewItem {
	id: string;
	title: string;
	subtitle?: string;
	badge?: string;
}
