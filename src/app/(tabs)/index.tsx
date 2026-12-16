import { useAuthStore } from "@auth/store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import {
	AlertCircle,
	Check,
	Clock,
	Flame,
	Globe,
	Plus,
	Search,
	SlidersHorizontal,
	Star,
	Users,
	X,
	Zap,
} from "lucide-react-native";
import { Drawer, Tour } from "panelui-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	RefreshControl,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FeedColumn, useFloatingTabBarHeight } from "@/components/layout";
import { MobileTopBar, NetworkErrorCard } from "@/components/ui";
import type { GuildId } from "@/features/guilds/types";
import { useOnboardingStore } from "@/features/onboarding/store";
import { votePost } from "@/features/posts/api";
import { FeedSkeleton } from "@/features/posts/components/FeedSkeleton";
import { PostCard } from "@/features/posts/components/PostCard";
import {
	flattenUniquePosts,
	patchPostInFeedCaches,
	removePostFromFeedCaches,
	replacePostInFeedCaches,
	useFeedPostsQuery,
} from "@/features/posts/queries";
import { useComposerStore } from "@/features/posts/store";
import type { FeedGuildFilter, FeedSort, Post } from "@/features/posts/types";
import { getExcludedUserIds, useSocialStore } from "@/features/social";
import { useResponsiveLayout } from "@/lib/responsive";
import { useTabReselect } from "@/lib/tab-events";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

const SORT_TABS: { key: FeedSort; label: string; icon: typeof Flame }[] = [
	{ key: "hot", label: "HOT", icon: Flame },
	{ key: "new", label: "NEW ", icon: Zap }, // for some reason, the W is not showing, hence the space
	{ key: "top", label: "TOP", icon: Star },
];

const ALL_HOUSES: GuildId[] = ["octagram", "chameleon", "blue_jays"];

const FEED_CONTROLS_STORAGE_KEY = "impulse_feed_controls_v1";

function isGuildId(value: string | undefined): value is GuildId {
	return (
		value === "octagram" || value === "chameleon" || value === "blue_jays"
	);
}

function isFeedGuildFilter(value: unknown): value is FeedGuildFilter {
	return (
		value === "all" ||
		value === "following" ||
		(typeof value === "string" && isGuildId(value))
	);
}

function isFeedSort(value: unknown): value is FeedSort {
	return value === "hot" || value === "new" || value === "top";
}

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

export default function FeedScreen() {
	const params = useLocalSearchParams<{ guild?: string }>();
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);
	const loadedUserId = useAuthStore((state) => state.loadedUserId);
	const refreshUserData = useAuthStore((state) => state.refreshUserData);
	const openComposer = useComposerStore((state) => state.openComposer);
	const pendingAutoStartTour = useOnboardingStore(
		(state) => state.pendingAutoStartTour,
	);
	const { isWideViewport, showDesktopNav } = useResponsiveLayout();
	const insets = useSafeAreaInsets();
	const floatingDockHeight = useFloatingTabBarHeight();
	const fabBottom =
		floatingDockHeight > 0
			? floatingDockHeight + 10
			: Math.max(insets.bottom, 10) + 68;
	const themeColors = useThemeColors();
	const listRef = useRef<FlashListRef<Post>>(null);
	const isRefreshingRef = useRef(false);
	const hasHydratedControlsRef = useRef(false);
	const initialRouteGuildRef = useRef(params.guild);

	const [isVerificationNoticeDismissed, setIsVerificationNoticeDismissed] =
		useState(false);

	const [isRefreshing, setIsRefreshing] = useState(false);
	const [selectedGuild, setSelectedGuild] = useState<FeedGuildFilter>("all");
	const [selectedSort, setSelectedSort] = useState<FeedSort>("hot");
	const [isRetrying, setIsRetrying] = useState(false);
	const [isFeedDrawerOpen, setIsFeedDrawerOpen] = useState(false);
	const [feedSearchQuery, setFeedSearchQuery] = useState("");

	const PAGE_SIZE = 20;

	const profileGuild = profile?.guild;
	const profileRole = profile?.role;
	const canBrowseAllHouses = profileRole === "admin" || profileRole === "mod";
	const isStaff =
		profileRole === "admin" ||
		profileRole === "mod" ||
		profileRole === "house_mod";

	const followingIds = useSocialStore((state) => state.followingIds);
	const blockedIds = useSocialStore((state) => state.blockedIds);
	const blockedByIds = useSocialStore((state) => state.blockedByIds);
	const excludedUserIds = useMemo(
		() => getExcludedUserIds(blockedIds, blockedByIds),
		[blockedIds, blockedByIds],
	);

	const currentHouse: GuildId | null = profile?.guild || null;
	const houseMeta = currentHouse ? HOUSE_META[currentHouse] : null;
	const activeFilter: FeedGuildFilter =
		selectedGuild === "all"
			? "all"
			: selectedGuild === "following"
				? "following"
				: canBrowseAllHouses && isGuildId(selectedGuild)
					? selectedGuild
					: (currentHouse ?? "all");

	useEffect(() => {
		let cancelled = false;
		void AsyncStorage.getItem(FEED_CONTROLS_STORAGE_KEY)
			.then((raw) => {
				if (cancelled || !raw) return;
				const parsed = JSON.parse(raw) as {
					guild?: unknown;
					sort?: unknown;
				};
				if (
					isFeedGuildFilter(parsed.guild) &&
					!initialRouteGuildRef.current
				) {
					setSelectedGuild(parsed.guild);
				}
				if (isFeedSort(parsed.sort)) {
					setSelectedSort(parsed.sort);
				}
			})
			.catch(() => {})
			.finally(() => {
				if (!cancelled) {
					hasHydratedControlsRef.current = true;
				}
			});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!hasHydratedControlsRef.current) return;
		void AsyncStorage.setItem(
			FEED_CONTROLS_STORAGE_KEY,
			JSON.stringify({
				guild: selectedGuild,
				sort: selectedSort,
			}),
		).catch(() => {});
	}, [selectedGuild, selectedSort]);

	useEffect(() => {
		if (!params.guild) return;
		const nextGuild = params.guild;
		queueMicrotask(() => {
			if (nextGuild === "all") {
				setSelectedGuild("all");
				return;
			}
			if (nextGuild === "following") {
				setSelectedGuild("following");
				return;
			}
			if (canBrowseAllHouses && isGuildId(nextGuild)) {
				setSelectedGuild(nextGuild);
				return;
			}
			setSelectedGuild(currentHouse ?? "all");
		});
	}, [params.guild, currentHouse, canBrowseAllHouses]);

	const userId = user?.id;

	useEffect(() => {
		if (!pendingAutoStartTour || !userId) return;
		listRef.current?.scrollToOffset({ offset: 0, animated: false });
		const timer = setTimeout(() => {
			useOnboardingStore.getState().startTour();
		}, 400);
		return () => clearTimeout(timer);
	}, [pendingAutoStartTour, userId]);
	const showVerificationNotice = Boolean(
		!isVerificationNoticeDismissed &&
		userId &&
		loadedUserId === userId &&
		!isStaff &&
		verification?.status !== "approved",
	);
	const isVerificationRejected = verification?.status === "rejected";
	const isFacultyVerification =
		verification?.requested_account_type === "instructor";
	const verificationIdLabel = isFacultyVerification
		? "Faculty ID"
		: "Student ID";

	const targetHouse = (profileGuild ?? currentHouse ?? undefined) as
		| GuildId
		| undefined;
	const resolvedFilter: FeedGuildFilter =
		selectedGuild === "all"
			? "all"
			: selectedGuild === "following"
				? "following"
				: canBrowseAllHouses && isGuildId(selectedGuild)
					? selectedGuild
					: (targetHouse ?? "all");

	const feedQuery = useFeedPostsQuery({
		filter: resolvedFilter,
		sort: selectedSort,
		userId,
		profileGuild,
		isAdmin: canBrowseAllHouses,
		pageSize: PAGE_SIZE,
		followingIds,
	});

	const posts = useMemo(() => {
		const flattened = flattenUniquePosts(feedQuery.data?.pages);
		if (excludedUserIds.size === 0) return flattened;
		return flattened.filter((post) => !excludedUserIds.has(post.author_id));
	}, [feedQuery.data?.pages, excludedUserIds]);
	const isLoading = feedQuery.isPending;
	const isLoadingMore = feedQuery.isFetchingNextPage;
	const hasMore = Boolean(feedQuery.hasNextPage);
	const error = feedQuery.error
		? feedQuery.error.message ||
			"Unable to reach the server. Check your connection and try again."
		: null;

	const handleRefresh = useCallback(async () => {
		if (isRefreshingRef.current || isLoading) return;
		isRefreshingRef.current = true;
		setIsRefreshing(true);
		try {
			await Promise.all([refreshUserData(), feedQuery.refetch()]);
		} finally {
			isRefreshingRef.current = false;
			setIsRefreshing(false);
		}
	}, [isLoading, refreshUserData, feedQuery]);

	useTabReselect("index", () => {
		listRef.current?.scrollToOffset({ offset: 0, animated: true });
		void handleRefresh();
	});

	const handleRetry = useCallback(async () => {
		triggerHaptic();
		setIsRetrying(true);
		try {
			await feedQuery.refetch();
		} finally {
			setIsRetrying(false);
		}
	}, [feedQuery]);

	const loadMore = useCallback(() => {
		if (!userId || isLoading || isLoadingMore || isRefreshing || !hasMore) {
			return;
		}
		void feedQuery.fetchNextPage();
	}, [userId, isLoading, isLoadingMore, isRefreshing, hasMore, feedQuery]);

	const handleVote = useCallback(
		async (post: Post, targetVote: 1 | -1) => {
			const currentUserId = user?.id;
			if (!currentUserId) return;

			const currentVote = post.user_vote || 0;
			const nextVote = currentVote === targetVote ? 0 : targetVote;
			const newUp =
				Math.max(0, post.upvotes_count - (currentVote === 1 ? 1 : 0)) +
				(nextVote === 1 ? 1 : 0);
			const newDown =
				Math.max(
					0,
					post.downvotes_count - (currentVote === -1 ? 1 : 0),
				) + (nextVote === -1 ? 1 : 0);

			patchPostInFeedCaches(post.id, {
				upvotes_count: newUp,
				downvotes_count: newDown,
				user_vote: nextVote,
			});

			try {
				const res = await votePost(post.id, currentUserId, targetVote);
				patchPostInFeedCaches(post.id, {
					upvotes_count: res.upvotes_count,
					downvotes_count: res.downvotes_count,
					user_vote: res.user_vote,
				});
			} catch {
				patchPostInFeedCaches(post.id, {
					upvotes_count: post.upvotes_count,
					downvotes_count: post.downvotes_count,
					user_vote: currentVote,
				});
				toast.error("Failed to update vote. Please try again.");
			}
		},
		[user?.id],
	);

	const handleOpenComments = useCallback((post: Post) => {
		router.push(`/post/${post.id}` as any);
	}, []);

	const handlePostUpdated = useCallback((updated: Post) => {
		replacePostInFeedCaches(updated);
	}, []);

	const handlePostDeleted = useCallback((deletedId: string) => {
		removePostFromFeedCaches(deletedId);
	}, []);

	const handleFeedSearchSubmit = useCallback(() => {
		const trimmed = feedSearchQuery.trim();
		triggerHaptic();
		if (trimmed.length > 0) {
			router.push({
				pathname: "/(tabs)/search",
				params: { q: trimmed },
			} as any);
		} else {
			router.push("/(tabs)/search");
		}
	}, [feedSearchQuery]);

	const getItemType = useCallback((item: Post) => {
		const hasMedia = Boolean(
			item.image_url || (item.image_urls && item.image_urls.length > 0),
		);
		if (hasMedia) return "media";
		if (item.code_snippet || /```/.test(item.content)) return "code";
		return "text";
	}, []);

	const renderItem = useCallback(
		({ item }: { item: Post }) => (
			<FeedColumn>
				<PostCard
					post={item}
					onVote={handleVote}
					onOpenComments={handleOpenComments}
					onPostUpdated={handlePostUpdated}
					onPostDeleted={handlePostDeleted}
					fullBleed={!isWideViewport}
				/>
			</FeedColumn>
		),
		[
			handleVote,
			handleOpenComments,
			handlePostUpdated,
			handlePostDeleted,
			isWideViewport,
		],
	);

	const renderHeader = () => {
		const isPublicSelected = activeFilter === "all";
		const isFollowingSelected = activeFilter === "following";

		const publicTab = (
			<Pressable
				accessibilityRole="tab"
				accessibilityState={{ selected: isPublicSelected }}
				accessibilityLabel="Public feed"
				onPress={() => {
					triggerHaptic();
					setSelectedGuild("all");
				}}
				className={`min-h-10 cursor-pointer flex-row items-center justify-center gap-1.5 px-3 py-2 active:opacity-85 ${
					isWideViewport ? "" : "flex-1"
				} ${
					isPublicSelected
						? "bg-primary"
						: "bg-transparent hover:bg-secondary"
				}`}>
				<Globe
					size={12}
					color={
						isPublicSelected
							? themeColors.primaryForeground
							: themeColors.foreground
					}
					strokeWidth={2.5}
				/>
				<Text
					className={`font-bold text-xs tracking-wider uppercase ${
						isPublicSelected
							? "text-primary-foreground"
							: "text-foreground"
					}`}>
					PUBLIC
				</Text>
			</Pressable>
		);

		const followingTab = (
			<Pressable
				accessibilityRole="tab"
				accessibilityState={{ selected: isFollowingSelected }}
				accessibilityLabel="Following feed"
				onPress={() => {
					triggerHaptic();
					setSelectedGuild("following");
				}}
				className={`min-h-10 cursor-pointer flex-row items-center justify-center gap-1.5 px-3 py-2 active:opacity-85 ${
					isWideViewport ? "" : "flex-1"
				} ${
					isFollowingSelected
						? "bg-primary"
						: "bg-transparent hover:bg-secondary"
				}`}>
				<Users
					size={12}
					color={
						isFollowingSelected
							? themeColors.primaryForeground
							: themeColors.foreground
					}
					strokeWidth={2.5}
				/>
				<Text
					numberOfLines={1}
					className={`font-bold text-xs tracking-wider uppercase ${
						isFollowingSelected
							? "text-primary-foreground"
							: "text-foreground"
					}`}>
					FOLLOWING
				</Text>
			</Pressable>
		);

		const renderHouseTab = (
			houseId: GuildId,
			options?: { compactMobile?: boolean; labelOverride?: string },
		) => {
			const meta = HOUSE_META[houseId];
			const isSelected = activeFilter === houseId;
			const compactMobile = options?.compactMobile ?? false;
			const label = options?.labelOverride ?? meta.label;
			return (
				<Pressable
					key={houseId}
					accessibilityRole="tab"
					accessibilityState={{ selected: isSelected }}
					accessibilityLabel={`${meta.label} feed`}
					onPress={() => {
						triggerHaptic();
						setSelectedGuild(houseId);
					}}
					className={`min-h-10 cursor-pointer flex-row items-center justify-center gap-1.5 py-2 active:opacity-85 ${
						compactMobile
							? "flex-1 px-2"
							: isWideViewport
								? "px-3.5"
								: "flex-1 px-3.5"
					} ${isSelected ? "bg-primary" : "bg-transparent hover:bg-secondary"}`}>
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
						} ${isSelected ? "text-primary-foreground" : "text-foreground"}`}>
						{label}
					</Text>
				</Pressable>
			);
		};

		const scopeSwitcher = (
			<Tour.Step
				order={0}
				title="FEED SCOPE"
				description={
					canBrowseAllHouses
						? "Switch between the campus-wide Public stream and any House feed."
						: "Switch between the campus-wide Public stream and your House's private feed."
				}
				placement="bottom"
				className={isWideViewport ? "shrink-0" : "w-full"}>
				{canBrowseAllHouses ? (
					isWideViewport ? (
						<View className="shrink-0 flex-row items-stretch border-2 border-border bg-surface p-0.5 shadow-neo-xs">
							{publicTab}
							{followingTab}
							{ALL_HOUSES.map((houseId) =>
								renderHouseTab(houseId),
							)}
						</View>
					) : (
						<View className="w-full gap-0.5 border-2 border-border bg-surface p-0.5 shadow-neo-xs">
							<View className="flex-row items-stretch">
								{publicTab}
								{followingTab}
							</View>
							<View className="flex-row items-stretch border-t border-border/40 pt-0.5">
								{ALL_HOUSES.map((houseId) =>
									renderHouseTab(houseId, {
										compactMobile: true,
									}),
								)}
							</View>
						</View>
					)
				) : (
					<View
						className={`flex-row items-stretch border-2 border-border bg-surface p-0.5 shadow-neo-xs ${
							isWideViewport ? "shrink-0" : "w-full"
						}`}>
						{publicTab}
						{followingTab}
						{currentHouse &&
							renderHouseTab(currentHouse, {
								compactMobile: !isWideViewport,
								labelOverride: houseMeta
									? isWideViewport
										? "HOUSE FEED"
										: "HOUSE"
									: "NO HOUSE",
							})}
					</View>
				)}
			</Tour.Step>
		);

		const sortButtons = SORT_TABS.map((tab) => {
			const active = selectedSort === tab.key;
			const Icon = tab.icon;
			return (
				<Pressable
					key={tab.key}
					accessibilityRole="tab"
					accessibilityState={{ selected: active }}
					accessibilityLabel={`Sort by ${tab.label.trim().toLowerCase()}`}
					onPress={() => {
						triggerHaptic();
						setSelectedSort(tab.key);
					}}
					className={`min-h-10 cursor-pointer flex-row items-center justify-center gap-1.5 border-2 border-border px-3 py-2 shadow-neo-xs active:translate-x-px active:translate-y-px ${
						isWideViewport ? "min-w-19" : "min-w-20 flex-1"
					} ${
						active ? "bg-primary" : "bg-surface hover:bg-secondary"
					}`}>
					<Icon
						size={12}
						color={
							active ? themeColors.green : themeColors.foreground
						}
						strokeWidth={2.5}
					/>
					<Text
						className={`font-bold text-xs tracking-wider uppercase ${
							active
								? "text-primary-foreground"
								: "text-foreground"
						}`}>
						{tab.label}
					</Text>
				</Pressable>
			);
		});

		if (activeFilter === "following") {
			return (
				<FeedColumn>
					<View className={isWideViewport ? undefined : "px-4"}>
						<View className="my-6 items-center justify-center border-2 border-border bg-surface p-8 shadow-neo">
							<View className="size-12 items-center justify-center border-2 border-border bg-secondary shadow-neo-xs">
								<Users
									size={24}
									color={themeColors.foreground}
									strokeWidth={2.5}
								/>
							</View>
							<Text className="mt-4 font-display text-lg tracking-tight text-foreground uppercase">
								NO FOLLOWING POSTS YET
							</Text>
							<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-foreground/70">
								Follow students and instructors to see their
								posts here.
							</Text>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Find users to follow"
								onPress={() => {
									triggerHaptic();
									router.push("/(tabs)/search");
								}}
								className="mt-5 cursor-pointer flex-row items-center gap-1.5 border-2 border-border bg-neo-green px-4 py-2.5 shadow-neo-sm hover:opacity-95 active:translate-x-0.5 active:translate-y-0.5">
								<Search
									size={14}
									color={themeColors.inkOnAccent}
									strokeWidth={2.8}
								/>
								<Text className="font-bold text-xs text-neo-ink uppercase">
									[ FIND PEOPLE ]
								</Text>
							</Pressable>
						</View>
					</View>
				</FeedColumn>
			);
		}

		return (
			<FeedColumn>
				<View
					className={
						isWideViewport
							? "mb-5 border-b border-border/25 pb-3.5"
							: "border-b-2 border-border bg-background px-4 py-2.5"
					}>
					{showVerificationNotice && (
						<View
							className={`mb-3 flex-row items-start gap-2.5 border-2 p-3 shadow-neo-sm ${
								isVerificationRejected
									? "border-destructive bg-destructive-subtle"
									: "border-border bg-card"
							}`}>
							<View className="mt-0.5 shrink-0">
								{isVerificationRejected ? (
									<AlertCircle
										size={16}
										color={themeColors.destructive}
										strokeWidth={2.5}
									/>
								) : (
									<Clock
										size={16}
										color={themeColors.foreground}
										strokeWidth={2.5}
									/>
								)}
							</View>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="View verification status in profile"
								onPress={() => {
									triggerHaptic();
									router.push("/(tabs)/profile");
								}}
								className="min-w-0 flex-1 cursor-pointer">
								<Text
									className={`font-bold text-xs tracking-wider uppercase ${
										isVerificationRejected
											? "text-destructive"
											: "text-foreground"
									}`}>
									{isVerificationRejected
										? "VERIFICATION REJECTED"
										: "VERIFICATION PENDING"}
								</Text>
								<Text className="mt-0.5 font-mono text-2xs leading-relaxed text-muted-foreground">
									{isVerificationRejected
										? verification?.rejection_reason?.trim()
											? `${verification.rejection_reason.trim()} Tap to resubmit your ${verificationIdLabel}.`
											: `Your ${verificationIdLabel} was rejected. Tap to resubmit in Profile.`
										: `Your ${verificationIdLabel} is under review. House features will unlock once approved — we'll email you when it's ready.`}
								</Text>
							</Pressable>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Dismiss verification notice"
								hitSlop={8}
								onPress={() => {
									triggerHaptic();
									setIsVerificationNoticeDismissed(true);
								}}
								className="cursor-pointer border border-border bg-surface p-1 hover:bg-secondary active:bg-secondary">
								<X
									size={12}
									color={themeColors.foreground}
									strokeWidth={2.5}
								/>
							</Pressable>
						</View>
					)}

					{isWideViewport ? (
						<View className="flex-row flex-wrap items-center justify-between gap-3">
							{scopeSwitcher}
							<View className="flex-row items-center gap-1.5">
								{sortButtons}
							</View>
						</View>
					) : (
						<View className="flex-row items-center gap-2">
							<Tour.Step
								order={0}
								title="FEED CONTROLS"
								description="Open the feed drawer to switch between Public and House streams or sort by Hot, New, and Top."
								placement="bottom"
								className="shrink-0">
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Open feed controls"
									onPress={() => {
										triggerHaptic();
										setIsFeedDrawerOpen(true);
									}}
									className="h-11 cursor-pointer flex-row items-center gap-1.5 border-2 border-border bg-surface px-3 shadow-neo-xs active:translate-x-px active:translate-y-px">
									<SlidersHorizontal
										size={15}
										color={themeColors.foreground}
										strokeWidth={2.5}
									/>
									{activeFilter !== "all" ? (
										<View
											className={`size-2 border border-border ${HOUSE_META[activeFilter].dotClass}`}
										/>
									) : null}
									<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
										{SORT_TABS.find(
											(t) => t.key === selectedSort,
										)?.label.trim() ?? "HOT"}
									</Text>
								</Pressable>
							</Tour.Step>

							<View className="h-11 flex-1 flex-row items-center gap-2 border-2 border-border bg-surface px-3 shadow-neo-xs">
								<Search
									size={15}
									color={themeColors.mutedForeground}
									strokeWidth={2.5}
								/>
								<TextInput
									value={feedSearchQuery}
									onChangeText={setFeedSearchQuery}
									onSubmitEditing={handleFeedSearchSubmit}
									returnKeyType="search"
									accessibilityLabel="Search posts, tags, or users"
									placeholder="Search posts, #tags, @users..."
									placeholderTextColor={
										themeColors.placeholder
									}
									className="flex-1 font-mono text-xs text-foreground"
								/>
								{feedSearchQuery.length > 0 ? (
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Clear search query"
										hitSlop={6}
										onPress={() => {
											triggerHaptic();
											setFeedSearchQuery("");
										}}
										className="cursor-pointer border border-border bg-card p-1 active:bg-secondary">
										<X
											size={12}
											color={themeColors.foreground}
											strokeWidth={2.5}
										/>
									</Pressable>
								) : null}
							</View>
						</View>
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

	const renderEmpty = () => {
		if (isLoading) {
			return (
				<FeedColumn>
					<FeedSkeleton count={3} fullBleed={!isWideViewport} />
				</FeedColumn>
			);
		}

		if (error) {
			return (
				<FeedColumn>
					<View className={isWideViewport ? "py-4" : "px-4 py-4"}>
						<NetworkErrorCard
							message={error}
							onRetry={handleRetry}
							isRetrying={isRetrying}
						/>
					</View>
				</FeedColumn>
			);
		}

		if (activeFilter === "following") {
			return (
				<FeedColumn>
					<View className={isWideViewport ? undefined : "px-4"}>
						<View className="my-6 items-center justify-center border-2 border-border bg-surface p-8 shadow-neo">
							<View className="size-12 items-center justify-center border-2 border-border bg-secondary shadow-neo-xs">
								<Users
									size={24}
									color={themeColors.foreground}
									strokeWidth={2.5}
								/>
							</View>
							<Text className="mt-4 font-display text-lg tracking-tight text-foreground uppercase">
								NO FOLLOWING POSTS YET
							</Text>
							<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-foreground/70">
								Follow students and instructors to see their
								posts here.
							</Text>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Find users to follow"
								onPress={() => {
									triggerHaptic();
									router.push("/(tabs)/search");
								}}
								className="mt-5 cursor-pointer flex-row items-center gap-1.5 border-2 border-border bg-neo-green px-4 py-2.5 shadow-neo-sm hover:opacity-95 active:translate-x-0.5 active:translate-y-0.5">
								<Search
									size={14}
									color={themeColors.inkOnAccent}
									strokeWidth={2.8}
								/>
								<Text className="font-bold text-xs text-neo-ink uppercase">
									[ FIND PEOPLE ]
								</Text>
							</Pressable>
						</View>
					</View>
				</FeedColumn>
			);
		}

		return (
			<FeedColumn>
				<View className={isWideViewport ? undefined : "px-4"}>
					<View className="my-6 items-center justify-center border-2 border-border bg-surface p-8 shadow-neo">
						<View className="size-12 items-center justify-center border-2 border-border bg-secondary shadow-neo-xs">
							<Flame
								size={24}
								color={themeColors.foreground}
								strokeWidth={2.5}
							/>
						</View>
						<Text className="mt-4 font-display text-lg tracking-tight text-foreground uppercase">
							NO POSTS YET
						</Text>
						<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-foreground/70">
							yo, its ur chance to say &quot;first&quot; like a yt
							comment HAHAHAHA
						</Text>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Create first post"
							onPress={() => {
								triggerHaptic();
								openComposer();
							}}
							className="mt-5 cursor-pointer flex-row items-center gap-1.5 border-2 border-border bg-neo-green px-4 py-2.5 shadow-neo-sm hover:opacity-95 active:translate-x-0.5 active:translate-y-0.5">
							<Plus
								size={14}
								color={themeColors.inkOnAccent}
								strokeWidth={3}
							/>
							<Text className="font-bold text-xs text-neo-ink uppercase">
								[ CREATE FIRST POST ]
							</Text>
						</Pressable>
					</View>
				</View>
			</FeedColumn>
		);
	};

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<MobileTopBar
				sector="FEED"
				dotColor="#00FF66"
				enableTourSteps={true}
			/>

			<FlashList
				ref={listRef}
				data={posts}
				keyExtractor={(item) => item.id}
				getItemType={getItemType}
				maintainVisibleContentPosition={{ disabled: true }}
				renderItem={renderItem}
				ListHeaderComponent={renderHeader()}
				ListEmptyComponent={renderEmpty()}
				ListFooterComponent={
					isLoadingMore ? (
						<FeedColumn>
							<View className="py-4">
								<ActivityIndicator
									color={themeColors.foreground}
								/>
							</View>
						</FeedColumn>
					) : null
				}
				onEndReached={loadMore}
				onEndReachedThreshold={0.5}
				contentContainerStyle={{
					paddingTop: isWideViewport ? 16 : 0,
					paddingBottom: showDesktopNav ? 40 : fabBottom + 82,
					paddingHorizontal: isWideViewport ? 24 : 0,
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

			{!showDesktopNav && (
				<Tour.Step
					order={1}
					title="CREATE A POST"
					description="Share code snippets, ask questions, or post campus updates with Markdown."
					placement="top"
					style={{ bottom: fabBottom }}
					className="absolute right-3.5 z-20">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Create new post"
						onPress={() => {
							triggerHaptic();
							openComposer();
						}}
						className="cursor-pointer flex-row items-center gap-1.5 border-2 border-border bg-neo-green px-4 py-3 shadow-neo active:translate-x-0.5 active:translate-y-0.5 active:shadow-neo-xs">
						<Plus
							size={16}
							color={themeColors.inkOnAccent}
							strokeWidth={3}
						/>
						<Text className="font-bold text-xs tracking-wider text-neo-ink uppercase">
							[NEW POST]
						</Text>
					</Pressable>
				</Tour.Step>
			)}

			<Drawer open={isFeedDrawerOpen} onOpenChange={setIsFeedDrawerOpen}>
				<Drawer.Content
					side="start"
					size="md"
					className="rounded-none border-e-2 border-border bg-background">
					<Drawer.Header
						title="FEED CONTROLS"
						description="Switch stream scope and sort order."
						className="border-b-2 border-border pb-3"
					/>
					<Drawer.Body className="py-4">
						<Text className="mb-2 font-mono text-2xs tracking-widest text-muted-foreground uppercase">
							FEED STREAM
						</Text>
						<View className="mb-5 border-2 border-border bg-surface shadow-neo-xs">
							<Pressable
								accessibilityRole="tab"
								accessibilityState={{
									selected: activeFilter === "all",
								}}
								onPress={() => {
									triggerHaptic();
									setSelectedGuild("all");
									setIsFeedDrawerOpen(false);
								}}
								className={`min-h-12 flex-row items-center justify-between border-b-2 border-border px-3.5 py-3 ${
									activeFilter === "all"
										? "bg-primary"
										: "bg-surface active:bg-secondary"
								}`}>
								<View className="flex-row items-center gap-2.5">
									<Globe
										size={15}
										color={
											activeFilter === "all"
												? themeColors.primaryForeground
												: themeColors.foreground
										}
										strokeWidth={2.5}
									/>
									<Text
										className={`font-bold text-xs tracking-wider uppercase ${
											activeFilter === "all"
												? "text-primary-foreground"
												: "text-foreground"
										}`}>
										PUBLIC
									</Text>
								</View>
								{activeFilter === "all" ? (
									<Check
										size={15}
										color={themeColors.green}
										strokeWidth={2.8}
									/>
								) : null}
							</Pressable>

							<Pressable
								accessibilityRole="tab"
								accessibilityState={{
									selected: activeFilter === "following",
								}}
								onPress={() => {
									triggerHaptic();
									setSelectedGuild("following");
									setIsFeedDrawerOpen(false);
								}}
								className={`min-h-12 flex-row items-center justify-between px-3.5 py-3 ${
									canBrowseAllHouses || Boolean(currentHouse)
										? "border-b-2 border-border"
										: ""
								} ${
									activeFilter === "following"
										? "bg-primary"
										: "bg-surface active:bg-secondary"
								}`}>
								<View className="flex-row items-center gap-2.5">
									<Users
										size={15}
										color={
											activeFilter === "following"
												? themeColors.primaryForeground
												: themeColors.foreground
										}
										strokeWidth={2.5}
									/>
									<Text
										className={`font-bold text-xs tracking-wider uppercase ${
											activeFilter === "following"
												? "text-primary-foreground"
												: "text-foreground"
										}`}>
										FOLLOWING
									</Text>
								</View>
								{activeFilter === "following" ? (
									<Check
										size={15}
										color={themeColors.green}
										strokeWidth={2.8}
									/>
								) : null}
							</Pressable>

							{(canBrowseAllHouses
								? ALL_HOUSES
								: currentHouse
									? [currentHouse]
									: []
							).map((houseId, idx, list) => {
								const meta = HOUSE_META[houseId];
								const isSelected = activeFilter === houseId;
								const label = canBrowseAllHouses
									? meta.label
									: houseMeta
										? "HOUSE FEED"
										: "NO HOUSE";
								return (
									<Pressable
										key={houseId}
										accessibilityRole="tab"
										accessibilityState={{
											selected: isSelected,
										}}
										onPress={() => {
											triggerHaptic();
											setSelectedGuild(houseId);
											setIsFeedDrawerOpen(false);
										}}
										className={`min-h-12 flex-row items-center justify-between px-3.5 py-3 ${
											idx < list.length - 1
												? "border-b-2 border-border"
												: ""
										} ${
											isSelected
												? "bg-primary"
												: "bg-surface active:bg-secondary"
										}`}>
										<View className="flex-row items-center gap-2.5">
											<View
												className={`size-2.5 border ${
													isSelected
														? "border-primary-foreground/60"
														: "border-border"
												} ${meta.dotClass}`}
											/>
											<Text
												className={`font-bold text-xs tracking-wider uppercase ${
													isSelected
														? "text-primary-foreground"
														: "text-foreground"
												}`}>
												{label}
											</Text>
										</View>
										{isSelected ? (
											<Check
												size={15}
												color={themeColors.green}
												strokeWidth={2.8}
											/>
										) : null}
									</Pressable>
								);
							})}
						</View>

						<Text className="mb-2 font-mono text-2xs tracking-widest text-muted-foreground uppercase">
							SORT BY
						</Text>
						<View className="border-2 border-border bg-surface shadow-neo-xs">
							{SORT_TABS.map((tab, idx) => {
								const active = selectedSort === tab.key;
								const Icon = tab.icon;
								return (
									<Pressable
										key={tab.key}
										accessibilityRole="tab"
										accessibilityState={{
											selected: active,
										}}
										onPress={() => {
											triggerHaptic();
											setSelectedSort(tab.key);
											setIsFeedDrawerOpen(false);
										}}
										className={`min-h-12 flex-row items-center justify-between px-3.5 py-3 ${
											idx < SORT_TABS.length - 1
												? "border-b-2 border-border"
												: ""
										} ${
											active
												? "bg-primary"
												: "bg-surface active:bg-secondary"
										}`}>
										<View className="flex-row items-center gap-2.5">
											<Icon
												size={15}
												color={
													active
														? themeColors.green
														: themeColors.foreground
												}
												strokeWidth={2.5}
											/>
											<Text
												className={`font-bold text-xs tracking-wider uppercase ${
													active
														? "text-primary-foreground"
														: "text-foreground"
												}`}>
												{tab.label}
											</Text>
										</View>
										{active ? (
											<Check
												size={15}
												color={themeColors.green}
												strokeWidth={2.8}
											/>
										) : null}
									</Pressable>
								);
							})}
						</View>
					</Drawer.Body>
					<Drawer.Footer className="border-t-2 border-border pt-3">
						<Drawer.Close>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Close feed controls"
								className="h-11 w-full items-center justify-center border-2 border-border bg-primary shadow-neo-xs active:translate-x-px active:translate-y-px">
								<Text className="font-bold text-xs tracking-wider text-primary-foreground uppercase">
									DONE
								</Text>
							</Pressable>
						</Drawer.Close>
					</Drawer.Footer>
				</Drawer.Content>
			</Drawer>
		</View>
	);
}
