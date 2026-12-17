import { useAuthStore } from "@auth/store";
import { formatEventDateTime, formatRelativeTime } from "@lib/date";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	ArrowDown,
	ArrowUp,
	Calendar,
	Edit3,
	MapPin,
	MessageSquare,
	MoreHorizontal,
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
import { DispatchBannerHeader } from "@/features/dispatch/components/DispatchBannerHeader";
import { DispatchComposerModal } from "@/features/dispatch/components/DispatchComposerModal";
import { SharePostModal } from "@/features/messages/components/SharePostModal";
import {
	deletePost,
	normalizePostMedia,
	normalizePostTags,
} from "@/features/posts/api";
import { PostMediaCarousel } from "@/features/posts/components/PostMediaCarousel";
import { PostMediaLightboxModal } from "@/features/posts/components/PostMediaLightboxModal";
import { PostPollCard } from "@/features/posts/components/PostPollCard";
import type { Post } from "@/features/posts/types";
import { formatHashtag } from "@/features/posts/utils/search-filter";
import { isLongPostContent } from "@/features/posts/utils/truncation";
import { FollowButton } from "@/features/social";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

export interface DispatchCardProps {
	post: Post;
	onVote?: (post: Post, vote: 1 | -1) => void;
	onOpenComments?: (post: Post) => void;
	onPress?: (post: Post) => void;
	onPostUpdated?: (post: Post) => void;
	onPostDeleted?: (postId: string) => void;
	fullBleed?: boolean;
}

const HOUSE_DISPATCH_META: Record<
	string,
	{
		badge: string;
		bg: string;
		badgeText: string;
	}
> = {
	octagram: {
		badge: "0x",
		bg: "bg-primary",
		badgeText: "text-primary-foreground",
	},
	chameleon: {
		badge: "RGB",
		bg: "bg-neo-green",
		badgeText: "text-foreground",
	},
	blue_jays: {
		badge: "PRESS",
		bg: "bg-neo-cyan",
		badgeText: "text-foreground",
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

function DispatchCardComponent({
	post,
	onVote,
	onOpenComments,
	onPress,
	onPostUpdated,
	onPostDeleted,
	fullBleed = false,
}: DispatchCardProps) {
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const { isWideViewport, width: viewportWidth } = useResponsiveLayout();
	const themeColors = useThemeColors();

	const [isMenuOpen, setIsMenuOpen] = useState(false);
	const [isEditOpen, setIsEditOpen] = useState(false);
	const [isShareOpen, setIsShareOpen] = useState(false);
	const [isDeleteOpen, setIsDeleteOpen] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
	const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
	const [measuredOverflow, setMeasuredOverflow] = useState<{
		key: string;
		overflows: boolean;
	} | null>(null);

	const tags = normalizePostTags(post.tags);
	const mediaUrls = normalizePostMedia(post.image_url || post);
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
	const guildMeta = guildId ? HOUSE_DISPATCH_META[guildId] : undefined;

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
					{/* Official Broadcast Masthead */}
					<DispatchBannerHeader
						guild={post.guild}
						hasEvent={Boolean(
							post.event_date || post.event_location,
						)}
					/>

					{/* Author / Timestamp Strip */}
					<View
						className={`flex-row items-center justify-between ${
							fullBleed
								? "bg-surface px-4 pt-3 pb-1.5"
								: `border-b-2 border-border bg-surface ${
										isWideViewport
											? "px-5 py-2.5"
											: "px-3.5 py-2"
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
							<View
								className={`shrink-0 items-center justify-center overflow-hidden border-2 border-border ${
									fullBleed ? "size-8" : "size-7"
								} ${guildMeta?.bg ?? "bg-primary"}`}>
								{post.author?.avatar_url?.startsWith("http") ? (
									<ExpoImage
										source={{ uri: post.author.avatar_url }}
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
										className={`px-0.5 font-bold text-3xs ${guildMeta?.badgeText ?? "text-primary-foreground"}`}>
										{guildMeta?.badge ?? "0x"}
									</Text>
								)}
							</View>

							<View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-2">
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
						</Pressable>

						<View className="shrink-0 flex-row items-center gap-1.5">
							<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase tabular-nums">
								{relativeTime}
							</Text>

							<FollowButton
								targetUserId={post.author_id}
								targetLabel={`@${authorUsername}`}
							/>

							{canManage && (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Dispatch options"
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
										color={themeColors.foreground}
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
												? "Show less dispatch content"
												: "See more dispatch content"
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

					{/* Docked Event Logistics Strip */}
					{(post.event_date || post.event_location) && (
						<View
							className={`flex-row flex-wrap items-center gap-x-4 gap-y-2 py-2.5 ${
								fullBleed
									? "border-t border-border bg-card px-4"
									: `border-t-2 border-border bg-neo-surface-active ${
											isWideViewport ? "px-5" : "px-4"
										}`
							}`}>
							{post.event_date && (
								<View className="flex-row items-center gap-1.5">
									<Calendar
										size={13}
										color={themeColors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										{formatEventDateTime(post.event_date)}
									</Text>
								</View>
							)}
							{post.event_location && (
								<View className="flex-row items-center gap-1.5">
									<MapPin
										size={13}
										color={themeColors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										{post.event_location}
									</Text>
								</View>
							)}
						</View>
					)}

					{/* Docked Structural Action Rail */}
					{fullBleed ? (
						<View className="flex-row items-center justify-between border-t border-border bg-card px-4 py-2">
							<View className="flex-row items-center border border-border bg-surface">
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Upvote"
									onPress={() => {
										triggerHaptic();
										onVote?.(post, 1);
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
												? themeColors.inkOnAccent
												: themeColors.foreground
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
										onVote?.(post, -1);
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
												? themeColors.primaryForeground
												: themeColors.foreground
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
										if (onOpenComments) {
											onOpenComments(post);
										} else {
											router.push(
												`/post/${post.id}?section=comments` as any,
											);
										}
									}}
									className="h-9 cursor-pointer flex-row items-center gap-1.5 border border-border bg-surface px-2.5 hover:bg-secondary active:bg-secondary">
									<MessageSquare
										size={15}
										color={themeColors.foreground}
										strokeWidth={2.1}
									/>
									<Text className="font-bold text-xs text-foreground tabular-nums">
										{post.comments_count}
									</Text>
								</Pressable>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Share dispatch"
									onPress={() => {
										triggerHaptic();
										setIsShareOpen(true);
									}}
									className="h-9 w-9 cursor-pointer items-center justify-center border border-border bg-surface hover:bg-secondary active:bg-secondary">
									<Share2
										size={15}
										color={themeColors.foreground}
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
										onVote?.(post, 1);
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
												? themeColors.inkOnAccent
												: themeColors.foreground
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
										onVote?.(post, -1);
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
												? themeColors.primaryForeground
												: themeColors.foreground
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
										if (onOpenComments) {
											onOpenComments(post);
										} else {
											router.push(
												`/post/${post.id}?section=comments` as any,
											);
										}
									}}
									className="h-11 cursor-pointer flex-row items-center gap-1.5 border-l-2 border-border px-3.5 hover:bg-secondary active:bg-secondary">
									<MessageSquare
										size={15}
										color={themeColors.foreground}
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
									accessibilityLabel="Share dispatch"
									onPress={() => {
										triggerHaptic();
										setIsShareOpen(true);
									}}
									className={`h-11 cursor-pointer flex-row items-center justify-center gap-1.5 border-l-2 border-border hover:bg-secondary active:bg-secondary ${
										isWideViewport ? "px-3.5" : "w-11"
									}`}>
									<Share2
										size={15}
										color={themeColors.foreground}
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

			<SharePostModal
				open={isShareOpen}
				onOpenChange={setIsShareOpen}
				post={post}
			/>

			{mediaUrls.length > 0 && lightboxIndex !== null && (
				<PostMediaLightboxModal
					visible={lightboxIndex !== null}
					mediaUrls={mediaUrls}
					initialIndex={lightboxIndex}
					onClose={() => setLightboxIndex(null)}
				/>
			)}

			<MobileSheet
				open={isMenuOpen}
				onOpenChange={setIsMenuOpen}
				title="DISPATCH ACTIONS // TERMINAL">
				<View className="gap-2.5 p-4">
					<NeoButton
						variant="outline"
						startContent={
							<Edit3
								size={16}
								color={themeColors.foreground}
								strokeWidth={2.2}
							/>
						}
						onPress={() => {
							setIsMenuOpen(false);
							setIsEditOpen(true);
						}}>
						EDIT DISPATCH
					</NeoButton>

					<NeoButton
						variant="destructive"
						startContent={
							<Trash2
								size={16}
								color={themeColors.destructiveForeground}
								strokeWidth={2.2}
							/>
						}
						onPress={() => {
							setIsMenuOpen(false);
							setIsDeleteOpen(true);
						}}>
						{isAdminModAction
							? "PURGE DISPATCH"
							: "DELETE DISPATCH"}
					</NeoButton>
				</View>
			</MobileSheet>

			{canManage && (
				<DispatchComposerModal
					open={isEditOpen}
					onOpenChange={setIsEditOpen}
					editingPost={post}
					onPostUpdated={(updated) => {
						setIsEditOpen(false);
						onPostUpdated?.(updated);
					}}
				/>
			)}

			<MobileAlertSheet
				open={isDeleteOpen}
				onOpenChange={setIsDeleteOpen}
				type="error"
				title={isAdminModAction ? "PURGE DISPATCH" : "DELETE DISPATCH"}
				description="Are you certain you want to permanently delete this official dispatch? This action cannot be undone."
				actions={[
					{
						label: isAdminModAction
							? "PURGE DISPATCH"
							: "DELETE DISPATCH",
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
		</View>
	);
}

function areEqual(
	prevProps: DispatchCardProps,
	nextProps: DispatchCardProps,
): boolean {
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
		p.image_urls !== n.image_urls ||
		p.upvotes_count !== n.upvotes_count ||
		p.downvotes_count !== n.downvotes_count ||
		p.comments_count !== n.comments_count ||
		p.user_vote !== n.user_vote ||
		p.poll !== n.poll ||
		p.is_edited !== n.is_edited ||
		p.event_date !== n.event_date ||
		p.event_location !== n.event_location ||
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

	return true;
}

export const DispatchCard = memo(DispatchCardComponent, areEqual);
