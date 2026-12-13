import { useAuthStore } from "@auth/store";
import { formatRelativeTime } from "@lib/date";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	AlertTriangle,
	ArrowUpRight,
	CheckSquare,
	FileText,
	Flame,
	Globe,
	Lock,
	MessageSquare,
	PenSquare,
	RefreshCw,
	Search,
	Shield,
	Square,
	Trash2,
	X,
} from "lucide-react-native";
import { memo, useMemo, useState } from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";

import {
	MobileAlertSheet,
	MobileSheet,
	NeoBadge,
	NeoButton,
	NeoCard,
	NeoInput,
} from "@/components/ui";
import { canManagePost } from "@/features/auth/permissions";
import { DispatchComposerModal } from "@/features/dispatch/components/DispatchComposerModal";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import type { GuildId } from "@/features/guilds/types";
import { isPostEdited, normalizePostTags } from "@/features/posts/api";
import { PostComposerModal } from "@/features/posts/components/PostComposerModal";
import type { Post } from "@/features/posts/types";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

import {
	useBulkDeleteAdminPosts,
	useDeleteAdminPost,
	useInfiniteAdminPosts,
} from "../hooks/useAdmin";
import { useAdminViewMode } from "../hooks/useAdminViewMode";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import type {
	AdminPostContentFilter,
	AdminPostDateRangeFilter,
	AdminPostSortBy,
	AdminPostTypeFilter,
	AdminPostVisibilityFilter,
} from "../types";
import {
	pruneSelectionIds,
	selectAllIds,
	toggleSelectionId,
} from "../utils/bulk-selection";
import { AdminBulkBar } from "./AdminBulkBar";
import {
	AdminFilterChipRow,
	type AdminFilterOption,
} from "./AdminFilterChipRow";
import { AdminResponsiveGrid } from "./AdminResponsiveGrid";

const VISIBILITY_TABS: readonly AdminFilterOption<AdminPostVisibilityFilter>[] =
	[
		{ key: "all", label: "All Posts" },
		{ key: "public", label: "Public" },
		{ key: "house", label: "House-Only" },
	];

const HOUSE_OPTIONS: readonly AdminFilterOption<GuildId | "all">[] = [
	{ key: "all", label: "All" },
	{ key: "octagram", label: "Octagram" },
	{ key: "chameleon", label: "Chameleon" },
	{ key: "blue_jays", label: "Blue Jays" },
];

const POST_TYPE_OPTIONS: readonly AdminFilterOption<AdminPostTypeFilter>[] = [
	{ key: "all", label: "All" },
	{ key: "post", label: "Post" },
	{ key: "dispatch", label: "Dispatch" },
	{ key: "event", label: "Event" },
];

const CONTENT_OPTIONS: readonly AdminFilterOption<AdminPostContentFilter>[] = [
	{ key: "all", label: "All" },
	{ key: "image", label: "Has Image" },
	{ key: "code", label: "Has Code" },
	{ key: "edited", label: "Edited" },
];

const DATE_RANGE_OPTIONS: readonly AdminFilterOption<AdminPostDateRangeFilter>[] =
	[
		{ key: "all", label: "All Time" },
		{ key: "24h", label: "24h" },
		{ key: "7d", label: "7d" },
		{ key: "30d", label: "30d" },
	];

const SORT_OPTIONS: readonly AdminFilterOption<AdminPostSortBy>[] = [
	{ key: "newest", label: "Newest" },
	{ key: "oldest", label: "Oldest" },
	{ key: "most_upvoted", label: "Most Upvoted" },
	{ key: "most_discussed", label: "Most Discussed" },
];

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

function getErrorMessage(error: unknown, fallback: string): string {
	if (error instanceof Error && error.message.trim()) {
		return error.message.trim();
	}
	return fallback;
}

export const AdminPostDirectory = memo(function AdminPostDirectory() {
	const colors = useThemeColors();
	const queryClient = useQueryClient();
	const { isDesktopWeb } = useResponsiveLayout();
	const { viewMode } = useAdminViewMode();
	const profile = useAuthStore((state) => state.profile);
	const userId = profile?.id ?? null;
	const userRole = profile?.role ?? null;
	const userGuild = profile?.guild ?? null;
	const isHouseMod = userRole === "house_mod";

	const [search, setSearch] = useState("");
	const debouncedSearch = useDebouncedValue(search, 250);
	const [visibilityFilter, setVisibilityFilter] =
		useState<AdminPostVisibilityFilter>("all");
	const [houseFilter, setHouseFilter] = useState<GuildId | "all">("all");
	const [postTypeFilter, setPostTypeFilter] =
		useState<AdminPostTypeFilter>("all");
	const [contentFilter, setContentFilter] =
		useState<AdminPostContentFilter>("all");
	const [dateRangeFilter, setDateRangeFilter] =
		useState<AdminPostDateRangeFilter>("all");
	const [sortBy, setSortBy] = useState<AdminPostSortBy>("newest");

	const [bulkMode, setBulkMode] = useState(false);
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
	const [bulkNote, setBulkNote] = useState("");

	const {
		data,
		isLoading,
		isError,
		error,
		refetch,
		isFetching,
		hasNextPage,
		fetchNextPage,
		isFetchingNextPage,
	} = useInfiniteAdminPosts({
		search: debouncedSearch,
		visibilityFilter,
		houseFilter: isHouseMod ? (userGuild ?? "all") : houseFilter,
		postTypeFilter,
		contentFilter,
		dateRangeFilter,
		sortBy,
		callerRole: userRole,
		callerGuild: userGuild,
	});

	const deletePostMutation = useDeleteAdminPost();
	const bulkDeletePostsMutation = useBulkDeleteAdminPosts();

	const [editingPost, setEditingPost] = useState<Post | null>(null);
	const [deletingPost, setDeletingPost] = useState<Post | null>(null);

	const posts = useMemo(() => {
		const flat = data?.pages.flatMap((page) => page) ?? [];
		const seen = new Set<string>();
		return flat.filter((post) => {
			if (seen.has(post.id)) return false;
			seen.add(post.id);
			return true;
		});
	}, [data]);

	const manageablePosts = useMemo(
		() =>
			posts.filter((post) =>
				canManagePost(post, userId, userRole, userGuild),
			),
		[posts, userId, userRole, userGuild],
	);

	const manageablePostIds = useMemo(
		() => manageablePosts.map((post) => post.id),
		[manageablePosts],
	);

	const effectiveSelectedIds = useMemo(
		() =>
			isLoading
				? selectedIds
				: pruneSelectionIds(selectedIds, manageablePostIds),
		[isLoading, selectedIds, manageablePostIds],
	);

	const selectedIdSet = useMemo(
		() => new Set(effectiveSelectedIds),
		[effectiveSelectedIds],
	);

	const selectedPosts = useMemo(
		() => manageablePosts.filter((post) => selectedIdSet.has(post.id)),
		[manageablePosts, selectedIdSet],
	);

	const handleToggleBulkMode = () => {
		triggerHaptic();
		if (bulkMode) {
			setBulkMode(false);
			setSelectedIds([]);
			return;
		}
		setSelectedIds([]);
		setBulkMode(true);
	};

	const handleToggleSelectPost = (post: Post) => {
		if (!canManagePost(post, userId, userRole, userGuild)) return;
		triggerHaptic();
		setSelectedIds((prev) =>
			toggleSelectionId(
				pruneSelectionIds(prev, manageablePostIds),
				post.id,
			),
		);
	};

	const handleSelectAll = () => {
		triggerHaptic();
		setSelectedIds(selectAllIds(manageablePostIds));
	};

	const handleClearSelection = () => {
		triggerHaptic();
		setSelectedIds([]);
	};

	const handleConfirmDelete = async () => {
		if (!deletingPost) return;
		triggerHaptic();
		try {
			await deletePostMutation.mutateAsync(deletingPost.id);
			toast.success("Post permanently deleted.", "Post deleted");
			setDeletingPost(null);
		} catch (deleteError) {
			toast.error(
				getErrorMessage(deleteError, "Failed to delete post."),
				"Delete failed",
			);
		}
	};

	const handleConfirmBulkDelete = async () => {
		if (selectedPosts.length === 0) return;
		triggerHaptic();
		try {
			const result = await bulkDeletePostsMutation.mutateAsync({
				posts: selectedPosts.map((post) => ({
					id: post.id,
					author_id: post.author_id,
					guild: post.guild,
				})),
				moderatorNote: bulkNote.trim() || undefined,
			});
			toast.success(
				`Permanently deleted ${result.deletedCount} post${
					result.deletedCount === 1 ? "" : "s"
				}.`,
				"Bulk delete complete",
			);
			setBulkConfirmOpen(false);
			setBulkNote("");
			setSelectedIds([]);
			setBulkMode(false);
		} catch (bulkError) {
			toast.error(
				getErrorMessage(bulkError, "Failed to delete selected posts."),
				"Bulk delete failed",
			);
		}
	};

	const hasActiveFilters = Boolean(
		search.trim() ||
		visibilityFilter !== "all" ||
		(!isHouseMod && houseFilter !== "all") ||
		postTypeFilter !== "all" ||
		contentFilter !== "all" ||
		dateRangeFilter !== "all" ||
		sortBy !== "newest",
	);

	const handleResetFilters = () => {
		triggerHaptic();
		setSearch("");
		setVisibilityFilter("all");
		setHouseFilter("all");
		setPostTypeFilter("all");
		setContentFilter("all");
		setDateRangeFilter("all");
		setSortBy("newest");
	};

	const isRefreshing = isFetching && !isFetchingNextPage;

	return (
		<View className="gap-4">
			{/* Guild Scoping Notification for House Mods */}
			{isHouseMod && userGuild ? (
				<View className="bg-card shadow-neo-xs">
					<View className="flex-row items-center gap-2 overflow-hidden border-2 border-border bg-neo-yellow/20 p-3">
						<Shield
							size={16}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
						<Text className="flex-1 font-bold text-xs text-foreground uppercase">
							SCOPED TO HOUSE{" "}
							{userGuild.replace(/_/g, " ").toUpperCase()}{" "}
							DISPATCHES &amp; POSTS
						</Text>
					</View>
				</View>
			) : null}

			<NeoInput
				value={search}
				onChangeText={setSearch}
				placeholder="Search posts by title, author, or #tag..."
				returnKeyType="search"
				autoCapitalize="none"
				autoCorrect={false}
				startContent={
					<Search
						size={15}
						color={colors.foreground}
						strokeWidth={2.5}
					/>
				}
				endContent={
					search.length > 0 ? (
						<Pressable
							onPress={() => {
								triggerHaptic();
								setSearch("");
							}}
							hitSlop={8}
							accessibilityRole="button"
							accessibilityLabel="Clear search query">
							<X
								size={15}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
					) : undefined
				}
			/>

			<View className="flex-row items-center justify-between gap-2">
				<ScrollView
					horizontal
					showsHorizontalScrollIndicator={false}
					contentContainerStyle={{ gap: 6 }}
					className="flex-1">
					{VISIBILITY_TABS.map((tab) => {
						const isActive = visibilityFilter === tab.key;
						return (
							<NeoButton
								key={tab.key}
								size="sm"
								variant={isActive ? "primary" : "outline"}
								onPress={() => {
									triggerHaptic();
									setVisibilityFilter(tab.key);
								}}>
								{tab.label}
							</NeoButton>
						);
					})}
				</ScrollView>

				<View className="flex-row items-center gap-1.5">
					<NeoButton
						size="sm"
						variant={bulkMode ? "primary" : "outline"}
						onPress={handleToggleBulkMode}
						accessibilityLabel={
							bulkMode
								? "Exit bulk post mode"
								: "Enable bulk post mode"
						}
						accessibilityState={{ selected: bulkMode }}
						startContent={
							<CheckSquare
								size={14}
								color={
									bulkMode
										? colors.primaryForeground
										: colors.foreground
								}
								strokeWidth={2.5}
							/>
						}>
						Bulk
					</NeoButton>

					<NeoButton
						size="sm"
						variant="outline"
						className="size-9 px-0"
						accessibilityLabel="Refresh posts list"
						loading={isRefreshing}
						onPress={() => {
							triggerHaptic();
							void refetch();
						}}
						startContent={
							<RefreshCw
								size={14}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						}
					/>
				</View>
			</View>

			{/* Post Filter & Sort Matrix */}
			<View className="bg-card shadow-neo">
				<View className="overflow-hidden border-2 border-border bg-card">
					{!isHouseMod ? (
						<AdminFilterChipRow
							label="House"
							options={HOUSE_OPTIONS}
							value={houseFilter}
							onSelect={setHouseFilter}
							isFirst
						/>
					) : null}
					<AdminFilterChipRow
						label="Type"
						options={POST_TYPE_OPTIONS}
						value={postTypeFilter}
						onSelect={setPostTypeFilter}
						isFirst={isHouseMod}
					/>
					<AdminFilterChipRow
						label="Content"
						options={CONTENT_OPTIONS}
						value={contentFilter}
						onSelect={setContentFilter}
					/>
					<AdminFilterChipRow
						label="Window"
						options={DATE_RANGE_OPTIONS}
						value={dateRangeFilter}
						onSelect={setDateRangeFilter}
					/>
					<AdminFilterChipRow
						label="Sort"
						options={SORT_OPTIONS}
						value={sortBy}
						onSelect={setSortBy}
					/>
				</View>
			</View>

			{hasActiveFilters ? (
				<View className="flex-row items-center justify-between border-2 border-border bg-surface px-3 py-2">
					<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase">
						{posts.length} MATCHING POST
						{posts.length === 1 ? "" : "S"}
					</Text>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Reset post filters"
						onPress={handleResetFilters}
						className="border border-border bg-card px-2.5 py-1 active:bg-secondary">
						<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
							RESET FILTERS
						</Text>
					</Pressable>
				</View>
			) : null}

			{/* Bulk Action Bar */}
			{bulkMode ? (
				<AdminBulkBar
					title="BULK POST MODE"
					summaryText={`${effectiveSelectedIds.length} SELECTED · ${manageablePosts.length} MANAGEABLE`}
					selectedCount={effectiveSelectedIds.length}
					selectableCount={manageablePosts.length}
					isBusy={bulkDeletePostsMutation.isPending}
					onSelectAll={handleSelectAll}
					onClear={handleClearSelection}
					actions={
						<NeoButton
							size="sm"
							variant="destructive"
							className="flex-1"
							disabled={
								effectiveSelectedIds.length === 0 ||
								bulkDeletePostsMutation.isPending
							}
							textClassName="font-bold"
							startContent={
								<Trash2
									size={14}
									color={colors.destructiveForeground}
									strokeWidth={2.4}
								/>
							}
							onPress={() => {
								triggerHaptic();
								setBulkConfirmOpen(true);
							}}>
							{`DELETE SELECTED (${effectiveSelectedIds.length})`}
						</NeoButton>
					}
				/>
			) : null}

			{isLoading ? (
				<View className="gap-3">
					{[1, 2, 3].map((i) => (
						<View
							key={i}
							className="h-32 animate-pulse rounded-none border-2 border-border bg-card p-4 shadow-neo-sm"
						/>
					))}
				</View>
			) : isError ? (
				<View className="bg-card shadow-neo">
					<View className="items-center gap-3 overflow-hidden border-2 border-destructive bg-card p-6">
						<AlertTriangle
							size={30}
							color={colors.destructive}
							strokeWidth={2.4}
						/>
						<Text className="font-display text-base text-foreground uppercase">
							POSTS LOAD FAILED
						</Text>
						<Text className="text-center font-mono text-xs text-muted-foreground">
							{getErrorMessage(
								error,
								"Could not load admin posts.",
							)}
						</Text>
						<NeoButton
							size="sm"
							variant="outline"
							startContent={
								<RefreshCw
									size={13}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
							}
							onPress={() => {
								triggerHaptic();
								void refetch();
							}}>
							RETRY
						</NeoButton>
					</View>
				</View>
			) : posts.length === 0 ? (
				<NeoCard className="items-center justify-center border-dashed border-border bg-card py-12 text-center">
					<FileText
						size={32}
						color={colors.foreground}
						strokeWidth={2.5}
					/>
					<Text className="mt-3 font-display text-base tracking-tight text-foreground uppercase">
						No Posts Found
					</Text>
					<Text className="mt-1 text-center font-mono text-xs text-muted-foreground">
						Try adjusting your search keywords, house, or visibility
						filters.
					</Text>
				</NeoCard>
			) : (
				<View className="gap-3">
					<AdminResponsiveGrid>
						{posts.map((post, idx) => {
							const score =
								(post.upvotes_count || 0) -
								(post.downvotes_count || 0);
							const edited = isPostEdited(post);
							const tags = normalizePostTags(post.tags);
							const authorName =
								post.author?.display_name ||
								post.author?.username ||
								"Member";
							const canManage = canManagePost(
								post,
								userId,
								userRole,
								userGuild,
							);
							const isSelectableInBulk = bulkMode && canManage;
							const isSelected =
								isSelectableInBulk &&
								selectedIdSet.has(post.id);

							if (viewMode === "list") {
								return (
									<View
										key={post.id}
										className={`gap-2.5 px-4 py-3 ${
											isSelected
												? "bg-neo-yellow/25"
												: "bg-card"
										} ${
											idx < posts.length - 1
												? "border-b-2 border-border"
												: ""
										} ${
											isDesktopWeb
												? "flex-row items-center justify-between gap-4"
												: ""
										}`}>
										<View className="min-w-0 flex-1 flex-row items-center gap-3">
											{isSelectableInBulk ? (
												<Pressable
													onPress={() =>
														handleToggleSelectPost(
															post,
														)
													}
													disabled={
														bulkDeletePostsMutation.isPending
													}
													hitSlop={8}
													accessibilityRole="checkbox"
													accessibilityState={{
														checked: isSelected,
													}}
													className="items-center justify-center active:opacity-75">
													{isSelected ? (
														<CheckSquare
															size={18}
															color={
																colors.foreground
															}
															strokeWidth={2.5}
														/>
													) : (
														<Square
															size={18}
															color={
																colors.foreground
															}
															strokeWidth={2.5}
														/>
													)}
												</Pressable>
											) : null}

											<View className="min-w-0 flex-1">
												<View className="flex-row flex-wrap items-center gap-1.5">
													{post.visibility ===
													"house" ? (
														<NeoBadge
															variant="default"
															size="sm">
															HOUSE
														</NeoBadge>
													) : (
														<NeoBadge
															variant="outline"
															size="sm">
															PUBLIC
														</NeoBadge>
													)}
													{post.guild ? (
														<GuildBadge
															guildId={post.guild}
															size="sm"
														/>
													) : null}
													<Text
														numberOfLines={1}
														className="min-w-0 flex-1 font-display text-sm tracking-tight text-foreground uppercase">
														{post.title}
													</Text>
												</View>
												<View className="mt-1 flex-row flex-wrap items-center gap-3">
													<Text className="font-mono text-xs text-muted-foreground">
														@
														{post.author
															?.username ||
															"member"}{" "}
														·{" "}
														{formatRelativeTime(
															post.created_at,
														)}
														{edited
															? " · EDITED"
															: ""}
													</Text>
													<View className="flex-row items-center gap-1">
														<Flame
															size={11}
															color={
																colors.destructive
															}
															strokeWidth={2.3}
														/>
														<Text className="font-bold text-2xs text-foreground tabular-nums">
															{score}
														</Text>
													</View>
													<View className="flex-row items-center gap-1">
														<MessageSquare
															size={11}
															color={
																colors.foreground
															}
															strokeWidth={2.2}
														/>
														<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
															{
																post.comments_count
															}
														</Text>
													</View>
												</View>
											</View>
										</View>

										<View className="flex-row flex-wrap items-center gap-1.5">
											<NeoButton
												size="sm"
												variant="outline"
												onPress={() =>
													router.push(
														`/post/${post.id}` as any,
													)
												}>
												Open
											</NeoButton>
											{canManage ? (
												<>
													<NeoButton
														size="sm"
														variant="outline"
														onPress={() =>
															setEditingPost(post)
														}>
														Edit
													</NeoButton>
													<NeoButton
														size="sm"
														variant="destructive"
														textClassName="font-bold"
														onPress={() =>
															setDeletingPost(
																post,
															)
														}>
														Delete
													</NeoButton>
												</>
											) : null}
										</View>
									</View>
								);
							}

							return (
								<View
									key={post.id}
									className={`min-w-0 justify-between overflow-hidden border-2 border-border bg-card ${
										isSelected
											? "shadow-neo"
											: "shadow-neo-sm"
									}`}>
									<View className="flex-1">
										{/* Top Scope & Timestamp Strip */}
										<View
											className={`flex-row items-center justify-between gap-2 border-b-2 border-border px-3.5 py-2 ${
												isSelected
													? "bg-neo-yellow/35"
													: "bg-surface"
											}`}>
											<View className="flex-row items-center gap-1.5">
												{isSelectableInBulk ? (
													<Pressable
														onPress={() =>
															handleToggleSelectPost(
																post,
															)
														}
														disabled={
															bulkDeletePostsMutation.isPending
														}
														hitSlop={8}
														accessibilityRole="checkbox"
														accessibilityState={{
															checked: isSelected,
														}}
														accessibilityLabel={
															isSelected
																? `Deselect post ${post.title}`
																: `Select post ${post.title}`
														}
														className="mr-0.5 cursor-pointer items-center justify-center active:opacity-75">
														{isSelected ? (
															<CheckSquare
																size={18}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.5
																}
															/>
														) : (
															<Square
																size={18}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.5
																}
															/>
														)}
													</Pressable>
												) : null}

												{post.visibility === "house" ? (
													<NeoBadge
														variant="default"
														size="sm"
														className="border-2 border-border bg-card"
														textClassName="text-foreground"
														startContent={
															<Shield
																size={10}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.5
																}
															/>
														}>
														HOUSE
													</NeoBadge>
												) : (
													<NeoBadge
														variant="outline"
														size="sm"
														startContent={
															<Globe
																size={10}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.5
																}
															/>
														}>
														PUBLIC
													</NeoBadge>
												)}

												{post.guild ? (
													<GuildBadge
														guildId={post.guild}
														size="sm"
													/>
												) : null}
											</View>

											<View className="flex-row items-center gap-1.5">
												{edited ? (
													<Text className="font-mono text-3xs tracking-wider text-muted-foreground uppercase">
														EDITED ·
													</Text>
												) : null}
												<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
													{formatRelativeTime(
														post.created_at,
													)}
												</Text>
											</View>
										</View>

										{/* Author & Editorial Content */}
										<View className="flex-1 px-4 py-3.5">
											<Pressable
												onPress={() => {
													if (isSelectableInBulk) {
														handleToggleSelectPost(
															post,
														);
														return;
													}
													if (post.author?.username) {
														if (
															userId &&
															post.author_id ===
																userId
														) {
															router.push(
																"/(tabs)/profile",
															);
														} else {
															router.push(
																`/u/${post.author.username}` as any,
															);
														}
													}
												}}
												className="mb-2.5 cursor-pointer flex-row items-center gap-2 self-start active:opacity-75">
												<View className="size-7 shrink-0 items-center justify-center overflow-hidden border border-border bg-primary">
													{post.author?.avatar_url &&
													post.author.avatar_url.startsWith(
														"http",
													) ? (
														<ExpoImage
															source={{
																uri: post.author
																	.avatar_url,
															}}
															style={{
																width: "100%",
																height: "100%",
															}}
															contentFit="cover"
														/>
													) : (
														<Text className="font-bold text-3xs text-primary-foreground">
															{authorName
																.slice(0, 2)
																.toUpperCase()}
														</Text>
													)}
												</View>
												<Text
													numberOfLines={1}
													className="font-bold text-xs text-foreground">
													{authorName}
												</Text>
												<Text
													numberOfLines={1}
													className="font-mono text-2xs text-muted-foreground">
													@
													{post.author?.username ||
														"member"}
												</Text>
											</Pressable>

											<Pressable
												onPress={() => {
													if (isSelectableInBulk) {
														handleToggleSelectPost(
															post,
														);
														return;
													}
													router.push(
														`/post/${post.id}` as any,
													);
												}}
												className="cursor-pointer active:opacity-80">
												<Text
													numberOfLines={2}
													className="font-display text-base leading-snug tracking-tight text-foreground uppercase">
													{post.title}
												</Text>
												<Text
													numberOfLines={3}
													className="mt-1.5 font-sans text-xs leading-relaxed text-muted-foreground">
													{post.content}
												</Text>
											</Pressable>

											{tags.length > 0 ? (
												<View className="mt-3 flex-row flex-wrap items-center gap-1">
													{tags
														.slice(0, 4)
														.map((tag) => (
															<View
																key={tag}
																className="border border-border bg-surface px-1.5 py-0.5">
																<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
																	{tag}
																</Text>
															</View>
														))}
												</View>
											) : null}
										</View>
									</View>

									{/* Docked Telemetry & Action Footer */}
									<View className="flex-row flex-wrap items-center justify-between gap-2 border-t-2 border-border bg-surface px-3.5 py-2.5">
										<View className="flex-row items-center gap-3">
											<View className="flex-row items-center gap-1">
												<Flame
													size={13}
													color={colors.destructive}
													strokeWidth={2.3}
												/>
												<Text className="font-bold text-xs text-foreground tabular-nums">
													{score}
												</Text>
											</View>
											<View className="flex-row items-center gap-1">
												<MessageSquare
													size={13}
													color={colors.foreground}
													strokeWidth={2.2}
												/>
												<Text className="font-mono text-xs text-muted-foreground tabular-nums">
													{post.comments_count}
												</Text>
											</View>
										</View>

										<View className="flex-row flex-wrap items-center gap-1.5">
											<NeoButton
												size="sm"
												variant="outline"
												accessibilityLabel="Open post"
												startContent={
													<ArrowUpRight
														size={12}
														color={
															colors.foreground
														}
														strokeWidth={2.4}
													/>
												}
												onPress={() =>
													router.push(
														`/post/${post.id}` as any,
													)
												}>
												Open
											</NeoButton>
											{canManage ? (
												<>
													<NeoButton
														size="sm"
														variant="outline"
														accessibilityLabel="Edit post"
														startContent={
															<PenSquare
																size={12}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.4
																}
															/>
														}
														onPress={() =>
															setEditingPost(post)
														}>
														Edit
													</NeoButton>
													<NeoButton
														size="sm"
														variant="destructive"
														accessibilityLabel="Delete post"
														startContent={
															<Trash2
																size={12}
																color={
																	colors.destructiveForeground
																}
																strokeWidth={
																	2.4
																}
															/>
														}
														textClassName="font-bold"
														onPress={() =>
															setDeletingPost(
																post,
															)
														}>
														Delete
													</NeoButton>
												</>
											) : null}
										</View>
									</View>
								</View>
							);
						})}
					</AdminResponsiveGrid>

					{hasNextPage ? (
						<NeoButton
							size="md"
							variant="outline"
							className="w-full"
							loading={isFetchingNextPage}
							disabled={isFetchingNextPage}
							onPress={() => {
								triggerHaptic();
								void fetchNextPage();
							}}>
							LOAD MORE
						</NeoButton>
					) : null}
				</View>
			)}

			{editingPost?.post_type === "dispatch" ? (
				<DispatchComposerModal
					open={Boolean(editingPost)}
					onOpenChange={(open) => {
						if (!open) setEditingPost(null);
					}}
					editingPost={editingPost}
					onPostUpdated={() => {
						setEditingPost(null);
						void queryClient.invalidateQueries({
							queryKey: ["admin"],
						});
					}}
				/>
			) : (
				<PostComposerModal
					open={Boolean(editingPost)}
					onOpenChange={(open) => {
						if (!open) setEditingPost(null);
					}}
					editingPost={editingPost}
					onPostUpdated={() => {
						setEditingPost(null);
						void queryClient.invalidateQueries({
							queryKey: ["admin"],
						});
					}}
				/>
			)}

			<MobileAlertSheet
				open={Boolean(deletingPost)}
				onOpenChange={(open) => {
					if (!open && !deletePostMutation.isPending) {
						setDeletingPost(null);
					}
				}}
				title="Delete Post"
				type="error"
				description={`Are you sure you want to permanently delete "${deletingPost?.title || "this post"}" by @${deletingPost?.author?.username || "member"}?`}
				actions={[
					{
						label: "Delete Permanently",
						onPress: handleConfirmDelete,
						variant: "destructive",
						loading: deletePostMutation.isPending,
					},
					{
						label: "Cancel",
						onPress: () => setDeletingPost(null),
						variant: "outline",
					},
				]}
			/>

			{/* Bulk Delete Confirmation Sheet */}
			<MobileSheet
				open={bulkConfirmOpen}
				onOpenChange={(open) => {
					if (!open && !bulkDeletePostsMutation.isPending) {
						setBulkConfirmOpen(false);
					}
				}}
				size="full"
				title="BULK DELETE POSTS"
				subtitle={`${selectedPosts.length} POST${
					selectedPosts.length === 1 ? "" : "S"
				} SELECTED`}>
				<MobileSheet.Body
					keyboardShouldPersistTaps="handled"
					contentContainerStyle={{ paddingBottom: 16 }}>
					<View className="gap-4 pt-1">
						<View className="bg-card shadow-neo-xs">
							<View className="gap-1.5 overflow-hidden border-2 border-destructive bg-destructive/10 p-3">
								<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
									PERMANENT DELETION WARNING
								</Text>
								<Text className="font-mono text-xs leading-relaxed text-foreground">
									This will permanently delete{" "}
									{selectedPosts.length} selected post
									{selectedPosts.length === 1 ? "" : "s"} and
									record each removal in the moderation audit
									log. This action cannot be undone.
								</Text>
							</View>
						</View>

						{/* Internal Audit Note — Staff Only */}
						<View className="bg-card shadow-neo-sm">
							<View className="overflow-hidden border-2 border-border bg-card p-3">
								<View className="mb-2 flex-row items-center justify-between gap-2">
									<View className="flex-1 flex-row items-center gap-1.5">
										<Lock
											size={14}
											color={colors.foreground}
											strokeWidth={2.5}
										/>
										<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
											INTERNAL MOD NOTE — STAFF ONLY
										</Text>
									</View>
									<View className="border border-border bg-neo-yellow px-1.5 py-0.5">
										<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
											PRIVATE
										</Text>
									</View>
								</View>

								<TextInput
									value={bulkNote}
									onChangeText={setBulkNote}
									placeholder="Add internal audit context for this bulk deletion (optional)..."
									placeholderTextColor={colors.placeholder}
									multiline
									maxLength={1000}
									editable={
										!bulkDeletePostsMutation.isPending
									}
									accessibilityLabel="Internal moderator note, staff only"
									style={{
										minHeight: 84,
										textAlignVertical: "top",
									}}
									className="border-2 border-border bg-surface p-3 font-mono text-xs leading-relaxed text-foreground"
								/>

								<Text className="mt-1.5 font-mono text-2xs text-muted-foreground">
									Never sent to post authors. Visible only to
									moderation staff in the audit log.
								</Text>
							</View>
						</View>
					</View>
				</MobileSheet.Body>

				<MobileSheet.Footer className="pt-3 pb-2">
					<View className="flex-row gap-2">
						<NeoButton
							variant="outline"
							disabled={bulkDeletePostsMutation.isPending}
							onPress={() => setBulkConfirmOpen(false)}>
							CANCEL
						</NeoButton>
						<NeoButton
							variant="destructive"
							className="flex-1"
							loading={bulkDeletePostsMutation.isPending}
							disabled={
								bulkDeletePostsMutation.isPending ||
								selectedPosts.length === 0
							}
							textClassName="font-bold"
							startContent={
								<Trash2
									size={15}
									color={colors.destructiveForeground}
									strokeWidth={2.5}
								/>
							}
							onPress={() => void handleConfirmBulkDelete()}>
							{`DELETE ${selectedPosts.length} POST${
								selectedPosts.length === 1 ? "" : "S"
							}`}
						</NeoButton>
					</View>
				</MobileSheet.Footer>
			</MobileSheet>
		</View>
	);
});
