import { create } from "zustand";

import { invalidateFeedCaches } from "@/features/posts/queries";

import {
	blockUser,
	fetchMySocialState,
	followUser,
	unblockUser,
	unfollowUser,
} from "./api";

interface SocialState {
	loadedUserId: string | null;
	isLoading: boolean;
	followingIds: string[];
	blockedIds: string[];
	blockedByIds: string[];
	loadSocialState: (userId: string) => Promise<void>;
	follow: (userId: string, targetUserId: string) => Promise<void>;
	unfollow: (userId: string, targetUserId: string) => Promise<void>;
	block: (userId: string, targetUserId: string) => Promise<void>;
	unblock: (userId: string, targetUserId: string) => Promise<void>;
	reset: () => void;
}

export const useSocialStore = create<SocialState>((set, get) => ({
	loadedUserId: null,
	isLoading: false,
	followingIds: [],
	blockedIds: [],
	blockedByIds: [],

	loadSocialState: async (userId: string) => {
		if (!userId) return;
		set({ isLoading: true });
		try {
			const next = await fetchMySocialState(userId);
			set({
				loadedUserId: userId,
				followingIds: next.followingIds,
				blockedIds: next.blockedIds,
				blockedByIds: next.blockedByIds,
			});
		} catch {
			// Keep existing state if fetch fails temporarily
		} finally {
			set({ isLoading: false });
		}
	},

	follow: async (userId: string, targetUserId: string) => {
		if (!userId || !targetUserId || userId === targetUserId) return;
		const previous = get().followingIds;
		if (!previous.includes(targetUserId)) {
			set({ followingIds: [...previous, targetUserId] });
		}
		try {
			await followUser(userId, targetUserId);
		} catch (error) {
			set({ followingIds: previous });
			throw error;
		}
	},

	unfollow: async (userId: string, targetUserId: string) => {
		if (!userId || !targetUserId || userId === targetUserId) return;
		const previous = get().followingIds;
		set({
			followingIds: previous.filter((id) => id !== targetUserId),
		});
		try {
			await unfollowUser(userId, targetUserId);
		} catch (error) {
			set({ followingIds: previous });
			throw error;
		}
	},

	block: async (userId: string, targetUserId: string) => {
		if (!userId || !targetUserId || userId === targetUserId) return;
		const previousBlocked = get().blockedIds;
		const previousFollowing = get().followingIds;
		if (!previousBlocked.includes(targetUserId)) {
			set({
				blockedIds: [...previousBlocked, targetUserId],
				followingIds: previousFollowing.filter(
					(id) => id !== targetUserId,
				),
			});
		}
		try {
			await blockUser(userId, targetUserId);
			void invalidateFeedCaches();
		} catch (error) {
			set({
				blockedIds: previousBlocked,
				followingIds: previousFollowing,
			});
			throw error;
		}
	},

	unblock: async (userId: string, targetUserId: string) => {
		if (!userId || !targetUserId || userId === targetUserId) return;
		const previousBlocked = get().blockedIds;
		set({
			blockedIds: previousBlocked.filter((id) => id !== targetUserId),
		});
		try {
			await unblockUser(userId, targetUserId);
			void invalidateFeedCaches();
		} catch (error) {
			set({ blockedIds: previousBlocked });
			throw error;
		}
	},

	reset: () => {
		set({
			loadedUserId: null,
			isLoading: false,
			followingIds: [],
			blockedIds: [],
			blockedByIds: [],
		});
	},
}));
