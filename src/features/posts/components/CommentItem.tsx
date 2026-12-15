import { formatRelativeTime } from "@lib/date";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	ArrowDown,
	ArrowUp,
	CornerDownRight,
	Flag,
	MoreHorizontal,
	Pencil,
	Trash2,
} from "lucide-react-native";
import { Menu } from "panelui-native";
import { type RefObject, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	View,
} from "react-native";

import { DescriptionMarkdownEditor, MarkdownContent } from "@/components/ui";
import { UserRoleBadge } from "@/features/auth/components/UserRoleBadge";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import type { GuildId } from "@/features/guilds/types";
import { normalizePostMedia } from "@/features/posts/api";
import type { Comment } from "@/features/posts/types";
import {
	type CommentTreeNode,
	countSubtreeReplies,
	MAX_VISUAL_DEPTH,
} from "@/features/posts/utils/comment-tree";
import { useThemeColors } from "@/theme";

import { PostMediaCarousel } from "./PostMediaCarousel";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export interface CommentItemProps {
	node: CommentTreeNode;
	postAuthorId?: string;
	currentUserId?: string;
	currentUsername?: string | null;
	isSignedIn: boolean;
	collapsedIds: Record<string, boolean>;
	onToggleCollapse: (commentId: string) => void;
	editingCommentId: string | null;
	editingCommentContent: string;
	isSavingCommentEdit: boolean;
	onChangeEditingContent: (text: string) => void;
	onStartEdit: (comment: Comment) => void;
	onCancelEdit: () => void;
	onSaveEdit: () => void;
	onReply: (target: { id: string; username: string }) => void;
	onRequestDelete: (comment: Comment) => void;
	onRequestReport: (comment: Comment) => void;
	onVoteComment: (comment: Comment, vote: 1 | -1) => void;
	onOpenMedia: (mediaUrls: string[], index: number) => void;
	targetCommentId?: string;
	highlightedCommentId: string | null;
	targetCommentRef: RefObject<View | null>;
	onTargetCommentLayout: (commentId: string) => void;
	mentionGuild?: GuildId | null;
}

/**
 * Recursive threaded comment and reply item styled under Radical Monospace
 * Brutalism, rendering comment bodies with `MarkdownContent` and inline edits
 * with a manual-markdown `DescriptionMarkdownEditor`.
 */
export function CommentItem({
	node,
	postAuthorId,
	currentUserId,
	currentUsername,
	isSignedIn,
	collapsedIds,
	onToggleCollapse,
	editingCommentId,
	editingCommentContent,
	isSavingCommentEdit,
	onChangeEditingContent,
	onStartEdit,
	onCancelEdit,
	onSaveEdit,
	onReply,
	onRequestDelete,
	onRequestReport,
	onVoteComment,
	onOpenMedia,
	targetCommentId,
	highlightedCommentId,
	targetCommentRef,
	onTargetCommentLayout,
	mentionGuild = null,
}: CommentItemProps) {
	const colors = useThemeColors();
	const [menuOpen, setMenuOpen] = useState(false);
	const { comment, replies, depth } = node;
	const isCollapsed = Boolean(collapsedIds[comment.id]);
	const hiddenReplyCount = countSubtreeReplies(node);
	const isDeleted = Boolean(comment.is_deleted);
	const isAuthor = Boolean(
		currentUserId && currentUserId === comment.author_id,
	);
	const hasMenuOptions = isAuthor || (isSignedIn && !isAuthor);
	const isOp = Boolean(
		!isDeleted && postAuthorId && comment.author_id === postAuthorId,
	);
	const isEditing = editingCommentId === comment.id;

	const displayName = isDeleted
		? "[deleted]"
		: comment.author?.display_name || comment.author?.username || "Member";
	const initials = displayName.slice(0, 2).toUpperCase();
	const canIndentChildren = depth < MAX_VISUAL_DEPTH;
	const isTargetComment = targetCommentId === comment.id;
	const isHighlighted = highlightedCommentId === comment.id;
	const isEdited = Boolean(
		!isDeleted &&
		comment.updated_at &&
		comment.updated_at !== comment.created_at,
	);
	const mediaUrls = isDeleted ? [] : normalizePostMedia(comment);
	const score = (comment.upvotes_count ?? 0) - (comment.downvotes_count ?? 0);
	const isUpvoted = comment.user_vote === 1;
	const isDownvoted = comment.user_vote === -1;

	const handleAuthorPress = () => {
		if (!comment.author?.username) return;
		triggerHaptic();
		const isOwnCommenter =
			(Boolean(currentUserId) && comment.author_id === currentUserId) ||
			(Boolean(currentUsername) &&
				comment.author.username.toLowerCase() ===
					currentUsername?.toLowerCase());
		if (isOwnCommenter) {
			router.push("/(tabs)/profile");
		} else {
			router.push(`/u/${comment.author.username}` as never);
		}
	};

	return (
		<View
			ref={isTargetComment ? targetCommentRef : undefined}
			onLayout={
				isTargetComment
					? () => onTargetCommentLayout(comment.id)
					: undefined
			}
			className={`${
				depth === 0
					? "border-b-2 border-border/20 bg-background px-4 py-5"
					: "pt-4 pl-3.5"
			} ${
				isHighlighted
					? "border-2 border-neo-green-dark bg-neo-green/15"
					: ""
			}`}>
			{/* Comment Header */}
			<View className="flex-row items-start justify-between gap-3">
				<View className="min-w-0 flex-1 flex-row items-start gap-3">
					{!isDeleted && (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={`View @${comment.author?.username || displayName}'s profile`}
							onPress={handleAuthorPress}
							className={`${
								depth === 0 ? "size-8" : "size-7"
							} shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-secondary active:opacity-75`}>
							{comment.author?.avatar_url?.startsWith("http") ? (
								<ExpoImage
									source={{ uri: comment.author.avatar_url }}
									style={{ width: "100%", height: "100%" }}
									contentFit="cover"
								/>
							) : (
								<Text className="font-bold text-2xs text-foreground">
									{initials}
								</Text>
							)}
						</Pressable>
					)}

					<View className="min-w-0 flex-1">
						<View className="flex-row flex-wrap items-center gap-1.5">
							{isDeleted ? (
								<Text className="italic font-semibold text-xs text-muted-foreground">
									[deleted]
								</Text>
							) : (
								<Pressable
									onPress={handleAuthorPress}
									className="min-w-0 shrink active:opacity-75">
									<Text
										numberOfLines={1}
										className="font-bold text-xs tracking-wider text-foreground uppercase">
										@
										{comment.author?.username ||
											displayName}
									</Text>
								</Pressable>
							)}

							{isOp && (
								<View className="bg-primary px-1.5 py-0.5">
									<Text className="font-bold text-3xs tracking-widest text-primary-foreground uppercase">
										OP
									</Text>
								</View>
							)}

							{!isDeleted &&
								(comment.author?.role ||
									comment.author?.account_type) && (
									<UserRoleBadge
										role={comment.author?.role}
										accountType={
											comment.author?.account_type
										}
										size="sm"
									/>
								)}

							{!isDeleted && comment.author?.guild && (
								<GuildBadge
									guildId={comment.author.guild}
									size="sm"
								/>
							)}
						</View>

						<View className="mt-1 flex-row flex-wrap items-center gap-1.5">
							<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase tabular-nums">
								{formatRelativeTime(comment.created_at)}
							</Text>
							{isEdited && (
								<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase">
									· EDITED
								</Text>
							)}
						</View>
					</View>
				</View>

				{replies.length > 0 && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={
							isCollapsed
								? `Expand ${hiddenReplyCount} replies`
								: "Collapse thread"
						}
						onPress={() => onToggleCollapse(comment.id)}
						hitSlop={6}
						className="min-h-7 shrink-0 items-center justify-center border border-border bg-surface px-2 py-1 shadow-neo-xs active:translate-x-px active:translate-y-px">
						<Text className="font-bold text-2xs text-foreground tabular-nums">
							{isCollapsed ? `+${hiddenReplyCount}` : "−"}
						</Text>
					</Pressable>
				)}
			</View>

			{isCollapsed ? (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Expand collapsed thread"
					onPress={() => onToggleCollapse(comment.id)}
					className="mt-3 flex-row items-center gap-2 self-start border border-border/50 bg-secondary px-3 py-2 active:opacity-75">
					<Text className="font-mono text-2xs text-muted-foreground">
						Thread collapsed · {hiddenReplyCount}{" "}
						{hiddenReplyCount === 1 ? "reply" : "replies"} — tap to
						expand
					</Text>
				</Pressable>
			) : isDeleted ? (
				<View className="mt-3 border border-dashed border-border/35 bg-card/60 px-3 py-2.5">
					<Text className="italic font-mono text-xs text-muted-foreground select-text">
						[deleted]
					</Text>
				</View>
			) : (
				<>
					{depth > MAX_VISUAL_DEPTH && comment.reply_to_username && (
						<View className="mt-2.5 flex-row items-center gap-1.5 self-start border border-border/40 bg-secondary px-2 py-0.5">
							<CornerDownRight
								size={11}
								color={colors.mutedForeground}
							/>
							<Text className="font-mono text-2xs text-muted-foreground">
								@{comment.reply_to_username}
							</Text>
						</View>
					)}

					{isEditing ? (
						<View className="mt-3 border-2 border-border bg-card shadow-neo-sm">
							<DescriptionMarkdownEditor
								showToolbarActions={false}
								hideHeader
								mode="write"
								mentionScope="comment"
								mentionGuild={mentionGuild}
								value={editingCommentContent}
								onChangeText={onChangeEditingContent}
								rows={3}
								maxRows={8}
								autoGrow
								maxLength={2000}
								enableLinkPreviews={false}
								placeholder="Edit your comment..."
								autoFocus
								disabled={isSavingCommentEdit}
							/>
							<View className="flex-row items-center justify-between border-t-2 border-border bg-surface px-3 py-2">
								<Text className="font-mono text-3xs text-muted-foreground tabular-nums">
									{editingCommentContent.length}/2000
								</Text>
								<View className="flex-row items-center gap-2">
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Cancel editing comment"
										disabled={isSavingCommentEdit}
										onPress={() => {
											triggerHaptic();
											onCancelEdit();
										}}
										className="min-h-8 items-center justify-center border border-border bg-secondary px-3 py-1.5 active:opacity-75">
										<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
											CANCEL
										</Text>
									</Pressable>
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Save comment edit"
										disabled={
											isSavingCommentEdit ||
											(!editingCommentContent.trim() &&
												mediaUrls.length === 0)
										}
										onPress={onSaveEdit}
										className={`min-h-8 items-center justify-center border border-border bg-primary px-3.5 py-1.5 active:opacity-75 ${
											(!editingCommentContent.trim() &&
												mediaUrls.length === 0) ||
											isSavingCommentEdit
												? "opacity-50"
												: ""
										}`}>
										{isSavingCommentEdit ? (
											<ActivityIndicator
												size="small"
												color={colors.primaryForeground}
											/>
										) : (
											<Text className="font-bold text-2xs tracking-wider text-primary-foreground uppercase">
												SAVE
											</Text>
										)}
									</Pressable>
								</View>
							</View>
						</View>
					) : (
						<>
							{comment.content.trim().length > 0 && (
								<View className="mt-3">
									<MarkdownContent
										content={comment.content}
										fontSize={14}
										enableLinkPreviews={false}
										selectable
									/>
								</View>
							)}

							{mediaUrls.length > 0 && (
								<PostMediaCarousel
									mediaUrls={mediaUrls}
									height={180}
									maxHeight={300}
									onMediaPress={(index) =>
										onOpenMedia(mediaUrls, index)
									}
									className="mt-2.5"
								/>
							)}

							<View className="mt-3 flex-row flex-wrap items-center justify-between gap-2">
								<View
									className={`flex-row items-center border border-border bg-surface ${
										!isSignedIn ? "opacity-60" : ""
									}`}>
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Upvote comment"
										disabled={!isSignedIn}
										onPress={() => {
											triggerHaptic();
											onVoteComment(comment, 1);
										}}
										className={`h-7 w-7 cursor-pointer items-center justify-center ${
											isUpvoted
												? "bg-neo-green hover:opacity-90"
												: "hover:bg-secondary active:bg-secondary"
										}`}>
										<ArrowUp
											size={13}
											color={
												isUpvoted
													? colors.inkOnAccent
													: colors.foreground
											}
											strokeWidth={isUpvoted ? 3 : 2.2}
										/>
									</Pressable>

									<View className="h-7 min-w-8 items-center justify-center border-x border-border bg-card px-1.5">
										<Text className="font-display text-xs text-foreground tabular-nums">
											{score}
										</Text>
									</View>

									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Downvote comment"
										disabled={!isSignedIn}
										onPress={() => {
											triggerHaptic();
											onVoteComment(comment, -1);
										}}
										className={`h-7 w-7 cursor-pointer items-center justify-center ${
											isDownvoted
												? "bg-primary hover:opacity-90"
												: "hover:bg-secondary active:bg-secondary"
										}`}>
										<ArrowDown
											size={13}
											color={
												isDownvoted
													? colors.primaryForeground
													: colors.foreground
											}
											strokeWidth={isDownvoted ? 3 : 2.2}
										/>
									</Pressable>
								</View>

								<View className="flex-row items-center gap-1">
									{hasMenuOptions && (
										<Menu
											open={menuOpen}
											onOpenChange={setMenuOpen}>
											<Menu.Trigger>
												<Pressable
													accessibilityRole="button"
													accessibilityLabel="Comment options"
													hitSlop={6}
													className="min-h-8 items-center justify-center px-2 py-1.5 active:bg-secondary">
													<MoreHorizontal
														size={15}
														color={
															colors.mutedForeground
														}
														strokeWidth={2.3}
													/>
												</Pressable>
											</Menu.Trigger>
											<Menu.Content
												align="end"
												width={176}
												scrollable={false}
												className="rounded-none p-1.5 shadow-neo">
												<Menu.Background className="rounded-none border-2 border-border bg-surface" />

												{isAuthor && (
													<>
														<Menu.Item
															className="rounded-none py-2"
															icon={
																<Pencil
																	size={14}
																	color={
																		colors.foreground
																	}
																	strokeWidth={
																		2.3
																	}
																/>
															}
															onSelect={() => {
																triggerHaptic();
																onStartEdit(
																	comment,
																);
															}}>
															<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
																Edit
															</Text>
														</Menu.Item>

														<Menu.Separator className="my-1 bg-border/25" />

														<Menu.Item
															variant="destructive"
															className="rounded-none py-2"
															icon={
																<Trash2
																	size={14}
																	color={
																		colors.destructive
																	}
																	strokeWidth={
																		2.3
																	}
																/>
															}
															onSelect={() => {
																triggerHaptic();
																onRequestDelete(
																	comment,
																);
															}}>
															<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
																Delete
															</Text>
														</Menu.Item>
													</>
												)}

												{isSignedIn && !isAuthor && (
													<Menu.Item
														className="rounded-none py-2"
														icon={
															<Flag
																size={14}
																color={
																	colors.accent
																}
																strokeWidth={
																	2.3
																}
															/>
														}
														onSelect={() => {
															triggerHaptic();
															onRequestReport(
																comment,
															);
														}}>
														<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
															Report
														</Text>
													</Menu.Item>
												)}
											</Menu.Content>
										</Menu>
									)}

									<Pressable
										accessibilityRole="button"
										accessibilityLabel={`Reply to @${comment.author?.username || "member"}`}
										onPress={() => {
											triggerHaptic();
											onReply({
												id: comment.id,
												username:
													comment.author?.username ||
													"member",
											});
										}}
										className="min-h-8 flex-row items-center gap-1.5 px-2.5 py-1.5 active:bg-secondary">
										<CornerDownRight
											size={12}
											color={colors.foreground}
										/>
										<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
											REPLY
										</Text>
									</Pressable>
								</View>
							</View>
						</>
					)}
				</>
			)}

			{/* Nested Guide Tree */}
			{replies.length > 0 && !isCollapsed && (
				<View
					className={`mt-2.5 flex-row ${
						canIndentChildren
							? depth === 0
								? "ml-3.5"
								: "ml-2.5"
							: ""
					}`}>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Collapse thread branch"
						onPress={() => onToggleCollapse(comment.id)}
						hitSlop={6}
						className="w-5 items-center pt-2 active:opacity-60">
						<View className="w-0.5 flex-1 bg-border/30" />
					</Pressable>
					<View className="min-w-0 flex-1">
						{replies.map((childNode) => (
							<CommentItem
								key={childNode.comment.id}
								node={childNode}
								postAuthorId={postAuthorId}
								currentUserId={currentUserId}
								currentUsername={currentUsername}
								isSignedIn={isSignedIn}
								collapsedIds={collapsedIds}
								onToggleCollapse={onToggleCollapse}
								editingCommentId={editingCommentId}
								editingCommentContent={editingCommentContent}
								isSavingCommentEdit={isSavingCommentEdit}
								onChangeEditingContent={onChangeEditingContent}
								onStartEdit={onStartEdit}
								onCancelEdit={onCancelEdit}
								onSaveEdit={onSaveEdit}
								onReply={onReply}
								onRequestDelete={onRequestDelete}
								onRequestReport={onRequestReport}
								onVoteComment={onVoteComment}
								onOpenMedia={onOpenMedia}
								targetCommentId={targetCommentId}
								highlightedCommentId={highlightedCommentId}
								targetCommentRef={targetCommentRef}
								onTargetCommentLayout={onTargetCommentLayout}
								mentionGuild={mentionGuild}
							/>
						))}
					</View>
				</View>
			)}
		</View>
	);
}
