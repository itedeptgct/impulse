import type { GuildId } from "@/features/guilds/types";
import type { Post } from "@/features/posts/types";

import type { AdminPostSortBy } from "../types";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const STAFF_ROLES = new Set(["admin", "mod", "house_mod"]);

function toTimestamp(iso?: string | null): number {
	if (!iso) return 0;
	const parsed = Date.parse(iso);
	return Number.isNaN(parsed) ? 0 : parsed;
}

export function filterAndSortAdminPosts(
	posts: Post[],
	opts: {
		houseFilter?: GuildId | "all";
		sortBy?: AdminPostSortBy;
		userRole?: string | null;
		userGuild?: GuildId | null;
	} = {},
): Post[] {
	const {
		houseFilter = "all",
		sortBy = "newest",
		userRole = null,
		userGuild = null,
	} = opts;

	let filtered: Post[];

	if (userRole === "house_mod") {
		if (!userGuild) {
			return [];
		}
		filtered = posts.filter((post) => post.guild === userGuild);
	} else if (houseFilter && houseFilter !== "all") {
		filtered = posts.filter((post) => post.guild === houseFilter);
	} else {
		filtered = [...posts];
	}

	return filtered.sort((a, b) => {
		switch (sortBy) {
			case "oldest": {
				const diff =
					toTimestamp(a.created_at) - toTimestamp(b.created_at);
				return diff !== 0 ? diff : a.id.localeCompare(b.id);
			}
			case "most_upvoted": {
				const scoreA =
					(a.upvotes_count ?? 0) - (a.downvotes_count ?? 0);
				const scoreB =
					(b.upvotes_count ?? 0) - (b.downvotes_count ?? 0);
				if (scoreB !== scoreA) return scoreB - scoreA;
				return toTimestamp(b.created_at) - toTimestamp(a.created_at);
			}
			case "most_discussed": {
				const commentsA = a.comments_count ?? 0;
				const commentsB = b.comments_count ?? 0;
				if (commentsB !== commentsA) return commentsB - commentsA;
				return toTimestamp(b.created_at) - toTimestamp(a.created_at);
			}
			default: {
				const diff =
					toTimestamp(b.created_at) - toTimestamp(a.created_at);
				return diff !== 0 ? diff : b.id.localeCompare(a.id);
			}
		}
	});
}

export function isProfileRestricted(
	restrictedUntil?: string | null,
	now: Date = new Date(),
): boolean {
	if (!restrictedUntil) return false;
	const untilMs = Date.parse(restrictedUntil);
	if (Number.isNaN(untilMs)) return false;
	return untilMs > now.getTime();
}

export function formatRestrictionRemaining(
	restrictedUntil?: string | null,
	now: Date = new Date(),
): string {
	if (!isProfileRestricted(restrictedUntil, now)) return "";
	const remainingMs = Date.parse(restrictedUntil as string) - now.getTime();

	if (remainingMs >= DAY_MS) {
		const days = Math.floor(remainingMs / DAY_MS);
		const hours = Math.floor((remainingMs % DAY_MS) / HOUR_MS);
		return hours > 0 ? `${days}d ${hours}h left` : `${days}d left`;
	}

	if (remainingMs >= HOUR_MS) {
		const hours = Math.floor(remainingMs / HOUR_MS);
		const minutes = Math.floor((remainingMs % HOUR_MS) / MINUTE_MS);
		return minutes > 0 ? `${hours}h ${minutes}m left` : `${hours}h left`;
	}

	if (remainingMs >= MINUTE_MS) {
		const minutes = Math.floor(remainingMs / MINUTE_MS);
		return `${minutes}m left`;
	}

	return "<1m left";
}

export const PROTECTED_ADMIN_EMAIL = "support@impulse.rocks";

export function isProtectedHausmaster(target: {
	email?: string | null;
}): boolean {
	return target.email?.trim().toLowerCase() === PROTECTED_ADMIN_EMAIL;
}

export function canRestrictTarget(
	caller: { id: string; role?: string | null; guild?: GuildId | null },
	target: {
		id: string;
		username?: string | null;
		email?: string | null;
		role?: string | null;
		guild?: GuildId | null;
	},
): boolean {
	if (!caller.id || !target.id) return false;
	if (caller.id === target.id) return false;
	if (isProtectedHausmaster(target)) return false;

	if (caller.role === "admin") {
		return true;
	}

	if (caller.role === "mod") {
		return target.role !== "admin" && target.role !== "mod";
	}

	if (caller.role === "house_mod") {
		if (!caller.guild) return false;
		if (target.guild !== caller.guild) return false;
		if (target.role && STAFF_ROLES.has(target.role)) return false;
		return true;
	}

	return false;
}
