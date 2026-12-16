import { useAuthStore } from "@auth/store";
import { useQuery } from "@tanstack/react-query";
import { Image as ExpoImage } from "expo-image";
import { router, usePathname } from "expo-router";
import { ArrowUpRight, Hash, Radio, Search, X } from "lucide-react-native";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { getGuildInfo } from "@/features/guilds/constants";
import { fetchFeedPosts } from "@/features/posts/api";
import { useTrendingTagsQuery } from "@/features/posts/queries";
import { ActiveDot, isUserOnline, usePresenceStore } from "@/features/presence";
import {
	fetchFollowing,
	getExcludedUserIds,
	useSocialStore,
} from "@/features/social";
import { formatRelativeTime } from "@/lib/date";
import { LAYOUT_WIDTHS } from "@/lib/responsive";
import { useThemeColors } from "@/theme";

/**
 * Right context rail rendered on desktop web (>= 1280px) outside full-width workspaces.
 * Surfaces Quick Search, live online followed peers, latest Official Dispatches,
 * and shared Trending #tags.
 */
export function DesktopRightRail() {
	const pathname = usePathname();
	const colors = useThemeColors();
	const user = useAuthStore((s) => s.user);
	const profile = useAuthStore((s) => s.profile);
	const userId = user?.id;
	const isAdmin = profile?.role === "admin";

	const [searchText, setSearchText] = useState("");

	const onlineUserIds = usePresenceStore((s) => s.onlineUserIds);
	const viewerShowActiveStatus = usePresenceStore(
		(s) => s.viewerShowActiveStatus,
	);

	const blockedIds = useSocialStore((s) => s.blockedIds);
	const blockedByIds = useSocialStore((s) => s.blockedByIds);
	const excludedSet = useMemo(
		() => getExcludedUserIds(blockedIds, blockedByIds),
		[blockedIds, blockedByIds],
	);

	const isSearchRoute = pathname.startsWith("/search");
	const isDispatchRoute = pathname.startsWith("/dispatch");

	const { data: followingList = [], isPending: isLoadingFollowing } =
		useQuery({
			queryKey: ["social", "following", userId],
			queryFn: () => fetchFollowing(userId!, 50, 0),
			enabled: Boolean(userId),
			staleTime: 60_000,
		});

	const onlinePeers = useMemo(
		() =>
			followingList.filter(
				(peer) =>
					!excludedSet.has(peer.id) &&
					isUserOnline(
						peer.id,
						onlineUserIds,
						viewerShowActiveStatus,
						peer.show_active_status !== false,
					),
			),
		[followingList, excludedSet, onlineUserIds, viewerShowActiveStatus],
	);

	const { data: dispatchResult, isPending: isLoadingDispatches } = useQuery({
		queryKey: [
			"posts",
			"right-rail-dispatch",
			userId ?? "anon",
			profile?.guild ?? "none",
			isAdmin,
		],
		queryFn: () =>
			fetchFeedPosts(
				"all",
				"new",
				userId,
				profile?.guild,
				isAdmin,
				3,
				0,
				"dispatch",
			),
		enabled: Boolean(userId) && !isDispatchRoute,
		staleTime: 60_000,
	});

	const recentDispatches = useMemo(
		() =>
			(dispatchResult?.items ?? [])
				.filter((post) => !excludedSet.has(post.author_id))
				.slice(0, 3),
		[dispatchResult?.items, excludedSet],
	);

	const { data: trendingTags = [], isPending: isLoadingTrending } =
		useTrendingTagsQuery(8);

	const handleSubmitSearch = () => {
		const trimmed = searchText.trim();
		if (!trimmed) {
			router.navigate("/(tabs)/search");
			return;
		}
		router.push(`/(tabs)/search?q=${encodeURIComponent(trimmed)}` as never);
	};

	return (
		<View
			accessibilityLabel="Network context"
			style={{ width: LAYOUT_WIDTHS.rightRail }}
			className="h-full shrink-0 border-l-2 border-border bg-card">
			<ScrollView
				className="flex-1"
				contentContainerStyle={{ padding: 14, gap: 14 }}
				showsVerticalScrollIndicator={false}
				keyboardShouldPersistTaps="handled">
				{/* 1. Quick Search */}
				{!isSearchRoute ? (
					<View className="flex-row items-center border-2 border-border bg-background px-3 shadow-neo-xs">
						<Search
							size={15}
							color={colors.mutedForeground}
							strokeWidth={2.4}
						/>
						<TextInput
							value={searchText}
							onChangeText={setSearchText}
							onSubmitEditing={handleSubmitSearch}
							placeholder="Search posts, #tags, @users..."
							placeholderTextColor={colors.placeholder}
							returnKeyType="search"
							accessibilityLabel="Quick search"
							className="h-10 min-w-0 flex-1 px-2.5 font-mono text-xs text-foreground outline-none"
						/>
						{searchText.length > 0 ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Clear search query"
								onPress={() => setSearchText("")}
								hitSlop={6}
								className="cursor-pointer p-1 hover:bg-surface">
								<X
									size={14}
									color={colors.mutedForeground}
									strokeWidth={2.5}
								/>
							</Pressable>
						) : null}
					</View>
				) : null}

				{/* 2. Online Peers (Following) */}
				<View className="border-2 border-border bg-background shadow-neo-xs">
					<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-3 py-2.5">
						<View className="flex-row items-center gap-2">
							<View className="size-2.5 border border-border bg-neo-green" />
							<Text className="font-ndot text-xs tracking-wider text-foreground uppercase">
								ONLINE PEERS
							</Text>
						</View>
						<View className="border border-border bg-card px-1.5 py-0.5">
							<Text className="font-bold text-3xs leading-none text-foreground tabular-nums">
								{onlinePeers.length}
							</Text>
						</View>
					</View>

					{!viewerShowActiveStatus ? (
						<View className="px-3 py-3">
							<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
								ACTIVE STATUS OFF
							</Text>
							<Text className="mt-1 font-mono text-2xs leading-relaxed text-muted-foreground">
								Enable Active Status in Settings to view peers
								currently online.
							</Text>
						</View>
					) : isLoadingFollowing ? (
						<View className="gap-2 p-3">
							<View className="h-7 border border-border/20 bg-surface" />
							<View className="h-7 border border-border/20 bg-surface" />
						</View>
					) : followingList.length === 0 ? (
						<View className="px-3 py-3">
							<Text className="font-mono text-2xs leading-relaxed text-muted-foreground">
								Follow classmates to see when they are online.
							</Text>
							<Pressable
								accessibilityRole="link"
								onPress={() =>
									router.navigate("/(tabs)/search")
								}
								className="mt-2 self-start border border-border bg-surface px-2.5 py-1 hover:bg-neo-green">
								<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
									FIND PEERS
								</Text>
							</Pressable>
						</View>
					) : onlinePeers.length === 0 ? (
						<View className="px-3 py-3">
							<Text className="font-mono text-2xs text-muted-foreground uppercase">
								NO FOLLOWED PEERS ONLINE
							</Text>
						</View>
					) : (
						<View>
							{onlinePeers.slice(0, 6).map((peer, idx) => {
								const label =
									peer.display_name ||
									peer.username ||
									"User";
								const initials = label
									.slice(0, 2)
									.toUpperCase();
								const isLast =
									idx === Math.min(onlinePeers.length, 6) - 1;
								return (
									<Pressable
										key={peer.id}
										accessibilityRole="link"
										accessibilityLabel={`Open ${label}'s profile`}
										onPress={() =>
											router.push(
												`/u/${peer.username}` as never,
											)
										}
										className={`cursor-pointer flex-row items-center gap-2.5 px-3 py-2 hover:bg-surface active:bg-secondary ${
											!isLast
												? "border-b border-border/20"
												: ""
										}`}>
										<View className="relative">
											<View className="size-7 items-center justify-center overflow-hidden border border-border bg-surface">
												{peer.avatar_url ? (
													<ExpoImage
														source={{
															uri: peer.avatar_url,
														}}
														style={{
															width: "100%",
															height: "100%",
														}}
														contentFit="cover"
													/>
												) : (
													<Text className="font-bold text-3xs text-foreground">
														{initials}
													</Text>
												)}
											</View>
											<ActiveDot
												userId={peer.id}
												targetShowActiveStatus={
													peer.show_active_status !==
													false
												}
												size="sm"
												className="absolute -right-1 -bottom-1"
											/>
										</View>
										<View className="min-w-0 flex-1">
											<Text
												numberOfLines={1}
												className="font-bold text-xs text-foreground">
												{label}
											</Text>
											<Text
												numberOfLines={1}
												className="font-mono text-3xs text-muted-foreground">
												@{peer.username}
											</Text>
										</View>
									</Pressable>
								);
							})}
						</View>
					)}
				</View>

				{/* 3. Latest Official Dispatches */}
				{!isDispatchRoute ? (
					<View className="border-2 border-border bg-background shadow-neo-xs">
						<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-3 py-2.5">
							<View className="flex-row items-center gap-2">
								<Radio
									size={14}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
								<Text className="font-ndot text-xs tracking-wider text-foreground uppercase">
									DISPATCH
								</Text>
							</View>
							<Pressable
								accessibilityRole="link"
								accessibilityLabel="View all dispatches"
								onPress={() =>
									router.navigate("/(tabs)/dispatch")
								}
								className="cursor-pointer flex-row items-center gap-0.5 border border-border bg-card px-1.5 py-0.5 hover:bg-neo-yellow">
								<Text className="font-bold text-3xs leading-none text-foreground uppercase">
									ALL
								</Text>
								<ArrowUpRight
									size={10}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
							</Pressable>
						</View>

						{isLoadingDispatches ? (
							<View className="gap-2 p-3">
								<View className="h-10 border border-border/20 bg-surface" />
								<View className="h-10 border border-border/20 bg-surface" />
							</View>
						) : recentDispatches.length === 0 ? (
							<View className="px-3 py-3">
								<Text className="font-mono text-2xs text-muted-foreground uppercase">
									NO RECENT DISPATCHES
								</Text>
							</View>
						) : (
							<View>
								{recentDispatches.map((post, idx) => {
									const guildInfo = getGuildInfo(post.guild);
									const badgeLabel =
										guildInfo?.name ?? "OFFICIAL";
									const isLast =
										idx === recentDispatches.length - 1;
									return (
										<Pressable
											key={post.id}
											accessibilityRole="link"
											accessibilityLabel={`Read dispatch: ${post.title}`}
											onPress={() =>
												router.push(
													`/post/${post.id}` as never,
												)
											}
											className={`cursor-pointer px-3 py-2.5 hover:bg-surface active:bg-secondary ${
												!isLast
													? "border-b border-border/20"
													: ""
											}`}>
											<View className="mb-1 flex-row items-center justify-between gap-2">
												<View className="border border-border bg-neo-yellow px-1.5 py-0.5">
													<Text className="font-bold text-3xs leading-none tracking-wider text-neo-ink uppercase">
														{badgeLabel}
													</Text>
												</View>
												<Text className="font-mono text-3xs text-muted-foreground uppercase tabular-nums">
													{formatRelativeTime(
														post.created_at,
													)}
												</Text>
											</View>
											<Text
												numberOfLines={2}
												className="font-bold text-xs leading-snug text-foreground">
												{post.title}
											</Text>
										</Pressable>
									);
								})}
							</View>
						)}
					</View>
				) : null}

				{/* 4. Trending #tags */}
				<View className="border-2 border-border bg-background shadow-neo-xs">
					<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-3 py-2.5">
						<View className="flex-row items-center gap-2">
							<Hash
								size={14}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
							<Text className="font-ndot text-xs tracking-wider text-foreground uppercase">
								TRENDING TAGS
							</Text>
						</View>
					</View>

					{isLoadingTrending ? (
						<View className="flex-row flex-wrap gap-1.5 p-3">
							<View className="h-7 w-20 border border-border/20 bg-surface" />
							<View className="h-7 w-24 border border-border/20 bg-surface" />
							<View className="h-7 w-16 border border-border/20 bg-surface" />
						</View>
					) : trendingTags.length === 0 ? (
						<View className="px-3 py-3">
							<Text className="font-mono text-2xs text-muted-foreground uppercase">
								NO TRENDING TAGS YET
							</Text>
						</View>
					) : (
						<View className="flex-row flex-wrap gap-1.5 p-3">
							{trendingTags.map((item) => (
								<Pressable
									key={item.tag}
									accessibilityRole="button"
									accessibilityLabel={`Search posts tagged ${item.tag}`}
									onPress={() =>
										router.push(
											`/(tabs)/search?q=${encodeURIComponent(item.tag)}` as never,
										)
									}
									className="cursor-pointer flex-row items-center gap-1.5 border border-border bg-surface px-2 py-1 hover:bg-neo-green active:translate-x-px active:translate-y-px">
									<Text className="font-bold text-2xs text-foreground uppercase">
										{item.tag}
									</Text>
									<Text className="font-mono text-3xs text-muted-foreground tabular-nums">
										{item.count}
									</Text>
								</Pressable>
							))}
						</View>
					)}
				</View>
			</ScrollView>
		</View>
	);
}
