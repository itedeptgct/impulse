import { useAuthStore } from "@auth/store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Calendar, Globe, Plus, Radio } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, RefreshControl, Text, View } from "react-native";

import { FeedColumn } from "@/components/layout";
import { MobileTopBar, NetworkErrorCard } from "@/components/ui";
import { canCreateDispatch } from "@/features/auth/permissions";
import { DispatchCard } from "@/features/dispatch/components/DispatchCard";
import { useDispatchComposerStore } from "@/features/dispatch/store";
import {
	type DispatchFilterType,
	filterDispatches,
} from "@/features/dispatch/utils/filter";
import type { GuildId } from "@/features/guilds/types";
import { fetchFeedPosts, votePost } from "@/features/posts/api";
import { FeedSkeleton } from "@/features/posts/components/FeedSkeleton";
import type { Post } from "@/features/posts/types";
import { useResponsiveLayout } from "@/lib/responsive";
import { useTabReselect } from "@/lib/tab-events";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

const STORAGE_POSTS_KEY = "impulse_posts_cache_v2";

const ALL_HOUSES: GuildId[] = ["octagram", "chameleon", "blue_jays"];

const isGuildFilter = (filter: DispatchFilterType): filter is GuildId =>
	filter === "octagram" || filter === "chameleon" || filter === "blue_jays";

const HOUSE_META: Record<GuildId, { label: string; dotClass: string }> = {
	octagram: { label: "OCTAGRAM", dotClass: "bg-primary" },
	chameleon: { label: "CHAMELEON", dotClass: "bg-neo-green" },
	blue_jays: { label: "BLUE JAYS", dotClass: "bg-neo-cyan" },
};

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export default function DispatchScreen() {
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const refreshUserData = useAuthStore((state) => state.refreshUserData);
	const { isWideViewport, showDesktopNav } = useResponsiveLayout();
	const listRef = useRef<FlashListRef<Post>>(null);

	const [posts, setPosts] = useState<Post[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [selectedFilter, setSelectedFilter] =
		useState<DispatchFilterType>("all");
	const [eventsOnly, setEventsOnly] = useState(false);
	const openComposer = useDispatchComposerStore(
		(state) => state.openComposer,
	);
	const lastCreatedDispatch = useDispatchComposerStore(
		(state) => state.lastCreated,
	);
	const setLastCreatedDispatch = useDispatchComposerStore(
		(state) => state.setLastCreated,
	);
	const [error, setError] = useState<string | null>(null);
	const [isRetrying, setIsRetrying] = useState(false);

	const userId = user?.id;
	const userRole = profile?.role;
	const isAdmin = userRole === "admin";
	const themeColors = useThemeColors();
	const userGuild = profile?.guild ?? null;
	const canAuthor =
		canCreateDispatch(userRole, userGuild, null) ||
		(userGuild ? canCreateDispatch(userRole, userGuild, userGuild) : false);

	const loadData = useCallback(async () => {
		if (!userId) return;
		try {
			const feedResult = await fetchFeedPosts(
				"all",
				"new",
				userId,
				userGuild,
				isAdmin,
				50,
				0,
			);

			let cachedPosts: Post[] = [];
			try {
				const raw = await AsyncStorage.getItem(STORAGE_POSTS_KEY);
				if (raw) {
					cachedPosts = JSON.parse(raw);
				}
			} catch {}

			const cachedMap = new Map<string, Post>();
			for (const cp of cachedPosts) {
				cachedMap.set(cp.id, cp);
			}

			const merged = [
				...cachedPosts,
				...feedResult.items.map((remote) => {
					const local = cachedMap.get(remote.id);
					return {
						...remote,
						post_type: remote.post_type || local?.post_type,
						event_date: remote.event_date || local?.event_date,
						event_location:
							remote.event_location || local?.event_location,
						image_url: remote.image_url || local?.image_url,
						image_urls: remote.image_urls || local?.image_urls,
					};
				}),
			];
			const seenIds = new Set<string>();
			const dispatches: Post[] = [];

			for (const p of merged) {
				if (p.post_type === "dispatch" && !seenIds.has(p.id)) {
					seenIds.add(p.id);
					dispatches.push(p);
				}
			}

			// Sort dispatches by created_at descending
			dispatches.sort(
				(a, b) =>
					new Date(b.created_at).getTime() -
					new Date(a.created_at).getTime(),
			);

			setPosts(dispatches);
			setError(null);
		} catch (err: unknown) {
			const e = err as Error;
			setError(
				e?.message ||
					"Unable to reach the server. Check your connection and try again.",
			);
		} finally {
			setIsLoading(false);
			setIsRefreshing(false);
		}
	}, [userId, userGuild, isAdmin]);

	const handleRefresh = useCallback(async () => {
		if (isRefreshing || isLoading) return;
		setIsRefreshing(true);
		try {
			await Promise.all([refreshUserData(), loadData()]);
		} finally {
			setIsRefreshing(false);
		}
	}, [isRefreshing, isLoading, refreshUserData, loadData]);

	useTabReselect("dispatch", () => {
		listRef.current?.scrollToOffset({ offset: 0, animated: true });
		void handleRefresh();
	});

	const handleRetry = useCallback(async () => {
		triggerHaptic();
		setIsRetrying(true);
		try {
			await loadData();
		} finally {
			setIsRetrying(false);
		}
	}, [loadData]);

	useEffect(() => {
		let cancelled = false;
		queueMicrotask(() => {
			if (!cancelled) void loadData();
		});
		return () => {
			cancelled = true;
		};
	}, [loadData]);

	const handleVote = useCallback(
		async (post: Post, vote: 1 | -1) => {
			if (!user?.id) return;
			triggerHaptic();

			const currentVote = post.user_vote ?? 0;
			const nextVote = currentVote === vote ? 0 : vote;

			let upDiff = 0;
			let downDiff = 0;

			if (currentVote === 1) upDiff -= 1;
			if (currentVote === -1) downDiff -= 1;

			if (nextVote === 1) upDiff += 1;
			if (nextVote === -1) downDiff += 1;

			setPosts((prev) =>
				prev.map((p) => {
					if (p.id !== post.id) return p;
					return {
						...p,
						user_vote: nextVote,
						upvotes_count: Math.max(0, p.upvotes_count + upDiff),
						downvotes_count: Math.max(
							0,
							p.downvotes_count + downDiff,
						),
					};
				}),
			);

			try {
				await votePost(post.id, user.id, vote);
			} catch {
				// Revert on error
				setPosts((prev) =>
					prev.map((p) => (p.id === post.id ? post : p)),
				);
				toast.error("Failed to update vote. Please try again.");
			}
		},
		[user],
	);

	const handleOpenComments = useCallback((post: Post) => {
		router.push(`/post/${post.id}` as any);
	}, []);

	const handlePostUpdated = useCallback((updated: Post) => {
		setPosts((prev) =>
			prev.map((p) => (p.id === updated.id ? updated : p)),
		);
	}, []);

	const handlePostDeleted = useCallback((deletedId: string) => {
		setPosts((prev) => prev.filter((p) => p.id !== deletedId));
	}, []);

	useEffect(() => {
		if (!lastCreatedDispatch) return;
		queueMicrotask(() => {
			setPosts((prev) =>
				prev.some((p) => p.id === lastCreatedDispatch.id)
					? prev
					: [lastCreatedDispatch, ...prev],
			);
			setLastCreatedDispatch(null);
		});
	}, [lastCreatedDispatch, setLastCreatedDispatch]);

	const houseMeta = userGuild ? HOUSE_META[userGuild] : null;
	const effectiveFilter: DispatchFilterType =
		!isAdmin && isGuildFilter(selectedFilter)
			? "all"
			: selectedFilter === "my_house" && !userGuild
				? "all"
				: selectedFilter;

	const filteredPosts = filterDispatches(
		posts,
		effectiveFilter,
		eventsOnly,
		userGuild,
	);

	// Get empty state title and subtitle
	const getEmptyState = () => {
		if (eventsOnly) {
			return {
				title: "NO UPCOMING CAMPUS EVENTS SCHEDULED",
				subtitle:
					"Upcoming scheduled assemblies, hackathons, and campus wires will appear here.",
			};
		}

		const targetHouse: GuildId | null =
			effectiveFilter === "my_house"
				? userGuild
				: isGuildFilter(effectiveFilter)
					? effectiveFilter
					: null;

		if (targetHouse) {
			return {
				title: `NO ACTIVE DISPATCHES FOR ${HOUSE_META[targetHouse].label}`,
				subtitle: isAdmin
					? "Official broadcasts issued for this house will appear here."
					: "Official broadcasts for your house will appear here.",
			};
		}

		switch (effectiveFilter) {
			case "global":
				return {
					title: "NO CAMPUS-WIDE ANNOUNCEMENTS ACTIVE",
					subtitle:
						"Official broadcasts issued across all campus houses will be transmitted here.",
				};
			case "my_house":
				return {
					title: "NO ACTIVE DISPATCHES POSTED YET",
					subtitle:
						"Official broadcasts for your house will appear here.",
				};
			case "all":
			default:
				return {
					title: "NO ACTIVE DISPATCHES POSTED YET",
					subtitle:
						"Official campus dispatches, announcements, and house wires will appear on this channel.",
				};
		}
	};

	const renderEmpty = () => {
		if (isLoading) {
			return (
				<FeedColumn>
					<FeedSkeleton count={3} />
				</FeedColumn>
			);
		}

		if (error) {
			return (
				<FeedColumn>
					<View className="py-4">
						<NetworkErrorCard
							message={error}
							onRetry={handleRetry}
							isRetrying={isRetrying}
						/>
					</View>
				</FeedColumn>
			);
		}

		const emptyState = getEmptyState();

		return (
			<FeedColumn>
				<View className="my-8 items-center border-2 border-border bg-surface p-6 text-center shadow-neo">
					<View className="mb-3.5 size-12 items-center justify-center border-2 border-border bg-neo-yellow shadow-neo-xs">
						{eventsOnly ? (
							<Calendar
								size={22}
								color={themeColors.inkOnAccent}
								strokeWidth={2.4}
							/>
						) : (
							<Radio
								size={22}
								color={themeColors.inkOnAccent}
								strokeWidth={2.4}
							/>
						)}
					</View>
					<Text className="mb-2 text-center font-display text-base tracking-tight text-foreground uppercase">
						{emptyState.title}
					</Text>
					<Text className="mb-4 text-center font-mono text-xs leading-relaxed text-foreground/70">
						{emptyState.subtitle}
					</Text>

					{canAuthor && (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Issue official dispatch"
							onPress={() => {
								triggerHaptic();
								openComposer();
							}}
							className="cursor-pointer flex-row items-center gap-1.5 border-2 border-border bg-neo-yellow px-4 py-2.5 shadow-neo-xs hover:opacity-95 active:translate-x-px active:translate-y-px">
							<Plus
								size={14}
								color={themeColors.inkOnAccent}
								strokeWidth={2.8}
							/>
							<Text className="font-bold text-xs tracking-wider text-neo-ink uppercase">
								ISSUE FIRST DISPATCH
							</Text>
						</Pressable>
					)}
				</View>
			</FeedColumn>
		);
	};

	const renderHeader = () => {
		const isAllSelected = effectiveFilter === "all";
		const isGlobalSelected = effectiveFilter === "global";
		const isHouseSelected = Boolean(
			userGuild && houseMeta && effectiveFilter === "my_house",
		);

		const allTab = (
			<Pressable
				accessibilityRole="tab"
				accessibilityState={{ selected: isAllSelected }}
				accessibilityLabel="Filter all dispatches"
				onPress={() => {
					triggerHaptic();
					setSelectedFilter("all");
				}}
				className={`min-h-10 cursor-pointer flex-row items-center justify-center gap-1.5 py-2 active:opacity-85 ${
					isWideViewport ? "px-3.5" : "flex-1 px-2.5"
				} ${
					isAllSelected
						? "bg-primary"
						: "bg-transparent hover:bg-secondary"
				}`}>
				<Text
					numberOfLines={1}
					className={`font-bold text-xs tracking-wider uppercase ${
						isAllSelected
							? "text-primary-foreground"
							: "text-foreground"
					}`}>
					ALL
				</Text>
			</Pressable>
		);

		const globalTab = (
			<Pressable
				accessibilityRole="tab"
				accessibilityState={{ selected: isGlobalSelected }}
				accessibilityLabel="Filter global dispatches"
				onPress={() => {
					triggerHaptic();
					setSelectedFilter("global");
				}}
				className={`min-h-10 cursor-pointer flex-row items-center justify-center gap-1.5 py-2 active:opacity-85 ${
					isWideViewport ? "px-3.5" : "flex-1 px-2.5"
				} ${
					isGlobalSelected
						? "bg-primary"
						: "bg-transparent hover:bg-secondary"
				}`}>
				<Globe
					size={12}
					color={
						isGlobalSelected
							? themeColors.primaryForeground
							: themeColors.foreground
					}
					strokeWidth={2.5}
				/>
				<Text
					numberOfLines={1}
					className={`font-bold text-xs tracking-wider uppercase ${
						isGlobalSelected
							? "text-primary-foreground"
							: "text-foreground"
					}`}>
					GLOBAL
				</Text>
			</Pressable>
		);

		const renderHouseTab = (houseId: GuildId, compactMobile = false) => {
			const meta = HOUSE_META[houseId];
			const isSelected = effectiveFilter === houseId;
			return (
				<Pressable
					key={houseId}
					accessibilityRole="tab"
					accessibilityState={{ selected: isSelected }}
					accessibilityLabel={`Filter ${meta.label} dispatches`}
					onPress={() => {
						triggerHaptic();
						setSelectedFilter(houseId);
					}}
					className={`min-h-10 cursor-pointer flex-row items-center justify-center gap-1.5 py-2 active:opacity-85 ${
						isWideViewport ? "px-3.5" : "flex-1 px-2"
					} ${
						isSelected
							? "bg-primary"
							: "bg-transparent hover:bg-secondary"
					}`}>
					<View
						className={`size-2 shrink-0 border ${
							isSelected
								? "border-primary-foreground/60"
								: "border-border"
						} ${meta.dotClass}`}
					/>
					<Text
						numberOfLines={1}
						className={`font-bold tracking-wider uppercase ${
							compactMobile ? "text-2xs" : "text-xs"
						} ${
							isSelected
								? "text-primary-foreground"
								: "text-foreground"
						}`}>
						{meta.label}
					</Text>
				</Pressable>
			);
		};

		const scopeSwitcher = isAdmin ? (
			isWideViewport ? (
				<View className="shrink-0 flex-row items-stretch border-2 border-border bg-surface p-0.5 shadow-neo-xs">
					{allTab}
					{globalTab}
					{ALL_HOUSES.map((houseId) => renderHouseTab(houseId))}
				</View>
			) : (
				<View className="flex-1 flex-row items-stretch border-2 border-border bg-surface p-0.5 shadow-neo-xs">
					{allTab}
					{globalTab}
				</View>
			)
		) : (
			<View
				className={`flex-row items-stretch border-2 border-border bg-surface p-0.5 shadow-neo-xs ${
					isWideViewport ? "shrink-0" : "w-full"
				}`}>
				{allTab}
				{globalTab}
				{userGuild && houseMeta && (
					<Pressable
						accessibilityRole="tab"
						accessibilityState={{ selected: isHouseSelected }}
						accessibilityLabel={`Filter ${houseMeta.label} dispatches`}
						onPress={() => {
							triggerHaptic();
							setSelectedFilter("my_house");
						}}
						className={`min-h-10 cursor-pointer flex-row items-center justify-center gap-1.5 py-2 active:opacity-85 ${
							isWideViewport ? "px-3.5" : "flex-1 px-2.5"
						} ${
							isHouseSelected
								? "bg-primary"
								: "bg-transparent hover:bg-secondary"
						}`}>
						<View
							className={`size-2 border ${
								isHouseSelected
									? "border-primary-foreground/60"
									: "border-border"
							} ${houseMeta.dotClass}`}
						/>
						<Text
							numberOfLines={1}
							className={`font-bold text-xs tracking-wider uppercase ${
								isHouseSelected
									? "text-primary-foreground"
									: "text-foreground"
							}`}>
							{houseMeta.label}
						</Text>
					</Pressable>
				)}
			</View>
		);

		const eventsChip = (
			<Pressable
				accessibilityRole="button"
				accessibilityState={{ selected: eventsOnly }}
				accessibilityLabel="Toggle events only filter"
				onPress={() => {
					triggerHaptic();
					setEventsOnly((prev) => !prev);
				}}
				className={`min-h-10 shrink-0 cursor-pointer flex-row items-center justify-center gap-1.5 border-2 border-border px-3 py-2 shadow-neo-xs active:translate-x-px active:translate-y-px ${
					eventsOnly
						? "bg-neo-yellow hover:opacity-90"
						: "bg-surface hover:bg-secondary"
				}`}>
				<Calendar
					size={13}
					color={
						eventsOnly
							? themeColors.inkOnAccent
							: themeColors.foreground
					}
					strokeWidth={2.5}
				/>
				<Text
					className={`font-bold text-xs tracking-wider uppercase ${
						eventsOnly ? "text-neo-ink" : "text-foreground"
					}`}>
					EVENTS ONLY
				</Text>
			</Pressable>
		);

		return (
			<FeedColumn>
				<View
					className={`border-b border-border/25 ${
						isWideViewport ? "mb-5 pb-3.5" : "mb-3 pb-2.5"
					}`}>
					{isWideViewport ? (
						<View className="flex-row flex-wrap items-center justify-between gap-3">
							{scopeSwitcher}
							{eventsChip}
						</View>
					) : isAdmin ? (
						<>
							<View className="flex-row items-stretch gap-2">
								{scopeSwitcher}
								{eventsChip}
							</View>
							<View className="mt-2 flex-row items-stretch border-2 border-border bg-surface p-0.5 shadow-neo-xs">
								{ALL_HOUSES.map((houseId) =>
									renderHouseTab(houseId, true),
								)}
							</View>
						</>
					) : (
						<>
							{scopeSwitcher}
							<View className="mt-2 self-start">
								{eventsChip}
							</View>
						</>
					)}

					{error && posts.length > 0 && (
						<View className="mt-3">
							<NetworkErrorCard
								compact
								message={error}
								onRetry={handleRetry}
								isRetrying={isRetrying}
							/>
						</View>
					)}
				</View>
			</FeedColumn>
		);
	};

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<MobileTopBar sector="DISPATCH" dotColor="#FFE600" />

			<FlashList
				ref={listRef}
				data={isLoading ? [] : filteredPosts}
				keyExtractor={(item) => item.id}
				renderItem={({ item }) => (
					<FeedColumn>
						<DispatchCard
							post={item}
							onVote={handleVote}
							onOpenComments={handleOpenComments}
							onPostUpdated={handlePostUpdated}
							onPostDeleted={handlePostDeleted}
						/>
					</FeedColumn>
				)}
				ListHeaderComponent={renderHeader}
				ListEmptyComponent={renderEmpty}
				contentContainerStyle={{
					paddingTop: isWideViewport ? 16 : 8,
					paddingBottom: showDesktopNav ? 40 : 92,
					paddingHorizontal: isWideViewport ? 24 : 16,
				}}
				refreshControl={
					<RefreshControl
						refreshing={isRefreshing}
						onRefresh={handleRefresh}
						tintColor={themeColors.foreground}
					/>
				}
				showsVerticalScrollIndicator={false}
			/>

			{canAuthor && !showDesktopNav && (
				<View className="absolute right-4 bottom-4 z-20">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Create official dispatch"
						onPress={() => {
							triggerHaptic();
							openComposer();
						}}
						className="cursor-pointer flex-row items-center gap-1.5 border-2 border-border bg-neo-yellow px-4 py-3 shadow-neo active:translate-x-0.5 active:translate-y-0.5 active:shadow-neo-xs">
						<Plus
							size={16}
							color={themeColors.inkOnAccent}
							strokeWidth={3}
						/>
						<Text className="font-bold text-xs tracking-wider text-neo-ink uppercase">
							[NEW DISPATCH]
						</Text>
					</Pressable>
				</View>
			)}
		</View>
	);
}
