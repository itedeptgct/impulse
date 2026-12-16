import {
	type InfiniteData,
	useInfiniteQuery,
	useQuery,
} from "@tanstack/react-query";
import { useMemo } from "react";

import { getExcludedUserIds, useSocialStore } from "@/features/social";
import { queryClient } from "@/lib/queryClient";

import { fetchFeedPosts, fetchTrendingTags } from "./api";
import type { FeedGuildFilter, FeedSort, PaginatedPosts, Post } from "./types";
import {
	flattenUniquePosts,
	patchPostInInfinitePages,
	removePostFromInfinitePages,
	replacePostInInfinitePages,
} from "./utils/feed-cache";

export {
	flattenUniquePosts,
	patchPostInInfinitePages,
	removePostFromInfinitePages,
	replacePostInInfinitePages,
};

export const postKeys = {
	all: ["posts"] as const,
	feeds: () => ["posts", "feed"] as const,
	feed: (
		filter: FeedGuildFilter,
		sort: FeedSort,
		userId?: string,
		profileGuild?: string | null,
		isAdmin?: boolean,
		followingKey?: string,
	) =>
		[
			"posts",
			"feed",
			filter,
			sort,
			userId ?? "anon",
			profileGuild ?? "none",
			Boolean(isAdmin),
			followingKey ?? "",
		] as const,
};

export interface UseFeedPostsQueryParams {
	filter: FeedGuildFilter;
	sort: FeedSort;
	userId?: string;
	profileGuild?: string | null;
	isAdmin: boolean;
	pageSize?: number;
	followingIds?: string[];
}

export function useFeedPostsQuery({
	filter,
	sort,
	userId,
	profileGuild,
	isAdmin,
	pageSize = 20,
	followingIds,
}: UseFeedPostsQueryParams) {
	const followingKey =
		filter === "following" ? (followingIds?.join(",") ?? "") : "";
	return useInfiniteQuery<
		PaginatedPosts,
		Error,
		InfiniteData<PaginatedPosts>,
		ReturnType<typeof postKeys.feed>,
		number
	>({
		queryKey: postKeys.feed(
			filter,
			sort,
			userId,
			profileGuild,
			isAdmin,
			followingKey,
		),
		enabled: Boolean(userId),
		initialPageParam: 0,
		queryFn: async ({ pageParam }) => {
			const feedResult = await fetchFeedPosts(
				filter,
				sort,
				userId,
				profileGuild ?? undefined,
				isAdmin,
				pageSize,
				pageParam,
				"post",
				followingIds,
			);
			const nonDispatchItems = feedResult.items.filter(
				(post) => post.post_type !== "dispatch",
			);
			const visibleItems =
				filter === "all"
					? nonDispatchItems.filter(
							(post) =>
								!(
									post.visibility === "house" &&
									post.author_id === userId
								),
						)
					: nonDispatchItems;
			return {
				...feedResult,
				items: visibleItems,
			};
		},
		getNextPageParam: (lastPage) =>
			lastPage.hasMore && lastPage.nextOffset !== null
				? lastPage.nextOffset
				: undefined,
	});
}

export function patchPostInFeedCaches(postId: string, patch: Partial<Post>) {
	queryClient.setQueriesData<InfiniteData<PaginatedPosts>>(
		{ queryKey: postKeys.feeds() },
		(old) => patchPostInInfinitePages(old, postId, patch),
	);
}

export function replacePostInFeedCaches(updated: Post) {
	queryClient.setQueriesData<InfiniteData<PaginatedPosts>>(
		{ queryKey: postKeys.feeds() },
		(old) => replacePostInInfinitePages(old, updated),
	);
}

export function removePostFromFeedCaches(postId: string) {
	queryClient.setQueriesData<InfiniteData<PaginatedPosts>>(
		{ queryKey: postKeys.feeds() },
		(old) => removePostFromInfinitePages(old, postId),
	);
}

export function invalidateFeedCaches() {
	return queryClient.invalidateQueries({ queryKey: postKeys.feeds() });
}

export function useTrendingTagsQuery(limit = 8) {
	const blockedIds = useSocialStore((s) => s.blockedIds);
	const blockedByIds = useSocialStore((s) => s.blockedByIds);
	const excludedUserIds = useMemo(
		() => Array.from(getExcludedUserIds(blockedIds, blockedByIds)).sort(),
		[blockedIds, blockedByIds],
	);
	const excludedKey = excludedUserIds.join(",");

	return useQuery({
		queryKey: ["posts", "trending-tags", limit, excludedKey],
		queryFn: () => fetchTrendingTags(limit, excludedUserIds),
		staleTime: 2 * 60_000,
	});
}
