import { useAuthStore } from "@auth/store";
import { formatRelativeTime } from "@lib/date";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	ArrowDown,
	ArrowUp,
	Ban,
	Bookmark,
	Flag,
	Lock,
	MessageSquare,
	MoreHorizontal,
	PenSquare,
	Share2,
	Trash2,
} from "lucide-react-native";
import { memo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import {
	hasStandaloneMarkdownLink,
	LinkPreviewList,
	MarkdownContent,
	MobileAlertSheet,
	MobileSheet,
	NeoButton,
	shouldShowLinkPreview,
	TerminalCodeViewport,
} from "@/components/ui";
import { UserRoleBadge } from "@/features/auth/components/UserRoleBadge";
import { canManagePost } from "@/features/auth/permissions";
import { DispatchComposerModal } from "@/features/dispatch/components/DispatchComposerModal";
import { SharePostModal } from "@/features/messages/components/SharePostModal";
import { ReportModal } from "@/features/moderation/components/ReportModal";
import { ActiveDot } from "@/features/presence";
import { FollowButton, useSocialStore } from "@/features/social";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";
import { ensureReadableColor, useThemeColors } from "@/theme";

import { deletePost, normalizePostMedia, normalizePostTags } from "../api";
import { useBookmarksStore } from "../bookmarks";
import type { Post } from "../types";
import { formatHashtag } from "../utils/search-filter";
import { isLongPostContent } from "../utils/truncation";
import { PostComposerModal } from "./PostComposerModal";
import { PostMediaCarousel } from "./PostMediaCarousel";
import { PostMediaLightboxModal } from "./PostMediaLightboxModal";
import { PostPollCard } from "./PostPollCard";

interface PostCardProps {
	post: Post;
	onVote: (post: Post, vote: 1 | -1) => void;
	onOpenComments: (post: Post) => void;
	onPress?: (post: Post) => void;
	onPostUpdated?: (post: Post) => void;
	onPostDeleted?: (postId: string) => void;
	fullBleed?: boolean;
}

const GUILD_META: Record<
	string,
	{ tag: string; badge: string; bg: string; textClass: string }
> = {
	octagram: {
		tag: "OCTAGRAM",
		badge: "0x",
		bg: "bg-primary",
		textClass: "text-primary-foreground",
	},
	chameleon: {
		tag: "CHAMELEON",
		badge: "RGB",
		bg: "bg-neo-green",
		textClass: "text-neo-ink",
	},
	blue_jays: {
		tag: "BLUE JAYS",
		badge: "PRESS",
		bg: "bg-neo-cyan",
		textClass: "text-neo-ink",
	},
};

const MAX_OVERFLOW_CACHE = 500;
const measuredOverflowCache = new Set<string>();

function rememberOverflowKey(key: string): void {
	if (
		!measuredOverflowCache.has(key) &&
		measuredOverflowCache.size >= MAX_OVERFLOW_CACHE
	) {
		const oldest = measuredOverflowCache.values().next().value;
		if (oldest !== undefined) {
			measuredOverflowCache.delete(oldest);
		}
	}
	measuredOverflowCache.add(key);
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

function PostCardComponent({
	post,
	onVote,
	onOpenComments,
	onPress,
	onPostUpdated,
	onPostDeleted,
	fullBleed = false,
}: PostCardProps) {
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const { isWideViewport, width: viewportWidth } = useResponsiveLayout();
	const colors = useThemeColors();
	const isBookmarked = useBookmarksStore((s) =>
		Boolean(s.bookmarkedIds[post.id]),
	);
	const toggleBookmark = useBookmarksStore((s) => s.toggleBookmark);

	const [isMenuOpen, setIsMenuOpen] = useState(false);
	const [isEditOpen, setIsEditOpen] = useState(false);
	const [isDeleteOpen, setIsDeleteOpen] = useState(false);
	const [isReportOpen, setIsReportOpen] = useState(false);
	const [isBlockOpen, setIsBlockOpen] = useState(false);
	const [isBlocking, setIsBlocking] = useState(false);
	const [isShareOpen, setIsShareOpen] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
	const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
	const [measuredOverflow, setMeasuredOverflow] = useState<{
		key: string;
		overflows: boolean;
	} | null>(null);

	const tags = normalizePostTags(post.tags);
	const mediaUrls = normalizePostMedia(post);
	const hasContent = post.content.trim().length > 0;
	const hasBodyAttachments = Boolean(
		post.code_snippet ||
		mediaUrls.length > 0 ||
		post.poll ||
		tags.length > 0,
	);
	const enableLinkPreviews = mediaUrls.length === 0;
	const showLinkPreview = shouldShowLinkPreview(
		post.content,
		!enableLinkPreviews,
	);
	const hasInlineLinkPreview =
		enableLinkPreviews && hasStandaloneMarkdownLink(post.content);

	const isExpanded = expandedPostId === post.id;
	const overflowCacheKey = `${post.id}:${post.content.length}:${Math.round(viewportWidth / 40)}`;
	const hasMeasuredOverflow =
		measuredOverflow?.key === overflowCacheKey
			? measuredOverflow.overflows
			: measuredOverflowCache.has(overflowCacheKey);
	const isTruncatable =
		hasMeasuredOverflow ||
		isLongPostContent(post.content, {
			hideStandaloneUrls: showLinkPreview && !hasInlineLinkPreview,
			compactInlineLinks: true,
		});

	const score = post.upvotes_count - post.downvotes_count;
	const isUpvoted = post.user_vote === 1;
	const isDownvoted = post.user_vote === -1;
	const relativeTime = formatRelativeTime(post.created_at);
	const canManage = canManagePost(
		post,
		user?.id,
		profile?.role,
		profile?.guild,
	);
	const isAdminModAction =
		(profile?.role === "admin" ||
			profile?.role === "mod" ||
			profile?.role === "house_mod") &&
		user?.id !== post.author_id;

	const authorUsername = (post.author?.username || "anon").toUpperCase();
	const guildId = post.guild || post.author?.guild;
	const guildMeta = guildId ? GUILD_META[guildId] : undefined;

	const handleCardPress = () => {
		triggerHaptic();
		if (onPress) onPress(post);
		else router.push(`/post/${post.id}` as any);
	};

	const handleConfirmDelete = async () => {
		setIsDeleting(true);
		try {
			await deletePost(post.id);
			setIsDeleteOpen(false);
			onPostDeleted?.(post.id);
			toast.success("Post deleted");
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to delete post.");
		} finally {
			setIsDeleting(false);
		}
	};

	return (
		<View className={fullBleed ? "" : "mb-6"}>
			<View className={fullBleed ? "bg-surface" : "bg-card shadow-neo"}>
				<View
					className={
						fullBleed
							? "overflow-hidden border-b-2 border-border bg-surface"
							: "overflow-hidden border-2 border-border bg-card"
					}>
					{/* Author Header Strip */}
					<View
						className={`flex-row items-center justify-between ${
							fullBleed
								? "bg-surface px-4 pt-3.5 pb-2"
								: `border-b-2 border-border bg-surface ${
										isWideViewport
											? "px-5 py-3"
											: "px-3.5 py-2.5"
									}`
						}`}>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={`View profile of @${authorUsername}`}
							onPress={() => {
								if (post.author?.username) {
									triggerHaptic();
									const isOwnAuthor =
										(Boolean(user?.id) &&
											post.author_id === user?.id) ||
										(Boolean(profile?.username) &&
											post.author.username.toLowerCase() ===
												profile?.username?.toLowerCase());
									if (isOwnAuthor) {
										router.push("/(tabs)/profile");
									} else {
										router.push(
											`/u/${post.author.username}` as any,
										);
									}
								}
							}}
							className="min-w-0 flex-1 cursor-pointer flex-row items-center gap-2.5 pr-2 hover:opacity-80 active:opacity-75">
							<View className="relative shrink-0">
								<View
									className={`items-center justify-center overflow-hidden ${
										fullBleed
											? "size-9 border-2 border-border"
											: "size-8 border-2 border-border"
									} ${guildMeta?.bg ?? "bg-primary"}`}>
									{post.author?.avatar_url?.startsWith(
										"http",
									) ? (
										<ExpoImage
											source={{
												uri: post.author.avatar_url,
											}}
											style={{
												width: "100%",
												height: "100%",
											}}
											contentFit="cover"
										/>
									) : (
										<Text
											numberOfLines={1}
											adjustsFontSizeToFit
											className={`px-0.5 font-bold text-2xs ${guildMeta?.textClass ?? "text-primary-foreground"}`}>
											{guildMeta?.badge ?? "0x"}
										</Text>
									)}
								</View>
								<ActiveDot
									userId={post.author_id}
									targetShowActiveStatus={
										post.author?.show_active_status
									}
									className="absolute -right-0.5 -bottom-0.5"
								/>
							</View>

							<View className="min-w-0 flex-1">
								<View className="flex-row flex-wrap items-center gap-2">
									<Text
										numberOfLines={1}
										className="shrink font-bold text-xs tracking-wider text-foreground uppercase">
										@{authorUsername}
									</Text>
									<UserRoleBadge
										role={post.author?.role}
										accountType={post.author?.account_type}
										isVerified={post.author?.is_verified}
										guild={post.author?.guild || post.guild}
										size="sm"
									/>
								</View>
								<Text className="mt-0.5 font-mono text-2xs tracking-wider text-muted-foreground uppercase tabular-nums">
									{relativeTime}
									{post.is_edited ? " · EDITED" : ""}
								</Text>
							</View>
						</Pressable>

						<View className="shrink-0 flex-row items-center gap-1.5">
							{post.visibility === "house" &&
								(() => {
									const houseBadgeColor = ensureReadableColor(
										colors.green,
										fullBleed
											? colors.primary
											: colors.border,
									);
									return (
										<View
											className={`flex-row items-center gap-1 px-1.5 py-0.5 ${
												fullBleed
													? "border border-border bg-primary"
													: "border border-border bg-neo-border"
											}`}>
											<Lock
												size={9}
												color={houseBadgeColor}
												strokeWidth={2.5}
											/>
											<Text
												style={{
													color: houseBadgeColor,
												}}
												className="font-bold text-3xs tracking-widest uppercase">
												HOUSE
											</Text>
										</View>
									);
								})()}

							<FollowButton
								targetUserId={post.author_id}
								targetLabel={`@${authorUsername}`}
							/>

							{(canManage || Boolean(user)) && (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Post options"
									hitSlop={8}
									onPress={() => {
										triggerHaptic();
										setIsMenuOpen(true);
									}}
									className={`size-9 cursor-pointer items-center justify-center hover:bg-secondary active:bg-secondary ${
										fullBleed
											? "border border-border bg-card"
											: ""
									}`}>
									<MoreHorizontal
										size={16}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
								</Pressable>
							)}
						</View>
					</View>

					{/* Editorial Body */}
					<Pressable
						onPress={handleCardPress}
						className={`cursor-pointer active:opacity-95 ${
							fullBleed
								? "bg-surface px-4 pt-1 pb-3.5"
								: `bg-card ${isWideViewport ? "px-5 py-5" : "px-4 py-4"}`
						}`}>
						<Text
							className={`${
								hasContent || hasBodyAttachments
									? "mb-2"
									: "mb-0"
							} font-display tracking-tight text-foreground uppercase ${
								fullBleed
									? "text-[22px] leading-snug"
									: "text-2xl leading-tight"
							}`}>
							{post.title}
						</Text>

						{hasContent && (
							<>
								<MarkdownContent
									content={post.content}
									hideStandaloneUrls={
										showLinkPreview && !hasInlineLinkPreview
									}
									enableLinkPreviews={enableLinkPreviews}
									fontSize={isWideViewport ? 15 : 14}
									selectable={false}
									maxHeight={isExpanded ? undefined : 132}
									onOverflowChange={(overflows) => {
										if (isExpanded) return;
										if (overflows) {
											rememberOverflowKey(
												overflowCacheKey,
											);
											setMeasuredOverflow((prev) =>
												prev?.key ===
													overflowCacheKey &&
												prev.overflows
													? prev
													: {
															key: overflowCacheKey,
															overflows: true,
														},
											);
										} else {
											const wasCached =
												measuredOverflowCache.delete(
													overflowCacheKey,
												);
											setMeasuredOverflow((prev) => {
												if (
													prev?.key ===
														overflowCacheKey &&
													!prev.overflows
												) {
													return prev;
												}
												if (
													!wasCached &&
													!(
														prev?.key ===
															overflowCacheKey &&
														prev.overflows
													)
												) {
													return prev;
												}
												return {
													key: overflowCacheKey,
													overflows: false,
												};
											});
										}
									}}
									className="mb-3"
								/>

								{isTruncatable && (
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={
											isExpanded
												? "Show less post content"
												: "See more post content"
										}
										hitSlop={6}
										onPress={(e) => {
											e.stopPropagation();
											triggerHaptic();
											setExpandedPostId(
												isExpanded ? null : post.id,
											);
										}}
										className={`mb-3 cursor-pointer self-start px-2.5 py-1 hover:bg-secondary active:bg-neo-green ${
											fullBleed
												? "border border-border bg-card"
												: "border border-border bg-surface"
										}`}>
										<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
											{isExpanded
												? "SHOW LESS"
												: "READ MORE"}
										</Text>
									</Pressable>
								)}

								{!hasInlineLinkPreview && (
									<LinkPreviewList
										text={post.content}
										hasMedia={mediaUrls.length > 0}
										className="mb-3"
									/>
								)}
							</>
						)}

						{post.code_snippet && (
							<TerminalCodeViewport
								code={post.code_snippet}
								language={post.code_language}
								className="mb-3"
							/>
						)}

						{mediaUrls.length > 0 && (
							<PostMediaCarousel
								mediaUrls={mediaUrls}
								height={
									fullBleed ? 240 : isWideViewport ? 320 : 220
								}
								onMediaPress={(index) =>
									setLightboxIndex(index)
								}
								className="mb-3"
							/>
						)}

						{post.poll && (
							<PostPollCard
								poll={post.poll}
								onPollUpdated={(updatedPoll) =>
									onPostUpdated?.({
										...post,
										poll: updatedPoll,
									})
								}
								className="mb-3"
							/>
						)}

						{tags.length > 0 && (
							<View className="mt-1 flex-row flex-wrap items-center gap-1.5">
								{tags.map((tag) => {
									const formattedTag = formatHashtag(tag);
									if (!formattedTag) return null;
									return (
										<Pressable
											key={tag}
											accessibilityRole="button"
											accessibilityLabel={`Search tag ${formattedTag}`}
											onPress={(e) => {
												e.stopPropagation();
												triggerHaptic();
												router.push({
													pathname: "/(tabs)/search",
													params: { q: formattedTag },
												} as any);
											}}
											className={`cursor-pointer px-2 py-0.5 hover:bg-neo-green active:bg-neo-green ${
												fullBleed
													? "border border-border bg-card"
													: "border border-border/60 bg-surface"
											}`}>
											<Text className="font-mono text-2xs tracking-wider text-foreground uppercase">
												{formattedTag}
											</Text>
										</Pressable>
									);
								})}
							</View>
						)}
					</Pressable>

					{/* Docked Structural Action Rail */}
					{fullBleed ? (
						<View className="flex-row items-center justify-between border-t border-border bg-card px-4 py-2">
							<View className="flex-row items-center border border-border bg-surface">
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Upvote"
									onPress={() => {
										triggerHaptic();
										onVote(post, 1);
									}}
									className={`h-9 w-9 cursor-pointer items-center justify-center ${
										isUpvoted
											? "bg-neo-green hover:opacity-90"
											: "hover:bg-secondary active:bg-secondary"
									}`}>
									<ArrowUp
										size={15}
										color={
											isUpvoted
												? colors.inkOnAccent
												: colors.foreground
										}
										strokeWidth={isUpvoted ? 3 : 2.2}
									/>
								</Pressable>

								<View className="h-9 min-w-10 items-center justify-center border-x border-border px-2">
									<Text className="font-display text-sm text-foreground tabular-nums">
										{score}
									</Text>
								</View>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Downvote"
									onPress={() => {
										triggerHaptic();
										onVote(post, -1);
									}}
									className={`h-9 w-9 cursor-pointer items-center justify-center ${
										isDownvoted
											? "bg-primary hover:opacity-90"
											: "hover:bg-secondary active:bg-secondary"
									}`}>
									<ArrowDown
										size={15}
										color={
											isDownvoted
												? colors.primaryForeground
												: colors.foreground
										}
										strokeWidth={isDownvoted ? 3 : 2.2}
									/>
								</Pressable>
							</View>

							<View className="flex-row items-center gap-2">
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Comments"
									onPress={() => {
										triggerHaptic();
										onOpenComments(post);
									}}
									className="h-9 cursor-pointer flex-row items-center gap-1.5 border border-border bg-surface px-2.5 hover:bg-secondary active:bg-secondary">
									<MessageSquare
										size={15}
										color={colors.foreground}
										strokeWidth={2.1}
									/>
									<Text className="font-bold text-xs text-foreground tabular-nums">
										{post.comments_count}
									</Text>
								</Pressable>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel={
										isBookmarked
											? "Remove bookmark"
											: "Save post"
									}
									onPress={() => {
										if (!user?.id) return;
										triggerHaptic();
										void toggleBookmark(user.id, post).then(
											(saved) => {
												if (saved) {
													toast.success(
														"Saved to bookmarks",
													);
												} else {
													toast.info(
														"Removed from saved",
													);
												}
											},
										);
									}}
									className={`h-9 w-9 cursor-pointer items-center justify-center border border-border ${
										isBookmarked
											? "bg-neo-yellow hover:opacity-90"
											: "bg-surface hover:bg-secondary active:bg-secondary"
									}`}>
									<Bookmark
										size={15}
										color={
											isBookmarked
												? colors.inkOnAccent
												: colors.foreground
										}
										fill={
											isBookmarked
												? colors.inkOnAccent
												: "none"
										}
										strokeWidth={2.1}
									/>
								</Pressable>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Share post"
									onPress={() => {
										triggerHaptic();
										setIsShareOpen(true);
									}}
									className="h-9 w-9 cursor-pointer items-center justify-center border border-border bg-surface hover:bg-secondary active:bg-secondary">
									<Share2
										size={15}
										color={colors.foreground}
										strokeWidth={2.1}
									/>
								</Pressable>
							</View>
						</View>
					) : (
						<View className="flex-row items-stretch justify-between border-t-2 border-border bg-surface">
							<View className="flex-row items-stretch">
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Upvote"
									onPress={() => {
										triggerHaptic();
										onVote(post, 1);
									}}
									className={`h-11 w-11 cursor-pointer items-center justify-center border-r-2 border-border ${
										isUpvoted
											? "bg-neo-green hover:opacity-90"
											: "hover:bg-secondary active:bg-secondary"
									}`}>
									<ArrowUp
										size={16}
										color={
											isUpvoted
												? colors.inkOnAccent
												: colors.foreground
										}
										strokeWidth={isUpvoted ? 3 : 2.3}
									/>
								</Pressable>

								<View className="min-w-11 items-center justify-center border-r-2 border-border bg-card px-2.5">
									<Text className="font-display text-sm text-foreground tabular-nums">
										{score}
									</Text>
								</View>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Downvote"
									onPress={() => {
										triggerHaptic();
										onVote(post, -1);
									}}
									className={`h-11 w-11 cursor-pointer items-center justify-center border-r-2 border-border ${
										isDownvoted
											? "bg-primary hover:opacity-90"
											: "hover:bg-secondary active:bg-secondary"
									}`}>
									<ArrowDown
										size={16}
										color={
											isDownvoted
												? colors.primaryForeground
												: colors.foreground
										}
										strokeWidth={isDownvoted ? 3 : 2.3}
									/>
								</Pressable>
							</View>

							<View className="flex-row items-stretch">
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Comments"
									onPress={() => {
										triggerHaptic();
										onOpenComments(post);
									}}
									className="h-11 cursor-pointer flex-row items-center gap-1.5 border-l-2 border-border px-3.5 hover:bg-secondary active:bg-secondary">
									<MessageSquare
										size={15}
										color={colors.foreground}
										strokeWidth={2.2}
									/>
									<Text className="font-bold text-xs text-foreground tabular-nums">
										{post.comments_count}
									</Text>
									{isWideViewport && (
										<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
											{post.comments_count === 1
												? "COMMENT"
												: "COMMENTS"}
										</Text>
									)}
								</Pressable>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel={
										isBookmarked
											? "Remove bookmark"
											: "Save post"
									}
									onPress={() => {
										if (!user?.id) return;
										triggerHaptic();
										void toggleBookmark(user.id, post).then(
											(saved) => {
												if (saved) {
													toast.success(
														"Saved to bookmarks",
													);
												} else {
													toast.info(
														"Removed from saved",
													);
												}
											},
										);
									}}
									className={`h-11 cursor-pointer flex-row items-center justify-center gap-1.5 border-l-2 border-border ${
										isWideViewport ? "px-3.5" : "w-11"
									} ${
										isBookmarked
											? "bg-neo-yellow hover:opacity-90"
											: "hover:bg-secondary active:bg-secondary"
									}`}>
									<Bookmark
										size={15}
										color={
											isBookmarked
												? colors.inkOnAccent
												: colors.foreground
										}
										fill={
											isBookmarked
												? colors.inkOnAccent
												: "none"
										}
										strokeWidth={2.2}
									/>
									{isWideViewport && (
										<Text
											className={`font-bold text-2xs tracking-wider uppercase ${
												isBookmarked
													? "text-neo-ink"
													: "text-foreground"
											}`}>
											{isBookmarked ? "SAVED" : "SAVE"}
										</Text>
									)}
								</Pressable>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Share post"
									onPress={() => {
										triggerHaptic();
										setIsShareOpen(true);
									}}
									className={`h-11 cursor-pointer flex-row items-center justify-center gap-1.5 border-l-2 border-border hover:bg-secondary active:bg-secondary ${
										isWideViewport ? "px-3.5" : "w-11"
									}`}>
									<Share2
										size={15}
										color={colors.foreground}
										strokeWidth={2.2}
									/>
									{isWideViewport && (
										<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
											SHARE
										</Text>
									)}
								</Pressable>
							</View>
						</View>
					)}
				</View>
			</View>

			{mediaUrls.length > 0 && lightboxIndex !== null && (
				<PostMediaLightboxModal
					visible={lightboxIndex !== null}
					mediaUrls={mediaUrls}
					initialIndex={lightboxIndex}
					onClose={() => setLightboxIndex(null)}
				/>
			)}

			<SharePostModal
				open={isShareOpen}
				onOpenChange={setIsShareOpen}
				post={post}
			/>

			<MobileSheet
				open={isMenuOpen}
				onOpenChange={setIsMenuOpen}
				title="POST ACTIONS // TERMINAL">
				<View className="gap-2.5 p-4">
					{canManage && (
						<>
							{user?.id === post.author_id && (
								<NeoButton
									variant="outline"
									startContent={
										<PenSquare
											size={16}
											color={colors.foreground}
											strokeWidth={2.2}
										/>
									}
									onPress={() => {
										setIsMenuOpen(false);
										setIsEditOpen(true);
									}}>
									EDIT POST
								</NeoButton>
							)}
							<NeoButton
								variant="destructive"
								startContent={
									<Trash2
										size={16}
										color={colors.destructiveForeground}
										strokeWidth={2.2}
									/>
								}
								onPress={() => {
									setIsMenuOpen(false);
									setIsDeleteOpen(true);
								}}>
								{isAdminModAction
									? "PURGE POST"
									: "DELETE POST"}
							</NeoButton>
						</>
					)}

					{user && user.id !== post.author_id && (
						<>
							<NeoButton
								variant="outline"
								startContent={
									<Flag
										size={16}
										color={colors.destructive}
										strokeWidth={2.2}
									/>
								}
								onPress={() => {
									setIsMenuOpen(false);
									setIsReportOpen(true);
								}}>
								REPORT POST
							</NeoButton>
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
									setIsMenuOpen(false);
									setIsBlockOpen(true);
								}}>
								BLOCK @{post.author.username}
							</NeoButton>
						</>
					)}
				</View>
			</MobileSheet>

			<ReportModal
				open={isReportOpen}
				onOpenChange={setIsReportOpen}
				targetType="post"
				targetId={post.id}
				guild={post.guild || post.author?.guild}
				targetTitle={post.title}
			/>

			{isEditOpen &&
				(post.post_type === "dispatch" ? (
					<DispatchComposerModal
						visible={isEditOpen}
						editingPost={post}
						onClose={() => setIsEditOpen(false)}
						onPostUpdated={(updatedPost) => {
							setIsEditOpen(false);
							onPostUpdated?.(updatedPost);
						}}
					/>
				) : (
					<PostComposerModal
						visible={isEditOpen}
						initialPost={post}
						onClose={() => setIsEditOpen(false)}
						onCreated={(updatedPost) => {
							setIsEditOpen(false);
							onPostUpdated?.(updatedPost);
						}}
					/>
				))}

			<MobileAlertSheet
				open={isDeleteOpen}
				onOpenChange={setIsDeleteOpen}
				type="error"
				title={isAdminModAction ? "PURGE POST" : "DELETE POST"}
				description="Are you certain you want to permanently delete this post? This action cannot be undone."
				actions={[
					{
						label: isAdminModAction ? "PURGE POST" : "DELETE POST",
						variant: "destructive",
						loading: isDeleting,
						onPress: handleConfirmDelete,
					},
					{
						label: "ABORT",
						variant: "outline",
						onPress: () => setIsDeleteOpen(false),
					},
				]}
			/>

			<MobileAlertSheet
				open={isBlockOpen}
				onOpenChange={setIsBlockOpen}
				type="warning"
				title={`Block @${post.author.username}`}
				description="Blocked users cannot send you direct messages, follow you, or appear in your feed and search results. Any mutual follow links will be removed."
				actions={[
					{
						label: "Block User",
						variant: "destructive",
						loading: isBlocking,
						onPress: async () => {
							if (!user?.id || isBlocking) return;
							setIsBlocking(true);
							try {
								await useSocialStore
									.getState()
									.block(user.id, post.author_id);
								setIsBlockOpen(false);
								toast.success(
									`Blocked @${post.author.username}.`,
									"USER BLOCKED",
								);
							} catch {
								toast.error(
									"Failed to block user. Please try again.",
								);
							} finally {
								setIsBlocking(false);
							}
						},
					},
					{
						label: "Cancel",
						variant: "outline",
						onPress: () => setIsBlockOpen(false),
					},
				]}
			/>
		</View>
	);
}

// may god help the ones who will maintain this in the future
function areEqual(prevProps: PostCardProps, nextProps: PostCardProps): boolean {
	if (prevProps.fullBleed !== nextProps.fullBleed) return false;
	if (prevProps.onVote !== nextProps.onVote) return false;
	if (prevProps.onOpenComments !== nextProps.onOpenComments) return false;
	if (prevProps.onPress !== nextProps.onPress) return false;
	if (prevProps.onPostUpdated !== nextProps.onPostUpdated) return false;
	if (prevProps.onPostDeleted !== nextProps.onPostDeleted) return false;

	const p = prevProps.post;
	const n = nextProps.post;

	if (p === n) return true;

	if (
		p.id !== n.id ||
		p.author_id !== n.author_id ||
		p.title !== n.title ||
		p.content !== n.content ||
		p.visibility !== n.visibility ||
		p.guild !== n.guild ||
		p.code_snippet !== n.code_snippet ||
		p.code_language !== n.code_language ||
		p.image_url !== n.image_url ||
		p.upvotes_count !== n.upvotes_count ||
		p.downvotes_count !== n.downvotes_count ||
		p.comments_count !== n.comments_count ||
		p.user_vote !== n.user_vote ||
		p.poll !== n.poll ||
		p.is_edited !== n.is_edited ||
		p.created_at !== n.created_at ||
		p.updated_at !== n.updated_at
	) {
		return false;
	}

	if (
		p.author?.id !== n.author?.id ||
		p.author?.username !== n.author?.username ||
		p.author?.display_name !== n.author?.display_name ||
		p.author?.avatar_url !== n.author?.avatar_url ||
		p.author?.role !== n.author?.role ||
		p.author?.account_type !== n.author?.account_type ||
		p.author?.guild !== n.author?.guild ||
		p.author?.is_verified !== n.author?.is_verified
	) {
		return false;
	}

	const pTags = p.tags ?? [];
	const nTags = n.tags ?? [];
	if (pTags !== nTags) {
		if (pTags.length !== nTags.length) return false;
		for (let i = 0; i < pTags.length; i++) {
			if (pTags[i] !== nTags[i]) return false;
		}
	}

	const pUrls = p.image_urls ?? [];
	const nUrls = n.image_urls ?? [];
	if (pUrls !== nUrls) {
		if (pUrls.length !== nUrls.length) return false;
		for (let i = 0; i < pUrls.length; i++) {
			if (pUrls[i] !== nUrls[i]) return false;
		}
	}

	return true;
}

export const PostCard = memo(PostCardComponent, areEqual);
