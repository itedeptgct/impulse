import type { GuildId } from "@/features/guilds/types";

export type UserRole = "user" | "house_mod" | "mod" | "admin";
export type AccountType = "student" | "instructor";
export type VerificationStatus = "pending" | "approved" | "rejected";
export type Course = "BSIT" | "BSCS";
export type YearLevel = 1 | 2 | 3 | 4 | 5;
export type SocialPlatform =
	| "facebook"
	| "instagram"
	| "github"
	| "x"
	| "linkedin"
	| "website";
export type ProfileSocialLinks = Partial<Record<SocialPlatform, string>>;

export interface Profile {
	id: string;
	username: string;
	display_name: string;
	email: string;
	role: UserRole;
	account_type?: AccountType;
	first_name?: string | null;
	last_name?: string | null;
	guild?: GuildId | null;
	course?: Course | null;
	year_level?: YearLevel | null;
	bio?: string | null;
	avatar_url?: string | null;
	banner_url?: string | null;
	social_links?: ProfileSocialLinks | null;
	major?: string | null;
	karma?: number;
	show_active_status?: boolean;
	last_seen_at?: string | null;
	expo_push_token?: string | null;
	created_at: string;
	updated_at: string;
}

export interface IdVerification {
	id: string;
	user_id: string;
	document_url: string;
	status: VerificationStatus;
	requested_account_type?: AccountType;
	rejection_reason: string | null;
	reviewed_by: string | null;
	reviewed_at: string | null;
	created_at: string;
	updated_at: string;
}
