import type { AccountType, UserRole } from "@/features/auth/types";
import type { GuildId } from "@/features/guilds/types";

export interface SocialUserSummary {
	id: string;
	username: string;
	display_name: string | null;
	avatar_url?: string | null;
	role?: UserRole;
	account_type?: AccountType;
	guild?: GuildId | null;
	bio?: string | null;
	show_active_status?: boolean;
}

export interface FollowCounts {
	followersCount: number;
	followingCount: number;
}

export interface UserRelationship {
	isFollowing: boolean;
	isFollowedBy: boolean;
	isBlockedByMe: boolean;
	isBlockingMe: boolean;
}

export type FollowListTab = "followers" | "following";
