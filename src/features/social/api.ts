import { supabase } from "@lib/supabase";

import type {
	FollowCounts,
	SocialUserSummary,
	UserRelationship,
} from "./types";

const PROFILE_SUMMARY_SELECT = `
	id,
	username,
	display_name,
	avatar_url,
	role,
	account_type,
	guild,
	bio,
	show_active_status
`;

export function isMissingSocialTableError(error: unknown): boolean {
	if (!error || typeof error !== "object") return false;
	const err = error as { code?: string; message?: string };
	const code = err.code ?? "";
	const msg = (err.message ?? "").toLowerCase();
	return (
		code === "42P01" ||
		code === "PGRST205" ||
		msg.includes("user_follows") ||
		msg.includes("user_blocks")
	);
}

function normalizeSocialProfileRow(raw: unknown): SocialUserSummary | null {
	const obj = Array.isArray(raw) ? raw[0] : raw;
	if (!obj || typeof obj !== "object") return null;
	const record = obj as Record<string, unknown>;
	if (typeof record.id !== "string") return null;
	return {
		id: record.id,
		username: typeof record.username === "string" ? record.username : "",
		display_name:
			typeof record.display_name === "string"
				? record.display_name
				: null,
		avatar_url:
			typeof record.avatar_url === "string" ? record.avatar_url : null,
		role: record.role as SocialUserSummary["role"],
		account_type: record.account_type as SocialUserSummary["account_type"],
		guild: (record.guild as SocialUserSummary["guild"]) ?? null,
		bio: typeof record.bio === "string" ? record.bio : null,
		show_active_status:
			typeof record.show_active_status === "boolean"
				? record.show_active_status
				: undefined,
	};
}

export async function fetchMySocialState(userId: string): Promise<{
	followingIds: string[];
	blockedIds: string[];
	blockedByIds: string[];
}> {
	const [followsResult, blocksResult] = await Promise.all([
		supabase
			.from("user_follows")
			.select("following_id")
			.eq("follower_id", userId),
		supabase
			.from("user_blocks")
			.select("blocker_id, blocked_id")
			.or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`),
	]);

	if (followsResult.error) {
		if (isMissingSocialTableError(followsResult.error)) {
			return { followingIds: [], blockedIds: [], blockedByIds: [] };
		}
		throw followsResult.error;
	}

	if (blocksResult.error) {
		if (isMissingSocialTableError(blocksResult.error)) {
			return {
				followingIds: (followsResult.data ?? []).map(
					(r) => r.following_id as string,
				),
				blockedIds: [],
				blockedByIds: [],
			};
		}
		throw blocksResult.error;
	}

	const followingIds = (followsResult.data ?? [])
		.map((r) => r.following_id as string)
		.filter(Boolean);

	const blockedIds: string[] = [];
	const blockedByIds: string[] = [];

	for (const row of blocksResult.data ?? []) {
		const blockerId = row.blocker_id as string;
		const blockedId = row.blocked_id as string;
		if (blockerId === userId && blockedId) {
			blockedIds.push(blockedId);
		} else if (blockedId === userId && blockerId) {
			blockedByIds.push(blockerId);
		}
	}

	return { followingIds, blockedIds, blockedByIds };
}

export async function fetchFollowCounts(
	targetUserId: string,
): Promise<FollowCounts> {
	const [followersResult, followingResult] = await Promise.all([
		supabase
			.from("user_follows")
			.select("follower_id", { count: "exact", head: true })
			.eq("following_id", targetUserId),
		supabase
			.from("user_follows")
			.select("following_id", { count: "exact", head: true })
			.eq("follower_id", targetUserId),
	]);

	if (followersResult.error) {
		if (isMissingSocialTableError(followersResult.error)) {
			return { followersCount: 0, followingCount: 0 };
		}
		throw followersResult.error;
	}

	if (followingResult.error) {
		if (isMissingSocialTableError(followingResult.error)) {
			return {
				followersCount: followersResult.count ?? 0,
				followingCount: 0,
			};
		}
		throw followingResult.error;
	}

	return {
		followersCount: followersResult.count ?? 0,
		followingCount: followingResult.count ?? 0,
	};
}

export async function fetchUserRelationship(
	viewerId: string,
	targetUserId: string,
): Promise<UserRelationship> {
	if (!viewerId || !targetUserId || viewerId === targetUserId) {
		return {
			isFollowing: false,
			isFollowedBy: false,
			isBlockedByMe: false,
			isBlockingMe: false,
		};
	}

	const [followingRes, followedByRes, blocksRes] = await Promise.all([
		supabase
			.from("user_follows")
			.select("follower_id")
			.eq("follower_id", viewerId)
			.eq("following_id", targetUserId)
			.maybeSingle(),
		supabase
			.from("user_follows")
			.select("follower_id")
			.eq("follower_id", targetUserId)
			.eq("following_id", viewerId)
			.maybeSingle(),
		supabase
			.from("user_blocks")
			.select("blocker_id, blocked_id")
			.or(
				`and(blocker_id.eq.${viewerId},blocked_id.eq.${targetUserId}),and(blocker_id.eq.${targetUserId},blocked_id.eq.${viewerId})`,
			),
	]);

	if (
		(followingRes.error && isMissingSocialTableError(followingRes.error)) ||
		(blocksRes.error && isMissingSocialTableError(blocksRes.error))
	) {
		return {
			isFollowing: false,
			isFollowedBy: false,
			isBlockedByMe: false,
			isBlockingMe: false,
		};
	}

	if (followingRes.error) throw followingRes.error;
	if (
		followedByRes.error &&
		!isMissingSocialTableError(followedByRes.error)
	) {
		throw followedByRes.error;
	}
	if (blocksRes.error) throw blocksRes.error;

	let isBlockedByMe = false;
	let isBlockingMe = false;
	for (const row of blocksRes.data ?? []) {
		if (row.blocker_id === viewerId && row.blocked_id === targetUserId) {
			isBlockedByMe = true;
		} else if (
			row.blocker_id === targetUserId &&
			row.blocked_id === viewerId
		) {
			isBlockingMe = true;
		}
	}

	return {
		isFollowing: Boolean(followingRes.data),
		isFollowedBy: Boolean(followedByRes.data),
		isBlockedByMe,
		isBlockingMe,
	};
}

export async function followUser(
	followerId: string,
	followingId: string,
): Promise<void> {
	const { error } = await supabase
		.from("user_follows")
		.upsert(
			{ follower_id: followerId, following_id: followingId },
			{ onConflict: "follower_id,following_id", ignoreDuplicates: true },
		);

	if (error) throw error;
}

export async function unfollowUser(
	followerId: string,
	followingId: string,
): Promise<void> {
	const { error } = await supabase
		.from("user_follows")
		.delete()
		.eq("follower_id", followerId)
		.eq("following_id", followingId);

	if (error) throw error;
}

export async function blockUser(
	blockerId: string,
	blockedId: string,
): Promise<void> {
	const { error } = await supabase
		.from("user_blocks")
		.upsert(
			{ blocker_id: blockerId, blocked_id: blockedId },
			{ onConflict: "blocker_id,blocked_id", ignoreDuplicates: true },
		);

	if (error) throw error;
}

export async function unblockUser(
	blockerId: string,
	blockedId: string,
): Promise<void> {
	const { error } = await supabase
		.from("user_blocks")
		.delete()
		.eq("blocker_id", blockerId)
		.eq("blocked_id", blockedId);

	if (error) throw error;
}

export async function fetchFollowers(
	targetUserId: string,
	limit = 50,
	offset = 0,
): Promise<SocialUserSummary[]> {
	const { data, error } = await supabase
		.from("user_follows")
		.select(`follower_id, profiles:follower_id (${PROFILE_SUMMARY_SELECT})`)
		.eq("following_id", targetUserId)
		.order("created_at", { ascending: false })
		.range(offset, offset + limit - 1);

	if (error) {
		if (isMissingSocialTableError(error)) return [];
		throw error;
	}

	return (data ?? [])
		.map((row) => normalizeSocialProfileRow(row.profiles))
		.filter((profile): profile is SocialUserSummary => profile !== null);
}

export async function fetchFollowing(
	targetUserId: string,
	limit = 50,
	offset = 0,
): Promise<SocialUserSummary[]> {
	const { data, error } = await supabase
		.from("user_follows")
		.select(
			`following_id, profiles:following_id (${PROFILE_SUMMARY_SELECT})`,
		)
		.eq("follower_id", targetUserId)
		.order("created_at", { ascending: false })
		.range(offset, offset + limit - 1);

	if (error) {
		if (isMissingSocialTableError(error)) return [];
		throw error;
	}

	return (data ?? [])
		.map((row) => normalizeSocialProfileRow(row.profiles))
		.filter((profile): profile is SocialUserSummary => profile !== null);
}

export async function fetchBlockedUsers(
	blockerId: string,
): Promise<SocialUserSummary[]> {
	const { data, error } = await supabase
		.from("user_blocks")
		.select(`blocked_id, profiles:blocked_id (${PROFILE_SUMMARY_SELECT})`)
		.eq("blocker_id", blockerId)
		.order("created_at", { ascending: false });

	if (error) {
		if (isMissingSocialTableError(error)) return [];
		throw error;
	}

	return (data ?? [])
		.map((row) => normalizeSocialProfileRow(row.profiles))
		.filter((profile): profile is SocialUserSummary => profile !== null);
}
