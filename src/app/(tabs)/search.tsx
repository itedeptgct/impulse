import { searchUsers } from "@auth/api";
import { useAuthStore } from "@auth/store";
import type { Profile } from "@auth/types";
import { formatYearLevel } from "@auth/utils/academic";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FlashList } from "@shopify/flash-list";
import { Image as ExpoImage } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import {
	CheckCircle2,
	ChevronRight,
	Clock,
	Code2,
	FileText,
	Hash,
	Image as ImageIcon,
	Search,
	Shield,
	Users,
	X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MobileTopBar, NeoButton, NetworkErrorCard } from "@/components/ui";
import { UserRoleBadge } from "@/features/auth/components/UserRoleBadge";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import {
	normalizePostMedia,
	searchPosts,
	votePost,
} from "@/features/posts/api";
import { PostCard } from "@/features/posts/components/PostCard";
import { useTrendingTagsQuery } from "@/features/posts/queries";
import type { Post } from "@/features/posts/types";
import { ActiveDot } from "@/features/presence";
import { getExcludedUserIds, useSocialStore } from "@/features/social";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

type SearchFilterTab = "all" | "posts" | "users";

const RECENT_SEARCHES_KEY = "impulse_recent_searches_v1";
const MAX_RECENT_SEARCHES = 8;

const QUICK_TOPICS = [
	"#SIRBOOGS",
	"#ITE",
	"#PROGRAMMING",
	"#PAKOPYA",
	"#IMISSHER",
];

type SearchRow =
	| {
			type: "header";
			id: string;
			title: string;
			count: number;
			icon: "users" | "posts";
	  }
	| { type: "user"; id: string; user: Profile }
	| { type: "post"; id: string; post: Post };

export default function SearchScreen() {
	const insets = useSafeAreaInsets();
	const params = useLocalSearchParams<{ q?: string | string[] }>();
	const incomingQuery = Array.isArray(params.q) ? params.q[0] : params.q;
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);

	const userId = user?.id;
	const userGuild = profile?.guild;
	const colors = useThemeColors();
	const isAdmin = profile?.role === "admin";

	const [query, setQuery] = useState("");
	const [activeTab, setActiveTab] = useState<SearchFilterTab>("all");
	const [postResults, setPostResults] = useState<Post[]>([]);
	const [userResults, setUserResults] = useState<Profile[]>([]);
	const [isSearching, setIsSearching] = useState(false);
	const [hasSearched, setHasSearched] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [isRetrying, setIsRetrying] = useState(false);
	const [recentSearches, setRecentSearches] = useState<string[]>([]);
	const [filterHasCode, setFilterHasCode] = useState(false);
	const [filterHasMedia, setFilterHasMedia] = useState(false);
	const [filterMyHouse, setFilterMyHouse] = useState(false);

	const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const searchSeqRef = useRef(0);

	useEffect(() => {
		let cancelled = false;
		void AsyncStorage.getItem(RECENT_SEARCHES_KEY)
			.then((raw) => {
				if (cancelled || !raw) return;
				const parsed = JSON.parse(raw);
				if (Array.isArray(parsed)) {
					setRecentSearches(
						parsed
							.filter((x): x is string => typeof x === "string")
							.slice(0, MAX_RECENT_SEARCHES),
					);
				}
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, []);

	const saveRecentSearch = useCallback((term: string) => {
		const trimmed = term.trim();
		if (trimmed.length < 2) return;
		setRecentSearches((prev) => {
			const next = [
				trimmed,
				...prev.filter(
					(item) => item.toLowerCase() !== trimmed.toLowerCase(),
				),
			].slice(0, MAX_RECENT_SEARCHES);
			void AsyncStorage.setItem(
				RECENT_SEARCHES_KEY,
				JSON.stringify(next),
			).catch(() => {});
			return next;
		});
	}, []);

	const removeRecentSearch = useCallback((term: string) => {
		setRecentSearches((prev) => {
			const next = prev.filter((item) => item !== term);
			void AsyncStorage.setItem(
				RECENT_SEARCHES_KEY,
				JSON.stringify(next),
			).catch(() => {});
			return next;
		});
	}, []);

	const clearRecentSearches = useCallback(() => {
		setRecentSearches([]);
		void AsyncStorage.removeItem(RECENT_SEARCHES_KEY).catch(() => {});
	}, []);

	const clearPostFilters = useCallback(() => {
		setFilterHasCode(false);
		setFilterHasMedia(false);
		setFilterMyHouse(false);
	}, []);

	useEffect(() => {
		return () => {
			if (debounceTimerRef.current) {
				clearTimeout(debounceTimerRef.current);
			}
			searchSeqRef.current += 1;
		};
	}, []);

	const executeSearch = useCallback(
		async (searchTerm: string, targetTab: SearchFilterTab = activeTab) => {
			const trimmed = searchTerm.trim();
			if (!trimmed) {
				searchSeqRef.current += 1;
				setPostResults([]);
				setUserResults([]);
				setIsSearching(false);
				setHasSearched(false);
				setError(null);
				return;
			}

			const seq = ++searchSeqRef.current;
			setIsSearching(true);
			setHasSearched(true);
			setError(null);

			const shouldFetchPosts =
				targetTab === "all" || targetTab === "posts";
			const shouldFetchUsers =
				targetTab === "all" || targetTab === "users";

			try {
				const [posts, users] = await Promise.all([
					shouldFetchPosts
						? searchPosts(trimmed, userId, userGuild, isAdmin)
						: Promise.resolve([]),
					shouldFetchUsers
						? searchUsers(trimmed)
						: Promise.resolve([]),
				]);

				if (seq !== searchSeqRef.current) {
					return;
				}

				if (shouldFetchPosts) setPostResults(posts);
				if (shouldFetchUsers) setUserResults(users);
				saveRecentSearch(trimmed);
			} catch (err: unknown) {
				if (seq === searchSeqRef.current) {
					const e = err as Error;
					setError(
						e?.message ||
							"Unable to reach the server. Check your connection and try again.",
					);
					setPostResults([]);
					setUserResults([]);
				}
			} finally {
				if (seq === searchSeqRef.current) {
					setIsSearching(false);
				}
			}
		},
		[activeTab, userId, userGuild, isAdmin, saveRecentSearch],
	);

	const handleRetry = useCallback(async () => {
		if (!query.trim()) return;
		setIsRetrying(true);
		try {
			await executeSearch(query, activeTab);
		} finally {
			setIsRetrying(false);
		}
	}, [query, activeTab, executeSearch]);

	const executeSearchRef = useRef(executeSearch);
	useEffect(() => {
		executeSearchRef.current = executeSearch;
	}, [executeSearch]);

	useEffect(() => {
		const trimmed = incomingQuery?.trim();
		if (!trimmed) return;
		if (debounceTimerRef.current) {
			clearTimeout(debounceTimerRef.current);
			debounceTimerRef.current = null;
		}
		const targetTab: SearchFilterTab = trimmed.startsWith("#")
			? "posts"
			: "all";
		queueMicrotask(() => {
			setQuery(trimmed);
			setActiveTab(targetTab);
			void executeSearchRef.current(trimmed, targetTab);
			router.setParams({ q: undefined } as any);
		});
	}, [incomingQuery]);

	const handleQueryChange = (text: string) => {
		setQuery(text);
		if (debounceTimerRef.current) {
			clearTimeout(debounceTimerRef.current);
		}
		if (!text.trim()) {
			searchSeqRef.current += 1;
			setPostResults([]);
			setUserResults([]);
			setHasSearched(false);
			setIsSearching(false);
			setError(null);
			return;
		}
		debounceTimerRef.current = setTimeout(() => {
			void executeSearch(text, activeTab);
		}, 250);
	};

	const handleTabChange = (newTab: SearchFilterTab) => {
		setActiveTab(newTab);
		if (query.trim()) {
			const needsPosts =
				(newTab === "all" || newTab === "posts") &&
				postResults.length === 0;
			const needsUsers =
				(newTab === "all" || newTab === "users") &&
				userResults.length === 0;
			if (needsPosts || needsUsers) {
				void executeSearch(query, newTab);
			}
		}
	};

	const handleClear = () => {
		setQuery("");
		if (debounceTimerRef.current) {
			clearTimeout(debounceTimerRef.current);
		}
		searchSeqRef.current += 1;
		setPostResults([]);
		setUserResults([]);
		setHasSearched(false);
		setIsSearching(false);
		setError(null);
	};

	const patchPostResult = useCallback(
		(postId: string, patch: Partial<Post>) => {
			setPostResults((prev) =>
				prev.map((p) => (p.id === postId ? { ...p, ...patch } : p)),
			);
		},
		[],
	);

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

			patchPostResult(post.id, {
				upvotes_count: newUp,
				downvotes_count: newDown,
				user_vote: nextVote,
			});

			try {
				const res = await votePost(post.id, currentUserId, targetVote);
				patchPostResult(post.id, {
					upvotes_count: res.upvotes_count,
					downvotes_count: res.downvotes_count,
					user_vote: res.user_vote,
				});
			} catch {
				patchPostResult(post.id, {
					upvotes_count: post.upvotes_count,
					downvotes_count: post.downvotes_count,
					user_vote: currentVote,
				});
				toast.error("Failed to update vote. Please try again.");
			}
		},
		[user?.id, patchPostResult],
	);

	const handleOpenComments = useCallback((targetPost: Post) => {
		router.push(`/post/${targetPost.id}?section=comments` as any);
	}, []);

	const handlePostUpdated = useCallback((updated: Post) => {
		setPostResults((prev) =>
			prev.map((it) => (it.id === updated.id ? updated : it)),
		);
	}, []);

	const handlePostDeleted = useCallback((deletedId: string) => {
		setPostResults((prev) => prev.filter((it) => it.id !== deletedId));
	}, []);

	const { data: trendingTags = [] } = useTrendingTagsQuery(10);
	const displayTrendingTags = useMemo(
		() =>
			trendingTags.length > 0
				? trendingTags
				: QUICK_TOPICS.map((tag) => ({ tag, count: 0 })),
		[trendingTags],
	);

	const blockedIds = useSocialStore((s) => s.blockedIds);
	const blockedByIds = useSocialStore((s) => s.blockedByIds);
	const excludedUserIds = useMemo(
		() => getExcludedUserIds(blockedIds, blockedByIds),
		[blockedIds, blockedByIds],
	);

	const hasActivePostFilters =
		filterHasCode || filterHasMedia || filterMyHouse;

	const visibleUserResults = useMemo(() => {
		if (excludedUserIds.size === 0) return userResults;
		return userResults.filter((u) => !excludedUserIds.has(u.id));
	}, [userResults, excludedUserIds]);

	const filteredPostResults = useMemo(() => {
		return postResults.filter((p) => {
			if (excludedUserIds.has(p.author_id)) return false;
			if (
				filterHasCode &&
				!(p.code_snippet?.trim() || /```/.test(p.content))
			)
				return false;
			if (filterHasMedia && normalizePostMedia(p).length === 0)
				return false;
			if (filterMyHouse && userGuild) {
				const postGuild = p.guild || p.author?.guild;
				if (postGuild !== userGuild) return false;
			}
			return true;
		});
	}, [
		postResults,
		excludedUserIds,
		filterHasCode,
		filterHasMedia,
		filterMyHouse,
		userGuild,
	]);

	const showPosts = activeTab === "all" || activeTab === "posts";
	const showUsers = activeTab === "all" || activeTab === "users";
	const hasTabResults =
		activeTab === "all"
			? filteredPostResults.length > 0 || visibleUserResults.length > 0
			: activeTab === "posts"
				? filteredPostResults.length > 0
				: visibleUserResults.length > 0;

	const hiddenByFilters =
		hasSearched &&
		!hasTabResults &&
		hasActivePostFilters &&
		activeTab !== "users" &&
		postResults.length > 0;

	const renderItem = useCallback(
		({ item }: { item: SearchRow }) => {
			if (item.type === "header") {
				return (
					<View className="mt-1 mb-3 flex-row items-center justify-between border-b border-border/20 pb-2">
						<View className="flex-row items-center gap-2">
							{item.icon === "users" ? (
								<Users
									size={14}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
							) : (
								<FileText
									size={14}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
							)}
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								{item.title}
							</Text>
						</View>
						<Text className="font-bold text-2xs text-muted-foreground tabular-nums">
							{item.count}
						</Text>
					</View>
				);
			}
			if (item.type === "user") {
				const usr = item.user;
				const uName = usr.display_name || usr.username || "User";
				const uInitials = (uName || "MB").slice(0, 2).toUpperCase();
				const academicText = [
					usr.course,
					formatYearLevel(usr.year_level, "long"),
				]
					.filter(Boolean)
					.join(" · ");

				return (
					<View className="mb-2.5">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={`Open ${uName}'s profile`}
							onPress={() => {
								if (usr.username) {
									router.push(`/u/${usr.username}` as any);
								}
							}}
							className="flex-row items-center justify-between border-2 border-border bg-surface p-3 shadow-neo-xs active:bg-secondary">
							<View className="min-w-0 flex-1 flex-row items-center gap-3">
								<View className="relative shrink-0">
									<View className="size-11 items-center justify-center overflow-hidden border-2 border-border bg-secondary">
										{usr.avatar_url &&
										usr.avatar_url.startsWith("http") ? (
											<ExpoImage
												source={{
													uri: usr.avatar_url,
												}}
												style={{
													width: "100%",
													height: "100%",
												}}
												contentFit="cover"
											/>
										) : (
											<Text className="font-bold text-xs text-foreground">
												{uInitials}
											</Text>
										)}
									</View>
									<ActiveDot
										userId={usr.id}
										targetShowActiveStatus={
											usr.show_active_status
										}
										size="md"
										className="absolute -right-1 -bottom-1"
									/>
								</View>

								<View className="min-w-0 flex-1">
									<View className="flex-row items-center gap-1.5">
										<Text
											className="shrink font-display text-sm tracking-tight text-foreground uppercase"
											numberOfLines={1}>
											{uName}
										</Text>
										<CheckCircle2
											size={13}
											color={colors.foreground}
											strokeWidth={2.4}
										/>
									</View>
									<Text
										numberOfLines={1}
										className="font-mono text-xs text-muted-foreground">
										@{usr.username || "someone"}
									</Text>
									{academicText ? (
										<Text
											numberOfLines={1}
											className="mt-0.5 font-bold text-3xs text-muted-foreground uppercase">
											{academicText}
										</Text>
									) : null}
									<UserRoleBadge
										role={usr.role}
										accountType={usr.account_type}
										guild={
											usr.role === "house_mod"
												? usr.guild
												: undefined
										}
										size="sm"
										className="mt-1.5 self-start"
									/>
								</View>
							</View>

							<View className="ml-2 flex-row items-center gap-2">
								{usr.guild ? (
									<GuildBadge guildId={usr.guild} size="sm" />
								) : null}
								<ChevronRight
									size={16}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
							</View>
						</Pressable>
					</View>
				);
			}

			return (
				<View className="mb-4">
					<PostCard
						post={item.post}
						onVote={handleVote}
						onOpenComments={handleOpenComments}
						onPostUpdated={handlePostUpdated}
						onPostDeleted={handlePostDeleted}
					/>
				</View>
			);
		},
		[
			colors.foreground,
			handleVote,
			handleOpenComments,
			handlePostUpdated,
			handlePostDeleted,
		],
	);

	const keyExtractor = useCallback((item: SearchRow) => item.id, []);

	const searchRows = useMemo<SearchRow[]>(() => {
		const rows: SearchRow[] = [];
		if (showUsers && visibleUserResults.length > 0) {
			if (activeTab === "all") {
				rows.push({
					type: "header",
					id: "header-users",
					title: "PEOPLE",
					count: visibleUserResults.length,
					icon: "users",
				});
			}
			for (let i = 0; i < visibleUserResults.length; i++) {
				const usr = visibleUserResults[i];
				rows.push({
					type: "user",
					id: usr.id || usr.username || `user-${i}`,
					user: usr,
				});
			}
		}
		if (showPosts && filteredPostResults.length > 0) {
			if (activeTab === "all") {
				rows.push({
					type: "header",
					id: "header-posts",
					title: "POSTS",
					count: filteredPostResults.length,
					icon: "posts",
				});
			}
			for (const p of filteredPostResults) {
				rows.push({
					type: "post",
					id: p.id,
					post: p,
				});
			}
		}
		return rows;
	}, [
		showUsers,
		visibleUserResults,
		showPosts,
		filteredPostResults,
		activeTab,
	]);

	const tabs: {
		id: SearchFilterTab;
		label: string;
		count?: number;
	}[] = [
		{ id: "all", label: "ALL" },
		{
			id: "posts",
			label: "POSTS",
			count: hasSearched ? filteredPostResults.length : undefined,
		},
		{
			id: "users",
			label: "PEOPLE",
			count: hasSearched ? visibleUserResults.length : undefined,
		},
	];

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />

			<MobileTopBar
				sector="SEARCH"
				dotColor="#FF2A00"
				showBackButton={true}
			/>

			<View className="border-b-2 border-border bg-card px-4 pt-3 pb-3">
				<View className="h-12 flex-row items-center border-2 border-border bg-surface px-3 shadow-neo-xs">
					<Search
						size={16}
						color={colors.foreground}
						strokeWidth={2.4}
					/>
					<TextInput
						value={query}
						onChangeText={handleQueryChange}
						placeholder="Search posts, #tags, or @handles..."
						placeholderTextColor={colors.placeholder}
						autoCapitalize="none"
						autoCorrect={false}
						returnKeyType="search"
						onSubmitEditing={() => executeSearch(query)}
						className="h-full flex-1 px-2.5 font-mono text-xs text-foreground"
					/>
					{query ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Clear search"
							onPress={handleClear}
							hitSlop={10}
							className="size-7 items-center justify-center border border-border bg-card active:bg-secondary">
							<X
								size={13}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
					) : null}
				</View>

				<View className="mt-2.5 flex-row border-2 border-border bg-surface">
					{tabs.map((tab, index) => {
						const isSelected = activeTab === tab.id;
						return (
							<Pressable
								key={tab.id}
								accessibilityRole="tab"
								accessibilityState={{ selected: isSelected }}
								onPress={() => handleTabChange(tab.id)}
								className={`min-h-10 flex-1 flex-row items-center justify-center gap-1.5 px-2 py-2 ${
									index < tabs.length - 1
										? "border-r-2 border-border"
										: ""
								} ${isSelected ? "bg-primary" : "bg-surface active:bg-secondary"}`}>
								<Text
									className={`font-bold text-2xs tracking-wider uppercase ${
										isSelected
											? "text-primary-foreground"
											: "text-foreground"
									}`}>
									{tab.label}
								</Text>
								{tab.count !== undefined ? (
									<View
										className={`border border-border px-1.5 py-px ${
											isSelected
												? "bg-neo-green"
												: "bg-secondary"
										}`}>
										<Text
											className={`font-bold text-3xs tabular-nums ${
												isSelected
													? "text-neo-ink"
													: "text-foreground"
											}`}>
											{tab.count > 99 ? "99+" : tab.count}
										</Text>
									</View>
								) : null}
							</Pressable>
						);
					})}
				</View>

				{activeTab !== "users" ? (
					<ScrollView
						horizontal
						showsHorizontalScrollIndicator={false}
						className="mt-2.5"
						contentContainerStyle={{ gap: 8 }}>
						<Pressable
							accessibilityRole="button"
							accessibilityState={{ selected: filterHasCode }}
							onPress={() => setFilterHasCode((prev) => !prev)}
							className={`min-h-9 flex-row items-center gap-1.5 border-2 border-border px-3 py-1.5 ${
								filterHasCode ? "bg-neo-green" : "bg-surface"
							}`}>
							<Code2
								size={13}
								color={
									filterHasCode
										? colors.inkOnAccent
										: colors.foreground
								}
								strokeWidth={2.4}
							/>
							<Text
								className={`font-bold text-2xs tracking-wider uppercase ${
									filterHasCode
										? "text-neo-ink"
										: "text-foreground"
								}`}>
								HAS CODE
							</Text>
						</Pressable>

						<Pressable
							accessibilityRole="button"
							accessibilityState={{ selected: filterHasMedia }}
							onPress={() => setFilterHasMedia((prev) => !prev)}
							className={`min-h-9 flex-row items-center gap-1.5 border-2 border-border px-3 py-1.5 ${
								filterHasMedia ? "bg-neo-yellow" : "bg-surface"
							}`}>
							<ImageIcon
								size={13}
								color={
									filterHasMedia
										? colors.inkOnAccent
										: colors.foreground
								}
								strokeWidth={2.4}
							/>
							<Text
								className={`font-bold text-2xs tracking-wider uppercase ${
									filterHasMedia
										? "text-neo-ink"
										: "text-foreground"
								}`}>
								HAS MEDIA
							</Text>
						</Pressable>

						{userGuild ? (
							<Pressable
								accessibilityRole="button"
								accessibilityState={{
									selected: filterMyHouse,
								}}
								onPress={() =>
									setFilterMyHouse((prev) => !prev)
								}
								className={`min-h-9 flex-row items-center gap-1.5 border-2 border-border px-3 py-1.5 ${
									filterMyHouse ? "bg-neo-cyan" : "bg-surface"
								}`}>
								<Shield
									size={13}
									color={
										filterMyHouse
											? colors.inkOnAccent
											: colors.foreground
									}
									strokeWidth={2.4}
								/>
								<Text
									className={`font-bold text-2xs tracking-wider uppercase ${
										filterMyHouse
											? "text-neo-ink"
											: "text-foreground"
									}`}>
									MY GUILD
								</Text>
							</Pressable>
						) : null}

						{hasActivePostFilters ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Reset post filters"
								onPress={clearPostFilters}
								className="min-h-9 flex-row items-center gap-1 border-2 border-destructive bg-destructive/10 px-2.5 py-1.5">
								<X
									size={12}
									color={colors.destructive}
									strokeWidth={2.6}
								/>
								<Text className="font-bold text-2xs tracking-wider text-destructive uppercase">
									RESET
								</Text>
							</Pressable>
						) : null}
					</ScrollView>
				) : null}
			</View>

			{isSearching ? (
				<View className="flex-1 items-center justify-center">
					<ActivityIndicator size="large" color={colors.foreground} />
					<Text className="mt-3 font-mono text-xs text-muted-foreground">
						Searching...
					</Text>
				</View>
			) : error ? (
				<View className="flex-1 items-center justify-center p-6">
					<NetworkErrorCard
						message={error}
						onRetry={handleRetry}
						isRetrying={isRetrying}
						className="w-full max-w-md"
					/>
				</View>
			) : !hasSearched ? (
				<ScrollView
					className="flex-1"
					contentContainerStyle={{
						flexGrow: 1,
						padding: 16,
						paddingBottom: Math.max(insets.bottom, 10) + 92,
					}}
					keyboardShouldPersistTaps="handled"
					showsVerticalScrollIndicator={false}>
					{recentSearches.length > 0 ? (
						<View className="mb-4 border-2 border-border bg-surface p-4 shadow-neo-xs">
							<View className="mb-3 flex-row items-center justify-between">
								<View className="flex-row items-center gap-1.5">
									<Clock
										size={13}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
										RECENT SEARCHES
									</Text>
								</View>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Clear recent searches"
									onPress={clearRecentSearches}
									hitSlop={8}
									className="py-1">
									<Text className="font-bold text-2xs tracking-wider text-destructive uppercase">
										CLEAR ALL
									</Text>
								</Pressable>
							</View>
							<View className="flex-row flex-wrap gap-2">
								{recentSearches.map((term) => (
									<View
										key={term}
										className="flex-row items-center border-2 border-border bg-card">
										<Pressable
											onPress={() =>
												handleQueryChange(term)
											}
											className="min-h-9 justify-center px-3 py-1.5 active:bg-neo-green">
											<Text className="font-mono text-xs text-foreground">
												{term}
											</Text>
										</Pressable>
										<Pressable
											accessibilityRole="button"
											accessibilityLabel={`Remove ${term} from recent searches`}
											onPress={() =>
												removeRecentSearch(term)
											}
											className="min-h-9 items-center justify-center border-l border-border px-2 active:bg-secondary">
											<X
												size={12}
												color={colors.foreground}
												strokeWidth={2.5}
											/>
										</Pressable>
									</View>
								))}
							</View>
						</View>
					) : null}

					<View className="border-2 border-border bg-surface p-4 shadow-neo-xs">
						<View className="mb-1.5 flex-row items-center gap-1.5">
							<Hash
								size={13}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
							<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
								TRENDING TAGS
							</Text>
						</View>
						<Text className="mb-3.5 font-mono text-xs leading-relaxed text-muted-foreground">
							Tap a trending hashtag or search by keyword, post
							title, or @handle.
						</Text>
						<View className="flex-row flex-wrap gap-2">
							{displayTrendingTags.map((item) => (
								<Pressable
									key={item.tag}
									accessibilityRole="button"
									onPress={() => handleQueryChange(item.tag)}
									className="min-h-9 flex-row items-center gap-2 border-2 border-border bg-card px-3 py-1.5 shadow-neo-xs hover:bg-surface active:translate-x-px active:translate-y-px active:shadow-none">
									<Text className="font-bold text-xs text-foreground uppercase">
										{item.tag}
									</Text>
									{item.count > 0 ? (
										<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
											{item.count}
										</Text>
									) : null}
								</Pressable>
							))}
						</View>
					</View>
				</ScrollView>
			) : !hasTabResults ? (
				<View className="flex-1 items-center justify-center p-6">
					<View className="w-full max-w-md items-center border-2 border-border bg-card p-6 shadow-neo">
						<View className="size-12 items-center justify-center border-2 border-border bg-surface">
							<Search
								size={22}
								color={colors.foreground}
								strokeWidth={2.2}
							/>
						</View>
						<Text className="mt-4 text-center font-display text-xl tracking-tight text-foreground uppercase">
							{hiddenByFilters
								? "FILTERED OUT"
								: activeTab === "posts"
									? `NO POSTS FOR "${query.trim()}"`
									: activeTab === "users"
										? `NO PEOPLE FOR "${query.trim()}"`
										: `NO RESULTS FOR "${query.trim()}"`}
						</Text>
						<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-muted-foreground">
							{hiddenByFilters
								? `${postResults.length} post${postResults.length === 1 ? "" : "s"} matched your query, but your active filters hid them.`
								: activeTab === "posts"
									? "No matching posts found in your guild or public feed."
									: activeTab === "users"
										? "No people found matching that name or @handle."
										: "Check your spelling or try searching a different keyword or #tag."}
						</Text>
						{hiddenByFilters ? (
							<NeoButton
								variant="primary"
								size="md"
								className="mt-5 h-11 w-full"
								onPress={clearPostFilters}>
								CLEAR FILTERS
							</NeoButton>
						) : (
							<NeoButton
								variant="outline"
								size="md"
								className="mt-5 h-11 w-full bg-surface"
								onPress={handleClear}>
								CLEAR SEARCH
							</NeoButton>
						)}
					</View>
				</View>
			) : (
				<View className="flex-1">
					<FlashList
						data={searchRows}
						keyExtractor={keyExtractor}
						getItemType={(item) => item.type}
						maintainVisibleContentPosition={{ disabled: true }}
						renderItem={renderItem}
						contentContainerStyle={{
							padding: 16,
							paddingBottom: Math.max(insets.bottom, 10) + 92,
						}}
						showsVerticalScrollIndicator={false}
						keyboardShouldPersistTaps="handled"
					/>
				</View>
			)}
		</View>
	);
}
