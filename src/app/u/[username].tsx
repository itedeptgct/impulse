import { fetchProfileByUsername, fetchUserVerification } from "@auth/api";
import { EditProfileModal } from "@auth/components/EditProfileModal";
import { ProfileBannerCover } from "@auth/components/ProfileBannerCover";
import { ProfileSocialLinks } from "@auth/components/ProfileSocialLinks";
import { UserRoleBadge } from "@auth/components/UserRoleBadge";
import { useAuthStore } from "@auth/store";
import type { Profile } from "@auth/types";
import { formatAcademicLabel } from "@auth/utils/academic";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import {
	ArrowLeft,
	Ban,
	BookOpen,
	Calendar,
	CheckCircle2,
	Flame,
	MessageCircle,
	MoreHorizontal,
	PenSquare,
	ShieldAlert,
	UserCheck,
	UserPlus,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	RefreshControl,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MobileAlertSheet, MobileSheet, NeoButton } from "@/components/ui";
import { getGuildInfo } from "@/features/guilds/constants";
import { getOrCreateDirectConversation } from "@/features/messages/api";
import { fetchUserPosts, votePost } from "@/features/posts/api";
import { PostCard } from "@/features/posts/components/PostCard";
import { PostMediaLightboxModal } from "@/features/posts/components/PostMediaLightboxModal";
import type { Post } from "@/features/posts/types";
import { ActiveDot } from "@/features/presence";
import {
	fetchFollowCounts,
	fetchUserRelationship,
	type FollowCounts,
	FollowListModal,
	type FollowListTab,
	type UserRelationship,
	useSocialStore,
} from "@/features/social";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

export default function UserProfileScreen() {
	const insets = useSafeAreaInsets();
	const { isWideViewport } = useResponsiveLayout();
	const colors = useThemeColors();
	const { username } = useLocalSearchParams<{ username: string }>();
	const currentUser = useAuthStore((state) => state.user);
	const currentProfile = useAuthStore((state) => state.profile);

	const [targetProfile, setTargetProfile] = useState<Profile | null>(null);
	const [verificationStatus, setVerificationStatus] = useState<
		"pending" | "approved" | "rejected" | null
	>(null);
	const [posts, setPosts] = useState<Post[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [isEditModalOpen, setIsEditModalOpen] = useState(false);
	const [isAvatarLightboxOpen, setIsAvatarLightboxOpen] = useState(false);
	const [isBannerLightboxOpen, setIsBannerLightboxOpen] = useState(false);
	const [hasMore, setHasMore] = useState(true);
	const [isLoadingMore, setIsLoadingMore] = useState(false);
	const [nextOffset, setNextOffset] = useState<number | null>(null);
	const [followCounts, setFollowCounts] = useState<FollowCounts>({
		followersCount: 0,
		followingCount: 0,
	});
	const [relationship, setRelationship] = useState<UserRelationship>({
		isFollowing: false,
		isFollowedBy: false,
		isBlockedByMe: false,
		isBlockingMe: false,
	});
	const [isFollowPending, setIsFollowPending] = useState(false);
	const [isMessagePending, setIsMessagePending] = useState(false);
	const [isBlockPending, setIsBlockPending] = useState(false);
	const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
	const [isBlockConfirmOpen, setIsBlockConfirmOpen] = useState(false);
	const [isFollowListOpen, setIsFollowListOpen] = useState(false);
	const [followListTab, setFollowListTab] =
		useState<FollowListTab>("followers");

	const socialLoadedUserId = useSocialStore((s) => s.loadedUserId);
	const followingIds = useSocialStore((s) => s.followingIds);
	const blockedIds = useSocialStore((s) => s.blockedIds);
	const blockedByIds = useSocialStore((s) => s.blockedByIds);
	const followAction = useSocialStore((s) => s.follow);
	const unfollowAction = useSocialStore((s) => s.unfollow);
	const blockAction = useSocialStore((s) => s.block);
	const unblockAction = useSocialStore((s) => s.unblock);

	const currentUserId = currentUser?.id;
	const currentUsername = currentProfile?.username;
	const currentGuild = currentProfile?.guild;
	const currentRole = currentProfile?.role;
	const targetProfileId = targetProfile?.id;
	const targetProfileGuild = targetProfile?.guild;

	const refreshFollowCounts = useCallback(async () => {
		if (!targetProfileId) return;
		try {
			const counts = await fetchFollowCounts(targetProfileId);
			setFollowCounts(counts);
		} catch {
			// Ignore transient failures
		}
	}, [targetProfileId]);

	const loadData = useCallback(async () => {
		if (!username) return;
		try {
			const prof = await fetchProfileByUsername(username);
			setTargetProfile(prof);
			if (prof?.id) {
				const isSelf = Boolean(
					(currentUserId && prof.id === currentUserId) ||
					(currentUsername &&
						currentUsername.toLowerCase() ===
							username.toLowerCase()),
				);
				const viewerId = isSelf ? prof.id : currentUserId;
				const viewerGuild = isSelf
					? (currentGuild ?? prof.guild)
					: currentGuild;
				const isAdmin = currentRole === "admin";

				const [userPostsResult, verification, counts, rel] =
					await Promise.all([
						fetchUserPosts(
							prof.id,
							viewerId,
							viewerGuild,
							isAdmin,
							20,
							0,
						),
						fetchUserVerification(prof.id),
						fetchFollowCounts(prof.id).catch(() => ({
							followersCount: 0,
							followingCount: 0,
						})),
						!isSelf && currentUserId
							? fetchUserRelationship(
									currentUserId,
									prof.id,
								).catch(() => ({
									isFollowing: false,
									isFollowedBy: false,
									isBlockedByMe: false,
									isBlockingMe: false,
								}))
							: Promise.resolve({
									isFollowing: false,
									isFollowedBy: false,
									isBlockedByMe: false,
									isBlockingMe: false,
								}),
					]);
				setPosts(
					userPostsResult.items.filter(
						(p) => p.post_type !== "dispatch",
					),
				);
				setHasMore(userPostsResult.hasMore);
				setNextOffset(userPostsResult.nextOffset);
				setVerificationStatus(verification?.status ?? null);
				setFollowCounts(counts);
				setRelationship(rel);
			} else {
				setPosts([]);
				setHasMore(false);
				setNextOffset(null);
				setVerificationStatus(null);
				setFollowCounts({ followersCount: 0, followingCount: 0 });
				setRelationship({
					isFollowing: false,
					isFollowedBy: false,
					isBlockedByMe: false,
					isBlockingMe: false,
				});
			}
		} finally {
			setIsLoading(false);
			setIsRefreshing(false);
		}
	}, [username, currentUserId, currentUsername, currentGuild, currentRole]);

	const loadMore = useCallback(async () => {
		if (
			!targetProfileId ||
			isLoading ||
			isLoadingMore ||
			isRefreshing ||
			!hasMore ||
			nextOffset === null
		) {
			return;
		}

		setIsLoadingMore(true);
		try {
			const isSelf = Boolean(
				(currentUserId && targetProfileId === currentUserId) ||
				(currentUsername &&
					currentUsername.toLowerCase() === username.toLowerCase()),
			);
			const viewerId = isSelf ? targetProfileId : currentUserId;
			const viewerGuild = isSelf
				? (currentGuild ?? targetProfileGuild)
				: currentGuild;
			const isAdmin = currentRole === "admin";

			const result = await fetchUserPosts(
				targetProfileId,
				viewerId,
				viewerGuild,
				isAdmin,
				20,
				nextOffset,
			);
			setPosts((prev) => {
				const existingIds = new Set(prev.map((p) => p.id));
				const newUnique = result.items.filter(
					(p) => p.post_type !== "dispatch" && !existingIds.has(p.id),
				);
				return [...prev, ...newUnique];
			});
			setHasMore(result.hasMore);
			setNextOffset(result.nextOffset);
		} finally {
			setIsLoadingMore(false);
		}
	}, [
		targetProfileId,
		targetProfileGuild,
		username,
		currentUserId,
		currentUsername,
		currentGuild,
		currentRole,
		isLoading,
		isLoadingMore,
		isRefreshing,
		hasMore,
		nextOffset,
	]);

	useEffect(() => {
		if (!username) return;
		let cancelled = false;
		queueMicrotask(() => {
			if (!cancelled) void loadData();
		});
		return () => {
			cancelled = true;
		};
	}, [loadData, username]);

	const onRefresh = useCallback(() => {
		setIsRefreshing(true);
		void loadData();
	}, [loadData]);

	const patchPost = useCallback((postId: string, patch: Partial<Post>) => {
		setPosts((prev) =>
			prev.map((p) => (p.id === postId ? { ...p, ...patch } : p)),
		);
	}, []);

	const handleVote = useCallback(
		async (post: Post, targetVote: 1 | -1) => {
			const currentUserId = currentUser?.id;
			if (!currentUserId) return;
			const currentVote = post.user_vote || 0;
			const nextVote = currentVote === targetVote ? 0 : targetVote;

			let newUp = post.upvotes_count;
			let newDown = post.downvotes_count;

			if (currentVote === 1) newUp = Math.max(0, newUp - 1);
			if (currentVote === -1) newDown = Math.max(0, newDown - 1);

			if (nextVote === 1) newUp += 1;
			if (nextVote === -1) newDown += 1;

			patchPost(post.id, {
				upvotes_count: newUp,
				downvotes_count: newDown,
				user_vote: nextVote,
			});

			try {
				const res = await votePost(post.id, currentUserId, targetVote);
				patchPost(post.id, {
					upvotes_count: res.upvotes_count,
					downvotes_count: res.downvotes_count,
					user_vote: res.user_vote,
				});
				if (username) {
					void fetchProfileByUsername(username).then((updated) => {
						if (updated) setTargetProfile(updated);
					});
				}
			} catch {
				patchPost(post.id, {
					upvotes_count: post.upvotes_count,
					downvotes_count: post.downvotes_count,
					user_vote: currentVote,
				});
				toast.error("Failed to update vote. Please try again.");
			}
		},
		[currentUser?.id, patchPost, username],
	);

	const handleOpenComments = useCallback((post: Post) => {
		router.push(`/post/${post.id}?section=comments` as any);
	}, []);

	const handlePostUpdated = useCallback((updated: Post) => {
		setPosts((prev) =>
			prev.map((it) => (it.id === updated.id ? updated : it)),
		);
	}, []);

	const handlePostDeleted = useCallback((deletedId: string) => {
		setPosts((prev) => prev.filter((it) => it.id !== deletedId));
	}, []);

	const renderItem = useCallback(
		({ item }: { item: Post }) => (
			<View
				className={
					isWideViewport ? "mx-auto w-full max-w-3xl px-6" : "w-full"
				}>
				<PostCard
					post={item}
					onVote={handleVote}
					onOpenComments={handleOpenComments}
					onPostUpdated={handlePostUpdated}
					onPostDeleted={handlePostDeleted}
					fullBleed={!isWideViewport}
				/>
			</View>
		),
		[
			handleVote,
			handleOpenComments,
			handlePostUpdated,
			handlePostDeleted,
			isWideViewport,
		],
	);

	const isOwnProfile =
		currentUser?.id && targetProfile?.id
			? currentUser.id === targetProfile.id
			: currentProfile?.username?.toLowerCase() ===
				username?.toLowerCase();

	const displayName =
		targetProfile?.display_name ||
		targetProfile?.username ||
		username ||
		(targetProfile?.account_type === "instructor"
			? "Instructor"
			: "Member");

	const initials = displayName.slice(0, 2).toUpperCase();
	const memberSinceDate = targetProfile?.created_at
		? new Date(targetProfile.created_at).toLocaleDateString("en-US", {
				month: "short",
				year: "numeric",
			})
		: "Recent";
	const guildData = getGuildInfo(targetProfile?.guild);
	const academicLabel = formatAcademicLabel(targetProfile);

	const isSocialStoreReady = Boolean(
		currentUserId && socialLoadedUserId === currentUserId,
	);
	const isFollowing = targetProfileId
		? isSocialStoreReady
			? followingIds.includes(targetProfileId)
			: relationship.isFollowing
		: false;
	const isBlockedByMe = targetProfileId
		? isSocialStoreReady
			? blockedIds.includes(targetProfileId)
			: relationship.isBlockedByMe
		: false;
	const isBlockingMe = targetProfileId
		? relationship.isBlockingMe ||
			(isSocialStoreReady && blockedByIds.includes(targetProfileId))
		: false;
	const isAnyBlocked = !isOwnProfile && (isBlockedByMe || isBlockingMe);

	const handleToggleFollow = async () => {
		if (
			!currentUserId ||
			!targetProfileId ||
			isOwnProfile ||
			isFollowPending ||
			isAnyBlocked
		) {
			return;
		}
		setIsFollowPending(true);
		const prevCounts = followCounts;
		const nextFollowing = !isFollowing;
		setFollowCounts((prev) => ({
			...prev,
			followersCount: Math.max(
				0,
				prev.followersCount + (nextFollowing ? 1 : -1),
			),
		}));
		setRelationship((prev) => ({
			...prev,
			isFollowing: nextFollowing,
		}));
		try {
			if (nextFollowing) {
				await followAction(currentUserId, targetProfileId);
			} else {
				await unfollowAction(currentUserId, targetProfileId);
			}
			void refreshFollowCounts();
		} catch {
			setFollowCounts(prevCounts);
			setRelationship((prev) => ({
				...prev,
				isFollowing: !nextFollowing,
			}));
			toast.error(
				nextFollowing
					? "Failed to follow user."
					: "Failed to unfollow user.",
			);
		} finally {
			setIsFollowPending(false);
		}
	};

	const handleMessageUser = async () => {
		if (
			!currentUserId ||
			!targetProfileId ||
			isOwnProfile ||
			isMessagePending ||
			isAnyBlocked
		) {
			return;
		}
		setIsMessagePending(true);
		try {
			const conversationId =
				await getOrCreateDirectConversation(targetProfileId);
			router.push(`/messages/${conversationId}` as any);
		} catch (err: unknown) {
			const message =
				err instanceof Error
					? err.message
					: "Unable to open conversation with this user.";
			toast.error(message);
		} finally {
			setIsMessagePending(false);
		}
	};

	const handleConfirmBlock = async () => {
		if (!currentUserId || !targetProfileId || isBlockPending) return;
		setIsBlockPending(true);
		try {
			await blockAction(currentUserId, targetProfileId);
			setRelationship((prev) => ({
				...prev,
				isBlockedByMe: true,
				isFollowing: false,
				isFollowedBy: false,
			}));
			setIsBlockConfirmOpen(false);
			void refreshFollowCounts();
			toast.success(
				`Blocked @${targetProfile?.username || username}.`,
				"USER BLOCKED",
			);
		} catch {
			toast.error("Failed to block user. Please try again.");
		} finally {
			setIsBlockPending(false);
		}
	};

	const handleUnblock = async () => {
		if (!currentUserId || !targetProfileId || isBlockPending) return;
		setIsBlockPending(true);
		try {
			await unblockAction(currentUserId, targetProfileId);
			setRelationship((prev) => ({
				...prev,
				isBlockedByMe: false,
			}));
			void loadData();
			toast.success(
				`Unblocked @${targetProfile?.username || username}.`,
				"UNBLOCKED",
			);
		} catch {
			toast.error("Failed to unblock user. Please try again.");
		} finally {
			setIsBlockPending(false);
		}
	};

	return (
		<View className="flex-1 bg-background text-foreground">
			<ThemedStatusBar />

			{/* Fixed Top Navigation Bar */}
			<View
				style={{ paddingTop: Math.max(insets.top, 8) }}
				className="z-20 border-b-2 border-border bg-background">
				<View className="mx-auto w-full max-w-3xl flex-row items-center justify-between px-4 py-2.5 sm:px-6">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Go back"
						hitSlop={8}
						onPress={() => {
							if (router.canGoBack()) {
								router.back();
							} else {
								router.replace("/(tabs)");
							}
						}}
						className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
						<ArrowLeft
							size={16}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					</Pressable>

					<Text
						numberOfLines={1}
						className="mx-3 flex-1 text-center font-ndot-caps text-sm tracking-wider text-foreground uppercase">
						@{targetProfile?.username || username}
					</Text>

					{!isOwnProfile && currentUserId && targetProfile ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="User options"
							hitSlop={8}
							onPress={() => setIsUserMenuOpen(true)}
							className="size-9 cursor-pointer items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
							<MoreHorizontal
								size={16}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
						</Pressable>
					) : (
						<View className="size-9" />
					)}
				</View>
			</View>

			<FlashList
				data={isAnyBlocked ? [] : posts}
				keyExtractor={(item) => item.id}
				maintainVisibleContentPosition={{ disabled: true }}
				renderItem={renderItem}
				ListHeaderComponent={
					<View
						className={
							isWideViewport
								? "mx-auto w-full max-w-3xl px-6"
								: "w-full"
						}>
						{isLoading ? (
							<View className="items-center justify-center py-20">
								<ActivityIndicator
									color={colors.foreground}
									size="large"
								/>
							</View>
						) : (
							<>
								{/* Unified User Dossier Card */}
								<View
									className={
										isWideViewport
											? "mb-6 bg-card shadow-neo"
											: "bg-surface"
									}>
									<View
										className={
											isWideViewport
												? "overflow-hidden border-2 border-border bg-card"
												: "overflow-hidden border-b-2 border-border bg-surface"
										}>
										{/* Animated Surface Effect or Custom Cover Banner */}
										<ProfileBannerCover
											bannerUrl={
												targetProfile?.banner_url
											}
											guild={targetProfile?.guild}
											accountType={
												targetProfile?.account_type
											}
											height={128}
											onPressBanner={
												!isAnyBlocked &&
												targetProfile?.banner_url?.startsWith(
													"http",
												)
													? () =>
															setIsBannerLightboxOpen(
																true,
															)
													: undefined
											}>
											{/* Top Banner Stamps */}
											<View
												pointerEvents="box-none"
												className={`absolute top-3 flex-row items-center justify-between gap-2 ${
													isWideViewport
														? "inset-x-3"
														: "inset-x-4"
												}`}>
												<View className="flex-row items-center gap-1.5 border border-white/30 bg-black/80 px-2 py-1">
													<Text className="font-bold text-2xs tracking-widest text-white uppercase">
														{guildData
															? `${guildData.houseSymbol} · ${guildData.name}`
															: "UNAFFILIATED"}
													</Text>
												</View>

												{verificationStatus ===
													"approved" && (
													<View className="flex-row items-center gap-1 border-2 border-border bg-neo-green px-2 py-0.5">
														<CheckCircle2
															size={11}
															color={
																colors.inkOnAccent
															}
															strokeWidth={2.6}
														/>
														<Text className="font-bold text-2xs tracking-widest text-neo-ink uppercase">
															VERIFIED
														</Text>
													</View>
												)}
											</View>
										</ProfileBannerCover>

										{/* Avatar Seam & Identity */}
										<View
											className={`border-t-2 border-border px-4 pb-4 ${
												isWideViewport
													? "bg-card"
													: "bg-surface"
											}`}>
											<View className="flex-row items-end justify-between">
												<View className="relative -mt-9">
													{targetProfile?.avatar_url?.startsWith(
														"http",
													) ? (
														<Pressable
															accessibilityRole="imagebutton"
															accessibilityLabel={`View ${displayName}'s profile photo`}
															onPress={() =>
																setIsAvatarLightboxOpen(
																	true,
																)
															}
															className="cursor-pointer active:opacity-85">
															<Image
																source={{
																	uri: targetProfile.avatar_url,
																}}
																style={{
																	width: 72,
																	height: 72,
																	borderWidth: 2,
																	borderColor:
																		colors.border,
																	backgroundColor:
																		isWideViewport
																			? colors.card
																			: colors.surface,
																}}
																contentFit="cover"
															/>
														</Pressable>
													) : (
														<View
															className={`size-18 items-center justify-center border-2 border-border ${
																isWideViewport
																	? "bg-surface"
																	: "bg-card"
															}`}>
															<Text className="font-display text-2xl text-foreground uppercase">
																{initials}
															</Text>
														</View>
													)}
													<ActiveDot
														userId={
															targetProfile?.id
														}
														targetShowActiveStatus={
															targetProfile?.show_active_status
														}
														size="md"
														className="absolute -right-1 -bottom-1"
													/>
												</View>

												{isOwnProfile ? (
													<Pressable
														accessibilityRole="button"
														accessibilityLabel="Edit profile"
														onPress={() =>
															setIsEditModalOpen(
																true,
															)
														}
														className={`mt-2.5 flex-row items-center gap-1.5 px-3 py-1.5 active:bg-neo-green ${
															isWideViewport
																? "border-2 border-border bg-surface"
																: "border border-border bg-card"
														}`}>
														<PenSquare
															size={13}
															color={
																colors.foreground
															}
															strokeWidth={2.3}
														/>
														<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
															EDIT PROFILE
														</Text>
													</Pressable>
												) : currentUserId &&
												  targetProfile ? (
													isBlockedByMe ? (
														<Pressable
															accessibilityRole="button"
															accessibilityLabel={`Unblock ${displayName}`}
															disabled={
																isBlockPending
															}
															onPress={() =>
																void handleUnblock()
															}
															className={`mt-2.5 cursor-pointer flex-row items-center gap-1.5 px-3 py-1.5 active:opacity-85 ${
																isWideViewport
																	? "border-2 border-border bg-surface"
																	: "border border-border bg-card"
															}`}>
															{isBlockPending ? (
																<ActivityIndicator
																	size="small"
																	color={
																		colors.foreground
																	}
																/>
															) : (
																<Ban
																	size={13}
																	color={
																		colors.foreground
																	}
																	strokeWidth={
																		2.3
																	}
																/>
															)}
															<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
																UNBLOCK
															</Text>
														</Pressable>
													) : isBlockingMe ? null : (
														<View className="mt-2.5 flex-row items-center gap-2">
															<Pressable
																accessibilityRole="button"
																accessibilityLabel={
																	isFollowing
																		? `Unfollow ${displayName}`
																		: `Follow ${displayName}`
																}
																disabled={
																	isFollowPending
																}
																onPress={() =>
																	void handleToggleFollow()
																}
																className={`min-h-9 cursor-pointer flex-row items-center gap-1.5 px-3 py-1.5 active:opacity-85 ${
																	isWideViewport
																		? "border-2 border-border"
																		: "border border-border"
																} ${
																	isFollowing
																		? isWideViewport
																			? "bg-surface"
																			: "bg-card"
																		: "bg-neo-green"
																}`}>
																{isFollowPending ? (
																	<ActivityIndicator
																		size="small"
																		color={
																			isFollowing
																				? colors.foreground
																				: colors.inkOnAccent
																		}
																	/>
																) : isFollowing ? (
																	<>
																		<UserCheck
																			size={
																				13
																			}
																			color={
																				colors.foreground
																			}
																			strokeWidth={
																				2.4
																			}
																		/>
																		<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
																			FOLLOWING
																		</Text>
																	</>
																) : (
																	<>
																		<UserPlus
																			size={
																				13
																			}
																			color={
																				colors.inkOnAccent
																			}
																			strokeWidth={
																				2.4
																			}
																		/>
																		<Text className="font-bold text-2xs tracking-widest text-neo-ink uppercase">
																			FOLLOW
																		</Text>
																	</>
																)}
															</Pressable>

															<Pressable
																accessibilityRole="button"
																accessibilityLabel={`Message ${displayName}`}
																disabled={
																	isMessagePending
																}
																onPress={() =>
																	void handleMessageUser()
																}
																className={`size-9 cursor-pointer items-center justify-center active:bg-secondary ${
																	isWideViewport
																		? "border-2 border-border bg-surface"
																		: "border border-border bg-card"
																}`}>
																{isMessagePending ? (
																	<ActivityIndicator
																		size="small"
																		color={
																			colors.foreground
																		}
																	/>
																) : (
																	<MessageCircle
																		size={
																			15
																		}
																		color={
																			colors.foreground
																		}
																		strokeWidth={
																			2.3
																		}
																	/>
																)}
															</Pressable>
														</View>
													)
												) : null}
											</View>

											{/* Name & Handle */}
											<View className="mt-3">
												<View className="flex-row flex-wrap items-center gap-2">
													<Text className="shrink font-ndot-caps text-2xl leading-none tracking-wide text-foreground uppercase">
														{displayName}
													</Text>
													<UserRoleBadge
														role={
															targetProfile?.role
														}
														accountType={
															targetProfile?.account_type
														}
														guild={
															targetProfile?.role ===
															"house_mod"
																? targetProfile?.guild
																: undefined
														}
														size="sm"
													/>
												</View>
												<View className="mt-1 flex-row flex-wrap items-center gap-2">
													<Text className="font-mono text-xs text-muted-foreground">
														@
														{targetProfile?.username ||
															username}
													</Text>
													{!isOwnProfile &&
													relationship.isFollowedBy &&
													!isAnyBlocked ? (
														<View className="border border-border bg-secondary px-1.5 py-0.5">
															<Text className="font-mono text-3xs tracking-wider text-foreground uppercase">
																FOLLOWS YOU
															</Text>
														</View>
													) : null}
												</View>
											</View>

											{/* Bio */}
											{targetProfile?.bio ? (
												<Text className="mt-3 font-sans text-[13px] leading-relaxed text-foreground">
													{targetProfile.bio}
												</Text>
											) : (
												<Text className="mt-2.5 font-mono text-xs text-muted-foreground">
													No biography provided yet.
												</Text>
											)}

											{/* Academic & Joined Metadata */}
											<View className="mt-3 flex-row flex-wrap items-center gap-x-4 gap-y-1.5">
												{academicLabel ? (
													<View className="flex-row items-center gap-1.5">
														<BookOpen
															size={12}
															color={
																colors.foreground
															}
															strokeWidth={2.2}
														/>
														<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
															{academicLabel}
														</Text>
													</View>
												) : null}
												<View className="flex-row items-center gap-1.5">
													<Calendar
														size={12}
														color={
															colors.mutedForeground
														}
														strokeWidth={2.2}
													/>
													<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase">
														JOINED {memberSinceDate}
													</Text>
												</View>
											</View>

											{!isAnyBlocked ? (
												<ProfileSocialLinks
													socialLinks={
														targetProfile?.social_links
													}
													isWideViewport={
														isWideViewport
													}
												/>
											) : null}
										</View>

										{/* Docked 4-Column Telemetry Strip */}
										<View
											className={`flex-row ${
												isWideViewport
													? "border-t-2 border-border bg-surface"
													: "border-t border-border bg-card"
											}`}>
											<View
												className={`flex-1 items-center justify-center py-3 ${
													isWideViewport
														? "border-r-2 border-border"
														: "border-r border-border"
												}`}>
												<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase">
													POSTS
												</Text>
												<Text className="mt-1 font-display text-xl leading-none text-foreground tabular-nums sm:text-2xl">
													{isAnyBlocked
														? 0
														: posts.length}
												</Text>
											</View>

											<View
												className={`flex-1 items-center justify-center py-3 ${
													isWideViewport
														? "border-r-2 border-border"
														: "border-r border-border"
												}`}>
												<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase">
													KARMA
												</Text>
												<Text className="mt-1 font-display text-xl leading-none text-destructive tabular-nums sm:text-2xl">
													{targetProfile?.karma ?? 0}
												</Text>
											</View>

											<Pressable
												accessibilityRole="button"
												accessibilityLabel="View followers"
												disabled={isAnyBlocked}
												onPress={() => {
													setFollowListTab(
														"followers",
													);
													setIsFollowListOpen(true);
												}}
												className={`flex-1 cursor-pointer items-center justify-center py-3 hover:bg-secondary/60 active:bg-secondary ${
													isWideViewport
														? "border-r-2 border-border"
														: "border-r border-border"
												}`}>
												<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase">
													FOLLOWERS
												</Text>
												<Text className="mt-1 font-display text-xl leading-none text-foreground tabular-nums sm:text-2xl">
													{
														followCounts.followersCount
													}
												</Text>
											</Pressable>

											<Pressable
												accessibilityRole="button"
												accessibilityLabel="View following"
												disabled={isAnyBlocked}
												onPress={() => {
													setFollowListTab(
														"following",
													);
													setIsFollowListOpen(true);
												}}
												className="flex-1 cursor-pointer items-center justify-center py-3 hover:bg-secondary/60 active:bg-secondary">
												<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase">
													FOLLOWING
												</Text>
												<Text className="mt-1 font-display text-xl leading-none text-foreground tabular-nums sm:text-2xl">
													{
														followCounts.followingCount
													}
												</Text>
											</Pressable>
										</View>
									</View>
								</View>

								{isAnyBlocked ? (
									<View
										className={
											isWideViewport
												? "bg-card shadow-neo"
												: "px-4 py-4"
										}>
										<View className="items-center justify-center border-2 border-border bg-card p-8">
											<ShieldAlert
												size={26}
												color={colors.destructive}
												strokeWidth={2.2}
											/>
											<Text className="mt-3 font-ndot-caps text-base text-foreground uppercase">
												{isBlockedByMe
													? `YOU BLOCKED @${targetProfile?.username || username}`
													: "PROFILE RESTRICTED"}
											</Text>
											<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-muted-foreground">
												{isBlockedByMe
													? "You will not see posts or messages from this account until you unblock them."
													: "You cannot view this user's posts or interact with them."}
											</Text>
											{isBlockedByMe ? (
												<NeoButton
													size="sm"
													variant="outline"
													className="mt-4"
													loading={isBlockPending}
													onPress={() =>
														void handleUnblock()
													}>
													UNBLOCK USER
												</NeoButton>
											) : null}
										</View>
									</View>
								) : (
									/* Archive Section Header */
									<View
										className={`flex-row items-center justify-between ${
											isWideViewport
												? "mb-4 border-b-2 border-border pb-2.5"
												: "border-b-2 border-border bg-card px-4 py-2.5"
										}`}>
										<Text className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
											POST ARCHIVE
										</Text>
										<View
											className={`bg-primary px-2 py-0.5 ${
												isWideViewport
													? "border-2 border-border"
													: "border border-border"
											}`}>
											<Text className="font-mono text-2xs text-primary-foreground tabular-nums">
												{posts.length}
											</Text>
										</View>
									</View>
								)}
							</>
						)}
					</View>
				}
				ListEmptyComponent={
					isLoading || isAnyBlocked ? null : (
						<View
							className={
								isWideViewport
									? "mx-auto w-full max-w-3xl px-6"
									: "w-full px-4 py-2"
							}>
							<View className="bg-card shadow-neo">
								<View className="items-center justify-center border-2 border-border bg-card p-8">
									<Flame
										size={24}
										color={colors.foreground}
										strokeWidth={2.2}
									/>
									<Text className="mt-2.5 font-ndot-caps text-base text-foreground uppercase">
										NO POSTS YET
									</Text>
									<Text className="mt-1 text-center font-mono text-xs text-muted-foreground">
										{targetProfile?.account_type ===
										"instructor"
											? "This instructor hasn't published any posts yet."
											: "This student hasn't published any posts yet."}
									</Text>
								</View>
							</View>
						</View>
					)
				}
				ListFooterComponent={
					isLoadingMore ? (
						<View className="py-4">
							<ActivityIndicator color={colors.foreground} />
						</View>
					) : null
				}
				onEndReached={loadMore}
				onEndReachedThreshold={0.5}
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: isWideViewport ? 16 : 0,
					paddingBottom: Math.max(insets.bottom, 12) + 20,
					maxWidth: 768,
					width: "100%",
					alignSelf: "center",
				}}
				refreshControl={
					<RefreshControl
						refreshing={isRefreshing}
						onRefresh={onRefresh}
						tintColor={colors.foreground}
					/>
				}
				showsVerticalScrollIndicator={false}
			/>

			<PostMediaLightboxModal
				visible={isAvatarLightboxOpen}
				mediaUrls={
					targetProfile?.avatar_url?.startsWith("http")
						? [targetProfile.avatar_url]
						: []
				}
				initialIndex={0}
				onClose={() => setIsAvatarLightboxOpen(false)}
			/>

			<PostMediaLightboxModal
				visible={isBannerLightboxOpen}
				mediaUrls={
					!isAnyBlocked &&
					targetProfile?.banner_url?.startsWith("http")
						? [targetProfile.banner_url]
						: []
				}
				initialIndex={0}
				onClose={() => setIsBannerLightboxOpen(false)}
			/>

			<EditProfileModal
				open={isEditModalOpen}
				onOpenChange={setIsEditModalOpen}
				onProfileUpdated={(updated) => {
					setTargetProfile(updated);
					void loadData();
				}}
			/>

			{targetProfileId ? (
				<FollowListModal
					open={isFollowListOpen}
					onOpenChange={setIsFollowListOpen}
					userId={targetProfileId}
					username={targetProfile?.username || username || "member"}
					initialTab={followListTab}
					followersCount={followCounts.followersCount}
					followingCount={followCounts.followingCount}
					onFollowCountsChanged={() => {
						void refreshFollowCounts();
					}}
				/>
			) : null}

			<MobileSheet
				open={isUserMenuOpen}
				onOpenChange={setIsUserMenuOpen}
				title="USER ACTIONS // TERMINAL">
				<View className="gap-2.5 p-4">
					{isBlockedByMe ? (
						<NeoButton
							variant="outline"
							loading={isBlockPending}
							startContent={
								<Ban
									size={16}
									color={colors.foreground}
									strokeWidth={2.2}
								/>
							}
							onPress={() => {
								setIsUserMenuOpen(false);
								void handleUnblock();
							}}>
							UNBLOCK @{targetProfile?.username || username}
						</NeoButton>
					) : (
						<NeoButton
							variant="destructive"
							startContent={
								<Ban
									size={16}
									color={colors.destructiveForeground}
									strokeWidth={2.2}
								/>
							}
							onPress={() => {
								setIsUserMenuOpen(false);
								setIsBlockConfirmOpen(true);
							}}>
							BLOCK @{targetProfile?.username || username}
						</NeoButton>
					)}
				</View>
			</MobileSheet>

			<MobileAlertSheet
				open={isBlockConfirmOpen}
				onOpenChange={setIsBlockConfirmOpen}
				title={`Block @${targetProfile?.username || username}`}
				type="warning"
				description="Blocked users cannot send you direct messages, follow you, or appear in your feed and search results. Any mutual follow links will be removed."
				actions={[
					{
						label: "Block User",
						onPress: handleConfirmBlock,
						variant: "destructive",
						loading: isBlockPending,
					},
					{
						label: "Cancel",
						onPress: () => setIsBlockConfirmOpen(false),
						variant: "outline",
					},
				]}
			/>
		</View>
	);
}
