import { useAuthStore } from "@auth/store";
import { formatRelativeTime } from "@lib/date";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import {
	ArrowDown,
	ArrowLeft,
	ArrowUp,
	Bookmark,
	FileQuestion,
	Flag,
	Lock,
	MessageSquare,
	MoreHorizontal,
	PenSquare,
	Share2,
	Shield,
	ShieldAlert,
	Trash2,
} from "lucide-react-native";
import type { MarkdownEditorHandle } from "panelui-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Keyboard,
	Platform,
	Pressable,
	RefreshControl,
	type ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	hasStandaloneMarkdownLink,
	KeyboardAvoidingContainer,
	KeyboardAwareScrollView,
	LinkPreviewList,
	MarkdownContent,
	MobileAlertSheet,
	MobileSheet,
	NeoButton,
	NetworkErrorCard,
	shouldShowLinkPreview,
	TerminalCodeViewport,
} from "@/components/ui";
import { UserRoleBadge } from "@/features/auth/components/UserRoleBadge";
import { canManagePost } from "@/features/auth/permissions";
import { DispatchBannerHeader } from "@/features/dispatch/components/DispatchBannerHeader";
import { DispatchComposerModal } from "@/features/dispatch/components/DispatchComposerModal";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import { SharePostModal } from "@/features/messages/components/SharePostModal";
import { ReportModal } from "@/features/moderation/components/ReportModal";
import {
	addPostComment,
	deleteComment,
	deletePost,
	editComment,
	fetchPostById,
	fetchPostComments,
	isPostEdited,
	normalizePostMedia,
	normalizePostTags,
	type PostAccessStatus,
	voteComment,
	votePost,
} from "@/features/posts/api";
import { useBookmarksStore } from "@/features/posts/bookmarks";
import { CommentComposer } from "@/features/posts/components/CommentComposer";
import { CommentItem } from "@/features/posts/components/CommentItem";
import { PostComposerModal } from "@/features/posts/components/PostComposerModal";
import { PostMediaCarousel } from "@/features/posts/components/PostMediaCarousel";
import { PostMediaLightboxModal } from "@/features/posts/components/PostMediaLightboxModal";
import { PostPollCard } from "@/features/posts/components/PostPollCard";
import {
	patchPostInFeedCaches,
	removePostFromFeedCaches,
	replacePostInFeedCaches,
} from "@/features/posts/queries";
import type { Comment, Post } from "@/features/posts/types";
import {
	buildCommentTree,
	type CommentSort,
	sortCommentTree,
} from "@/features/posts/utils/comment-tree";
import { formatHashtag } from "@/features/posts/utils/search-filter";
import { getExcludedUserIds, useSocialStore } from "@/features/social";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";
import { ensureReadableColor, ThemedStatusBar, useThemeColors } from "@/theme";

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

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export default function PostDetailScreen() {
	const colors = useThemeColors();
	const insets = useSafeAreaInsets();
	const { isWideViewport } = useResponsiveLayout();
	const params = useLocalSearchParams<{
		id: string | string[];
		commentId?: string | string[];
		section?: string | string[];
	}>();
	const id = Array.isArray(params.id) ? params.id[0] : params.id;
	const targetCommentId = Array.isArray(params.commentId)
		? params.commentId[0]
		: params.commentId;
	const targetSection = Array.isArray(params.section)
		? params.section[0]
		: params.section;
	const shouldScrollToComments =
		targetSection === "comments" && !targetCommentId;
	const scrollViewRef = useRef<ScrollView>(null);
	const commentsSectionRef = useRef<View>(null);
	const targetCommentRef = useRef<View>(null);
	const composerEditorRef = useRef<MarkdownEditorHandle | null>(null);
	const hasScrolledToTargetRef = useRef<string | null>(null);
	const hasScrolledToCommentsRef = useRef<string | null>(null);

	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const isBookmarked = useBookmarksStore((s) =>
		id ? Boolean(s.bookmarkedIds[id]) : false,
	);
	const toggleBookmark = useBookmarksStore((s) => s.toggleBookmark);

	const userId = user?.id;
	const userGuild = profile?.guild;
	const isAdmin = profile?.role === "admin";

	const [post, setPost] = useState<Post | null>(null);
	const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
	const [commentLightbox, setCommentLightbox] = useState<{
		urls: string[];
		index: number;
	} | null>(null);
	const [comments, setComments] = useState<Comment[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [accessStatus, setAccessStatus] =
		useState<PostAccessStatus>("accessible");
	const [replyText, setReplyText] = useState("");
	const [replyMediaUrls, setReplyMediaUrls] = useState<string[]>([]);
	const [isSubmittingReply, setIsSubmittingReply] = useState(false);
	const [replyingTo, setReplyingTo] = useState<{
		id: string;
		username: string;
	} | null>(null);
	const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>(
		{},
	);
	const [expiredHighlightId, setExpiredHighlightId] = useState<string | null>(
		null,
	);
	const [prevTargetCommentId, setPrevTargetCommentId] =
		useState(targetCommentId);
	const [reloadTick, setReloadTick] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [isMenuOpen, setIsMenuOpen] = useState(false);
	const [isEditOpen, setIsEditOpen] = useState(false);
	const [isDeleteOpen, setIsDeleteOpen] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const [isPostReportOpen, setIsPostReportOpen] = useState(false);
	const [isShareOpen, setIsShareOpen] = useState(false);
	const [commentToReport, setCommentToReport] = useState<Comment | null>(
		null,
	);
	const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
	const [editingCommentId, setEditingCommentId] = useState<string | null>(
		null,
	);
	const [editingCommentContent, setEditingCommentContent] = useState("");
	const [isSavingCommentEdit, setIsSavingCommentEdit] = useState(false);
	const [commentToDelete, setCommentToDelete] = useState<Comment | null>(
		null,
	);
	const [isDeletingComment, setIsDeletingComment] = useState(false);
	const [commentSort, setCommentSort] = useState<CommentSort>("top");
	const [isRefreshing, setIsRefreshing] = useState(false);

	const blockedIds = useSocialStore((s) => s.blockedIds);
	const blockedByIds = useSocialStore((s) => s.blockedByIds);
	const excludedUserIds = useMemo(
		() => getExcludedUserIds(blockedIds, blockedByIds),
		[blockedIds, blockedByIds],
	);

	const visibleComments = useMemo(() => {
		if (excludedUserIds.size === 0) return comments;
		return comments.filter((c) => !excludedUserIds.has(c.author_id));
	}, [comments, excludedUserIds]);

	const commentTree = useMemo(
		() => sortCommentTree(buildCommentTree(visibleComments), commentSort),
		[visibleComments, commentSort],
	);

	if (targetCommentId !== prevTargetCommentId) {
		setPrevTargetCommentId(targetCommentId);
		setExpiredHighlightId(null);
		if (targetCommentId) {
			setCollapsedIds({});
		}
	}

	const hasTargetComment = Boolean(
		targetCommentId && comments.some((c) => c.id === targetCommentId),
	);
	const highlightedCommentId =
		hasTargetComment && expiredHighlightId !== targetCommentId
			? (targetCommentId ?? null)
			: null;

	useEffect(() => {
		if (!hasTargetComment || !targetCommentId) return;

		const timer = setTimeout(() => {
			setExpiredHighlightId(targetCommentId);
		}, 2800);

		return () => clearTimeout(timer);
	}, [hasTargetComment, targetCommentId]);

	useEffect(() => {
		const showEvent =
			Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
		const hideEvent =
			Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

		const showSub = Keyboard.addListener(showEvent, () => {
			setIsKeyboardVisible(true);
		});
		const hideSub = Keyboard.addListener(hideEvent, () => {
			setIsKeyboardVisible(false);
		});

		return () => {
			showSub.remove();
			hideSub.remove();
		};
	}, []);

	const toggleCollapse = useCallback((commentId: string) => {
		triggerHaptic();
		setCollapsedIds((prev) => ({
			...prev,
			[commentId]: !prev[commentId],
		}));
	}, []);

	const scrollToCommentsSection = useCallback((animated = true) => {
		requestAnimationFrame(() => {
			try {
				const commentsNode = commentsSectionRef.current;
				const scrollNode = scrollViewRef.current;
				if (commentsNode && scrollNode) {
					commentsNode.measureLayout(
						scrollNode as unknown as number,
						(_x, y) => {
							scrollViewRef.current?.scrollTo({
								y: Math.max(0, y - 12),
								animated,
							});
						},
						() => {},
					);
				}
			} catch {
				// Ignore layout measurement errors on unsupported platforms
			}
		});
	}, []);

	useEffect(() => {
		if (!shouldScrollToComments || !id || isLoading || post?.id !== id) {
			return;
		}
		if (hasScrolledToCommentsRef.current === id) {
			return;
		}
		hasScrolledToCommentsRef.current = id;
		scrollToCommentsSection(true);
		const timer = setTimeout(() => {
			scrollToCommentsSection(true);
		}, 120);
		return () => clearTimeout(timer);
	}, [
		shouldScrollToComments,
		id,
		isLoading,
		post?.id,
		scrollToCommentsSection,
	]);

	const handleTargetCommentLayout = useCallback((commentId: string) => {
		if (hasScrolledToTargetRef.current === commentId) {
			return;
		}
		hasScrolledToTargetRef.current = commentId;
		requestAnimationFrame(() => {
			try {
				const targetNode = targetCommentRef.current;
				const scrollNode = scrollViewRef.current;
				if (targetNode && scrollNode) {
					targetNode.measureLayout(
						scrollNode as unknown as number,
						(_x, y) => {
							scrollViewRef.current?.scrollTo({
								y: Math.max(0, y - 96),
								animated: true,
							});
						},
						() => {},
					);
				}
			} catch {
				// Ignore layout measurement errors on unsupported platforms
			}
		});
	}, []);

	const handleGoBack = () => {
		triggerHaptic();
		if (router.canGoBack()) {
			router.back();
		} else {
			router.replace("/(tabs)");
		}
	};

	const handleConfirmDelete = async () => {
		if (!post) return;
		setIsDeleting(true);
		try {
			await deletePost(post.id);
			removePostFromFeedCaches(post.id);
			setIsDeleteOpen(false);
			toast.success("Post deleted");
			handleGoBack();
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e.message || "Failed to delete post.");
		} finally {
			setIsDeleting(false);
		}
	};

	const handleRetry = () => {
		setReloadTick((prev) => prev + 1);
	};

	const handlePullRefresh = async () => {
		if (!id || isRefreshing) return;
		setIsRefreshing(true);
		try {
			const res = await fetchPostById(id, userId, userGuild, isAdmin);
			setAccessStatus(res.accessStatus);
			if (res.post) {
				setPost(res.post);
				const comms = await fetchPostComments(id, userId);
				setComments(comms);
			}
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to refresh post.");
		} finally {
			setIsRefreshing(false);
		}
	};

	useEffect(() => {
		if (!id) return;
		let cancelled = false;

		const loadPostData = async () => {
			setIsLoading(true);
			setError(null);
			try {
				const res = await fetchPostById(id, userId, userGuild, isAdmin);
				if (cancelled) return;
				setAccessStatus(res.accessStatus);
				if (res.post) {
					setPost(res.post);
					const comms = await fetchPostComments(id, userId);
					if (cancelled) return;
					setComments(comms);
				} else {
					setPost(null);
				}
			} catch (err: unknown) {
				if (cancelled) return;
				const e = err as Error;
				setError(
					e.message ||
						"Unable to reach the server. Check your connection and try again.",
				);
			} finally {
				if (!cancelled) {
					setIsLoading(false);
				}
			}
		};

		queueMicrotask(() => {
			if (!cancelled) {
				void loadPostData();
			}
		});

		return () => {
			cancelled = true;
		};
	}, [id, userId, userGuild, isAdmin, reloadTick]);

	const handleVote = async (targetVote: 1 | -1) => {
		if (!post || !user?.id) return;
		triggerHaptic();

		const currentVote = post.user_vote || 0;
		const nextVote = currentVote === targetVote ? 0 : targetVote;

		let newUp = post.upvotes_count;
		let newDown = post.downvotes_count;

		if (currentVote === 1) newUp = Math.max(0, newUp - 1);
		if (currentVote === -1) newDown = Math.max(0, newDown - 1);

		if (nextVote === 1) newUp += 1;
		if (nextVote === -1) newDown += 1;

		const previousPost = post;
		setPost({
			...post,
			upvotes_count: newUp,
			downvotes_count: newDown,
			user_vote: nextVote,
		});
		patchPostInFeedCaches(post.id, {
			upvotes_count: newUp,
			downvotes_count: newDown,
			user_vote: nextVote,
		});

		try {
			const res = await votePost(post.id, user.id, targetVote);
			setPost((prev) =>
				prev
					? {
							...prev,
							upvotes_count: res.upvotes_count,
							downvotes_count: res.downvotes_count,
							user_vote: res.user_vote,
						}
					: null,
			);
			patchPostInFeedCaches(post.id, {
				upvotes_count: res.upvotes_count,
				downvotes_count: res.downvotes_count,
				user_vote: res.user_vote,
			});
			if (user.id === post.author_id) {
				void useAuthStore.getState().refreshUserData();
			}
		} catch (err: unknown) {
			setPost(previousPost);
			patchPostInFeedCaches(post.id, {
				upvotes_count: previousPost.upvotes_count,
				downvotes_count: previousPost.downvotes_count,
				user_vote: previousPost.user_vote,
			});
			const e = err as Error;
			toast.error(e.message || "Failed to record vote.");
		}
	};

	const handleOpenShare = () => {
		if (!post) return;
		triggerHaptic();
		setIsShareOpen(true);
	};

	const handleSendReply = async () => {
		if (
			(!replyText.trim() && replyMediaUrls.length === 0) ||
			!post ||
			!user?.id
		) {
			return;
		}
		triggerHaptic();
		setIsSubmittingReply(true);

		const author = {
			id: user.id,
			username:
				profile?.username || user.email?.split("@")[0] || "member",
			display_name:
				profile?.display_name || profile?.username || "Member",
			avatar_url: profile?.avatar_url || null,
			email: profile?.email || user.email,
			role: profile?.role || "user",
			account_type: profile?.account_type ?? "student",
			guild: profile?.guild || null,
		};

		try {
			const created = await addPostComment(
				post.id,
				author,
				replyText.trim(),
				replyingTo?.id,
				replyingTo?.username,
				replyMediaUrls,
			);
			setComments((prev) => [...prev, created]);
			setPost((prev) =>
				prev
					? { ...prev, comments_count: prev.comments_count + 1 }
					: null,
			);
			setReplyText("");
			setReplyMediaUrls([]);
			setReplyingTo(null);
			setTimeout(() => {
				scrollViewRef.current?.scrollToEnd({ animated: true });
			}, 100);
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e.message || "Failed to send comment.");
		} finally {
			setIsSubmittingReply(false);
		}
	};

	const handleVoteComment = useCallback(
		async (targetComment: Comment, targetVote: 1 | -1) => {
			if (!userId) return;
			triggerHaptic();

			const currentVote = targetComment.user_vote || 0;
			const nextVote = currentVote === targetVote ? 0 : targetVote;
			const prevUp = targetComment.upvotes_count ?? 0;
			const prevDown = targetComment.downvotes_count ?? 0;
			const newUp =
				Math.max(0, prevUp - (currentVote === 1 ? 1 : 0)) +
				(nextVote === 1 ? 1 : 0);
			const newDown =
				Math.max(0, prevDown - (currentVote === -1 ? 1 : 0)) +
				(nextVote === -1 ? 1 : 0);

			setComments((prev) =>
				prev.map((c) =>
					c.id === targetComment.id
						? {
								...c,
								upvotes_count: newUp,
								downvotes_count: newDown,
								user_vote: nextVote,
							}
						: c,
				),
			);

			try {
				const res = await voteComment(
					targetComment.id,
					userId,
					targetVote,
				);
				setComments((prev) =>
					prev.map((c) =>
						c.id === targetComment.id
							? {
									...c,
									upvotes_count: res.upvotes_count,
									downvotes_count: res.downvotes_count,
									user_vote: res.user_vote,
								}
							: c,
					),
				);
				if (userId === targetComment.author_id) {
					void useAuthStore.getState().refreshUserData();
				}
			} catch (err: unknown) {
				setComments((prev) =>
					prev.map((c) =>
						c.id === targetComment.id
							? {
									...c,
									upvotes_count: prevUp,
									downvotes_count: prevDown,
									user_vote: currentVote,
								}
							: c,
					),
				);
				const e = err as Error;
				toast.error(e.message || "Failed to record comment vote.");
			}
		},
		[userId],
	);

	const handleSaveCommentEdit = async () => {
		if (!editingCommentId) return;
		const targetComment = comments.find((c) => c.id === editingCommentId);
		const hasMedia = targetComment
			? normalizePostMedia(targetComment).length > 0
			: false;
		if (!editingCommentContent.trim() && !hasMedia) return;
		setIsSavingCommentEdit(true);
		try {
			const updated = await editComment(
				editingCommentId,
				editingCommentContent.trim(),
				hasMedia,
			);
			setComments((prev) =>
				prev.map((c) =>
					c.id === editingCommentId ? { ...c, ...updated } : c,
				),
			);
			setEditingCommentId(null);
			setEditingCommentContent("");
			triggerHaptic();
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e.message || "Failed to edit comment.");
		} finally {
			setIsSavingCommentEdit(false);
		}
	};

	const handleConfirmDeleteComment = async () => {
		if (!commentToDelete) return;
		const targetId = commentToDelete.id;
		setIsDeletingComment(true);
		try {
			const res = await deleteComment(targetId);
			if (res.mode === "soft") {
				setComments((prev) =>
					prev.map((c) =>
						c.id === targetId
							? {
									...c,
									is_deleted: true,
									content: "",
									image_url: null,
									image_urls: [],
									updated_at: new Date().toISOString(),
								}
							: c,
					),
				);
			} else {
				setComments((prev) => prev.filter((c) => c.id !== targetId));
			}
			setPost((prev) =>
				prev
					? {
							...prev,
							comments_count: Math.max(
								0,
								prev.comments_count - 1,
							),
						}
					: null,
			);
			setCommentToDelete(null);
			triggerHaptic();
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e.message || "Failed to delete comment.");
		} finally {
			setIsDeletingComment(false);
		}
	};

	if (!isLoading && !post && !error) {
		if (accessStatus === "unauthenticated") {
			return (
				<View
					style={{ flex: 1, backgroundColor: colors.background }}
					className="flex-1 bg-background">
					<ThemedStatusBar />
					<View
						style={{ paddingTop: Math.max(insets.top, 16) + 4 }}
						className="flex-row items-center justify-between border-b-2 border-border bg-card px-4 pb-3 shadow-neo-sm">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Return to feed"
							onPress={handleGoBack}
							hitSlop={8}
							className="size-10 items-center justify-center border-2 border-border bg-secondary shadow-neo-sm active:translate-x-px active:translate-y-px">
							<ArrowLeft
								size={18}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
						<View className="mx-2 flex-1 items-center">
							<Text
								numberOfLines={1}
								className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
								POST // CLASSIFIED
							</Text>
							<Text
								numberOfLines={1}
								className="font-display text-sm tracking-tight text-foreground uppercase">
								RESTRICTED CONTENT
							</Text>
						</View>
						<View className="size-10" />
					</View>
					<View
						style={{
							flex: 1,
							paddingBottom: Math.max(insets.bottom, 16),
						}}
						className="flex-1 items-center justify-center p-6">
						<View className="w-full max-w-md items-center border-2 border-border bg-card p-6 shadow-neo">
							<View className="size-14 items-center justify-center border-2 border-border bg-muted">
								<Lock
									size={28}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
							</View>
							<Text className="mt-4 text-center font-display text-xl text-foreground uppercase">
								SIGN IN TO VIEW
							</Text>
							<Text className="mt-2 text-center font-mono text-xs leading-relaxed text-muted-foreground">
								This is a house-restricted post. Sign in with
								your user account to verify clearance and view
								its contents.
							</Text>
							<NeoButton
								variant="primary"
								size="md"
								className="mt-6 w-full"
								onPress={() => {
									triggerHaptic();
									router.push("/(auth)/sign-in" as any);
								}}>
								SIGN IN
							</NeoButton>
							<NeoButton
								variant="secondary"
								size="md"
								className="mt-2.5 w-full"
								onPress={handleGoBack}>
								RETURN TO FEED
							</NeoButton>
						</View>
					</View>
				</View>
			);
		}

		if (accessStatus === "restricted") {
			return (
				<View
					style={{ flex: 1, backgroundColor: colors.background }}
					className="flex-1 bg-background">
					<ThemedStatusBar />
					<View
						style={{ paddingTop: Math.max(insets.top, 16) + 4 }}
						className="flex-row items-center justify-between border-b-2 border-border bg-card px-4 pb-3 shadow-neo-sm">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Return to feed"
							onPress={handleGoBack}
							hitSlop={8}
							className="size-10 items-center justify-center border-2 border-border bg-secondary shadow-neo-sm active:translate-x-px active:translate-y-px">
							<ArrowLeft
								size={18}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
						<View className="mx-2 flex-1 items-center">
							<Text
								numberOfLines={1}
								className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
								POST // CLASSIFIED
							</Text>
							<Text
								numberOfLines={1}
								className="font-display text-sm tracking-tight text-foreground uppercase">
								HOUSE CLEARANCE REQUIRED
							</Text>
						</View>
						<View className="size-10" />
					</View>
					<View
						style={{
							flex: 1,
							paddingBottom: Math.max(insets.bottom, 16),
						}}
						className="flex-1 items-center justify-center p-6">
						<View className="w-full max-w-md items-center border-2 border-border bg-card p-6 shadow-neo">
							<View className="size-14 items-center justify-center border-2 border-border bg-muted">
								<Shield
									size={28}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
							</View>
							<Text className="mt-4 text-center font-display text-xl text-foreground uppercase">
								HOUSE-RESTRICTED POST
							</Text>
							<Text className="mt-2 text-center font-mono text-xs leading-relaxed text-muted-foreground">
								This post is exclusive to verified members of
								this house. Only members of that house can view
								its contents. Your current house affiliation
								does not grant clearance.
							</Text>
							<NeoButton
								variant="primary"
								size="md"
								className="mt-6 w-full"
								onPress={handleGoBack}>
								GO BACK
							</NeoButton>
						</View>
					</View>
				</View>
			);
		}

		// accessStatus === "not_found" or other fallback
		return (
			<View
				style={{ flex: 1, backgroundColor: colors.background }}
				className="flex-1 bg-background">
				<ThemedStatusBar />
				<View
					style={{ paddingTop: Math.max(insets.top, 16) + 4 }}
					className="flex-row items-center justify-between border-b-2 border-border bg-card px-4 pb-3 shadow-neo-sm">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Return to feed"
						onPress={handleGoBack}
						hitSlop={8}
						className="size-10 items-center justify-center border-2 border-border bg-secondary shadow-neo-sm active:translate-x-px active:translate-y-px">
						<ArrowLeft
							size={18}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					</Pressable>
					<View className="mx-2 flex-1 items-center">
						<Text
							numberOfLines={1}
							className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
							POST // 404
						</Text>
						<Text
							numberOfLines={1}
							className="font-display text-sm tracking-tight text-foreground uppercase">
							NOT FOUND
						</Text>
					</View>
					<View className="size-10" />
				</View>
				<View
					style={{
						flex: 1,
						paddingBottom: Math.max(insets.bottom, 16),
					}}
					className="flex-1 items-center justify-center p-6">
					<View className="w-full max-w-md items-center border-2 border-border bg-card p-6 shadow-neo">
						<View className="size-14 items-center justify-center border-2 border-border bg-muted">
							<FileQuestion
								size={28}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</View>
						<Text className="mt-4 text-center font-display text-xl text-foreground uppercase">
							POST DELETED OR NOT FOUND
						</Text>
						<Text className="mt-2 text-center font-mono text-xs leading-relaxed text-muted-foreground">
							The post you are attempting to access has been
							removed or does not exist.
						</Text>
						<NeoButton
							variant="primary"
							size="md"
							className="mt-6 w-full"
							onPress={handleGoBack}>
							RETURN TO FEED
						</NeoButton>
					</View>
				</View>
			</View>
		);
	}

	const authorDisplayName =
		post?.author?.display_name || post?.author?.username || "Member";
	const authorUsername = (post?.author?.username || "anon").toUpperCase();
	const authorInitials = (authorDisplayName || "MB")
		.slice(0, 2)
		.toUpperCase();
	const isUpvoted = post?.user_vote === 1;
	const isDownvoted = post?.user_vote === -1;
	const score = (post?.upvotes_count || 0) - (post?.downvotes_count || 0);
	const canManage = post
		? canManagePost(post, user?.id, profile?.role, profile?.guild)
		: false;
	const edited = post ? isPostEdited(post) : false;
	const isAdminModAction = Boolean(
		post &&
		(profile?.role === "admin" ||
			profile?.role === "mod" ||
			profile?.role === "house_mod") &&
		user?.id !== post.author_id,
	);

	const normalizedTags = normalizePostTags(post?.tags);
	const mediaUrls = normalizePostMedia(post);
	const enableLinkPreviews = mediaUrls.length === 0;
	const showLinkPreview = shouldShowLinkPreview(
		post?.content ?? "",
		!enableLinkPreviews,
	);
	const hasInlineLinkPreview =
		enableLinkPreviews && hasStandaloneMarkdownLink(post?.content ?? "");

	const guildId = post?.guild || post?.author?.guild;
	const guildMeta = guildId ? GUILD_META[guildId] : undefined;
	const houseMentionGuild =
		post?.visibility === "house" ? guildId || null : null;

	return (
		<KeyboardAvoidingContainer
			style={{ flex: 1, backgroundColor: colors.background }}
			className="flex-1 bg-background">
			<ThemedStatusBar />

			{/* Top App Bar */}
			<View
				style={{ paddingTop: Math.max(insets.top, 8) }}
				className="border-b-2 border-border bg-background">
				<View className="flex-row items-center justify-between px-4 py-2.5">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Return to feed"
						onPress={handleGoBack}
						hitSlop={8}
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
						{authorDisplayName}'S POST
					</Text>

					{canManage || Boolean(user) ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Post options"
							onPress={() => {
								triggerHaptic();
								setIsMenuOpen(true);
							}}
							hitSlop={8}
							className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
							<MoreHorizontal
								size={16}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
					) : (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Share post"
							onPress={handleOpenShare}
							hitSlop={8}
							className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
							<Share2
								size={15}
								color={colors.foreground}
								strokeWidth={2.3}
							/>
						</Pressable>
					)}
				</View>
			</View>

			{isLoading ? (
				<View
					style={{ flex: 1 }}
					className="flex-1 items-center justify-center">
					<ActivityIndicator size="large" color={colors.foreground} />
				</View>
			) : post ? (
				<View style={{ flex: 1 }} className="flex-1">
					<KeyboardAwareScrollView
						ref={scrollViewRef}
						avoidKeyboard={false}
						style={{ flex: 1 }}
						className="flex-1"
						contentContainerStyle={{
							flexGrow: 1,
							paddingBottom: 24,
						}}
						refreshControl={
							<RefreshControl
								refreshing={isRefreshing}
								onRefresh={() => void handlePullRefresh()}
								tintColor={colors.foreground}
							/>
						}
						showsVerticalScrollIndicator={false}
						keyboardShouldPersistTaps="handled">
						{post.post_type === "dispatch" && (
							<DispatchBannerHeader
								guild={post.guild}
								hasEvent={Boolean(
									post.event_date || post.event_location,
								)}
							/>
						)}

						{/* Author & Classification Bar */}
						<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-4 py-3">
							<Pressable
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
								className="min-w-0 flex-1 flex-row items-center gap-3 pr-2 active:opacity-75">
								<View
									className={`size-10 shrink-0 items-center justify-center overflow-hidden border-2 border-border ${guildMeta?.bg ?? "bg-primary"}`}>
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
											{guildMeta?.badge ?? authorInitials}
										</Text>
									)}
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
											accountType={
												post.author?.account_type
											}
											isVerified={
												post.author?.is_verified
											}
											guild={
												post.author?.guild || post.guild
											}
											size="sm"
										/>
									</View>
									<Text className="mt-0.5 font-mono text-2xs tracking-wider text-muted-foreground uppercase tabular-nums">
										{formatRelativeTime(post.created_at)}
										{edited ? " · EDITED" : ""}
									</Text>
								</View>
							</Pressable>

							<View className="shrink-0 flex-row items-center gap-1.5">
								{post.visibility === "house" &&
									(() => {
										const houseBadgeColor =
											ensureReadableColor(
												colors.green,
												colors.primary,
											);
										return (
											<View className="flex-row items-center gap-1 border border-border bg-primary px-1.5 py-0.5">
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
								{post.author?.guild && (
									<GuildBadge
										guildId={post.author.guild}
										size="sm"
									/>
								)}
							</View>
						</View>

						{/* Editorial Body */}
						<View className="bg-card px-4 pt-5 pb-5">
							<Text className="font-display text-2xl leading-tight tracking-tight text-foreground uppercase sm:text-3xl">
								{post.title}
							</Text>

							{post.content.trim().length > 0 && (
								<>
									<MarkdownContent
										content={post.content}
										hideStandaloneUrls={
											showLinkPreview &&
											!hasInlineLinkPreview
										}
										enableLinkPreviews={enableLinkPreviews}
										fontSize={isWideViewport ? 15 : 14}
										selectable
										className="mt-3.5"
									/>

									{!hasInlineLinkPreview && (
										<LinkPreviewList
											text={post.content}
											hasMedia={mediaUrls.length > 0}
											className="mt-4"
										/>
									)}
								</>
							)}

							{/* Terminal Code Viewport */}
							{post.code_snippet && (
								<TerminalCodeViewport
									code={post.code_snippet}
									language={post.code_language}
									className="my-4"
								/>
							)}

							{/* Media Carousel */}
							{mediaUrls.length > 0 && (
								<PostMediaCarousel
									mediaUrls={mediaUrls}
									height={isWideViewport ? 360 : 280}
									maxHeight={isWideViewport ? 560 : 480}
									onMediaPress={(index) =>
										setLightboxIndex(index)
									}
									className="my-4"
								/>
							)}

							{/* Poll */}
							{post.poll && (
								<PostPollCard
									poll={post.poll}
									onPollUpdated={(updatedPoll) =>
										setPost((prev) =>
											prev
												? { ...prev, poll: updatedPoll }
												: null,
										)
									}
									className="my-4"
								/>
							)}

							{/* Post Tags */}
							{normalizedTags.length > 0 && (
								<View className="mt-3.5 flex-row flex-wrap items-center gap-1.5">
									{normalizedTags.map((tag) => {
										const formattedTag = formatHashtag(tag);
										if (!formattedTag) return null;
										return (
											<Pressable
												key={tag}
												accessibilityRole="button"
												accessibilityLabel={`Search tag ${formattedTag}`}
												onPress={() => {
													triggerHaptic();
													router.push({
														pathname:
															"/(tabs)/search",
														params: {
															q: formattedTag,
														},
													} as any);
												}}
												className="border border-border/60 bg-surface px-2.5 py-0.5 active:bg-neo-green">
												<Text className="font-mono text-2xs tracking-wider text-foreground uppercase">
													{formattedTag}
												</Text>
											</Pressable>
										);
									})}
								</View>
							)}
						</View>

						{/* Docked Structural Engagement Rail */}
						<View className="flex-row items-stretch justify-between border-t-2 border-border bg-surface">
							<View className="flex-row items-stretch">
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Upvote"
									onPress={() => handleVote(1)}
									className={`h-11 w-12 items-center justify-center border-r-2 border-border ${
										isUpvoted
											? "bg-neo-green"
											: "active:bg-secondary"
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

								<View className="min-w-12 items-center justify-center border-r-2 border-border bg-card px-2.5">
									<Text className="font-display text-sm text-foreground tabular-nums">
										{score}
									</Text>
								</View>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Downvote"
									onPress={() => handleVote(-1)}
									className={`h-11 w-12 items-center justify-center border-r-2 border-border ${
										isDownvoted
											? "bg-primary"
											: "active:bg-secondary"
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
									accessibilityLabel="Jump to comments"
									onPress={() => {
										triggerHaptic();
										scrollToCommentsSection(true);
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
								</Pressable>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel={
										isBookmarked
											? "Remove bookmark"
											: "Save post"
									}
									onPress={() => {
										if (!user?.id || !post) return;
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
									className={`h-11 w-11 items-center justify-center border-l-2 border-border ${
										isBookmarked
											? "bg-neo-yellow"
											: "active:bg-secondary"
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
								</Pressable>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Share post"
									onPress={handleOpenShare}
									className="h-11 w-11 items-center justify-center border-l-2 border-border active:bg-secondary">
									<Share2
										size={15}
										color={colors.foreground}
										strokeWidth={2.2}
									/>
								</Pressable>
							</View>
						</View>

						{/* Responses Stream Header */}
						<View
							ref={commentsSectionRef}
							collapsable={false}
							onLayout={() => {
								if (
									shouldScrollToComments &&
									id &&
									hasScrolledToCommentsRef.current !== id
								) {
									hasScrolledToCommentsRef.current = id;
									scrollToCommentsSection(true);
								}
							}}
							className="flex-row items-center justify-between border-y-2 border-border bg-card px-4 py-3.5">
							<Text className="font-ndot-caps text-xs tracking-wider text-foreground uppercase">
								RESPONSES ({comments.length})
							</Text>
							<View className="flex-row overflow-hidden border-2 border-border bg-surface">
								{(["top", "new", "old"] as CommentSort[]).map(
									(sortKey, idx) => {
										const active = commentSort === sortKey;
										return (
											<Pressable
												key={sortKey}
												accessibilityRole="tab"
												accessibilityState={{
													selected: active,
												}}
												onPress={() => {
													triggerHaptic();
													setCommentSort(sortKey);
												}}
												className={`px-3 py-1.5 ${
													idx < 2
														? "border-r-2 border-border"
														: ""
												} ${
													active
														? "bg-primary"
														: "bg-surface active:bg-secondary"
												}`}>
												<Text
													className={`font-bold text-2xs tracking-widest uppercase ${
														active
															? "text-primary-foreground"
															: "text-foreground"
													}`}>
													{sortKey}
												</Text>
											</Pressable>
										);
									},
								)}
							</View>
						</View>

						{/* Comments Tree */}
						{comments.length === 0 ? (
							<View className="px-4 py-8">
								<View className="items-center justify-center border-2 border-dashed border-border/35 bg-card px-6 py-8">
									<MessageSquare
										size={24}
										color={colors.foreground}
										strokeWidth={1.8}
									/>
									<Text className="mt-3 text-center font-display text-sm tracking-tight text-foreground uppercase">
										NO RESPONSES RECORDED
									</Text>
									<Text className="mt-1 text-center font-mono text-xs text-muted-foreground">
										Be the first user to respond to this
										post.
									</Text>
								</View>
							</View>
						) : (
							<View>
								{commentTree.map((rootNode) => (
									<CommentItem
										key={rootNode.comment.id}
										node={rootNode}
										postAuthorId={post.author_id}
										currentUserId={userId}
										currentUsername={profile?.username}
										isSignedIn={Boolean(user)}
										collapsedIds={collapsedIds}
										onToggleCollapse={toggleCollapse}
										editingCommentId={editingCommentId}
										editingCommentContent={
											editingCommentContent
										}
										isSavingCommentEdit={
											isSavingCommentEdit
										}
										onChangeEditingContent={
											setEditingCommentContent
										}
										onStartEdit={(targetComment) => {
											setEditingCommentId(
												targetComment.id,
											);
											setEditingCommentContent(
												targetComment.content,
											);
										}}
										onCancelEdit={() => {
											setEditingCommentId(null);
											setEditingCommentContent("");
										}}
										onSaveEdit={() =>
											void handleSaveCommentEdit()
										}
										onReply={(target) => {
											setReplyingTo(target);
											composerEditorRef.current?.focus();
										}}
										onRequestDelete={setCommentToDelete}
										onRequestReport={setCommentToReport}
										onVoteComment={(targetComment, vote) =>
											void handleVoteComment(
												targetComment,
												vote,
											)
										}
										onOpenMedia={(urls, index) =>
											setCommentLightbox({ urls, index })
										}
										targetCommentId={targetCommentId}
										highlightedCommentId={
											highlightedCommentId
										}
										targetCommentRef={targetCommentRef}
										onTargetCommentLayout={
											handleTargetCommentLayout
										}
										mentionGuild={houseMentionGuild}
									/>
								))}
							</View>
						)}
					</KeyboardAwareScrollView>

					{/* Fixed Sticky Reply Composer */}
					<CommentComposer
						value={replyText}
						onChangeText={setReplyText}
						mediaUrls={replyMediaUrls}
						onChangeMediaUrls={setReplyMediaUrls}
						onSubmit={() => void handleSendReply()}
						isSubmitting={isSubmittingReply}
						isSignedIn={Boolean(user)}
						replyingTo={replyingTo}
						onCancelReply={() => setReplyingTo(null)}
						bottomInset={insets.bottom}
						isKeyboardVisible={isKeyboardVisible}
						editorRef={composerEditorRef}
						mentionGuild={houseMentionGuild}
					/>
				</View>
			) : error ? (
				<View
					style={{ flex: 1 }}
					className="flex-1 items-center justify-center p-6">
					<NetworkErrorCard
						message={error}
						onRetry={handleRetry}
						isRetrying={isLoading}
						className="w-full max-w-md"
					/>
				</View>
			) : (
				<View
					style={{ flex: 1 }}
					className="flex-1 items-center justify-center p-6">
					<View className="w-full max-w-md items-center border-2 border-border bg-card p-6 shadow-neo">
						<View className="size-14 items-center justify-center border-2 border-border bg-muted">
							<FileQuestion
								size={28}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</View>
						<Text className="mt-4 text-center font-display text-xl text-foreground uppercase">
							POST DELETED OR NOT FOUND
						</Text>
						<Text className="mt-2 text-center font-mono text-xs leading-relaxed text-muted-foreground">
							The post you are attempting to access has been
							removed or does not exist.
						</Text>
						<NeoButton
							variant="primary"
							size="md"
							className="mt-6 w-full"
							onPress={handleGoBack}>
							RETURN TO FEED
						</NeoButton>
					</View>
				</View>
			)}

			<PostMediaLightboxModal
				visible={lightboxIndex !== null || commentLightbox !== null}
				mediaUrls={commentLightbox ? commentLightbox.urls : mediaUrls}
				initialIndex={
					commentLightbox
						? commentLightbox.index
						: (lightboxIndex ?? 0)
				}
				onClose={() => {
					setLightboxIndex(null);
					setCommentLightbox(null);
				}}
			/>

			{post && (canManage || Boolean(user)) && (
				<>
					<MobileSheet
						open={isMenuOpen}
						onOpenChange={setIsMenuOpen}
						title="Post Controls"
						subtitle={
							isAdminModAction
								? `Moderation for @${post.author?.username || "member"}'s post`
								: "Update or report this post."
						}>
						<View className="gap-2.5 pb-4">
							{isAdminModAction && (
								<View className="mb-1 flex-row items-center gap-2 border border-border bg-secondary px-3 py-2">
									<ShieldAlert size={14} color="#ff2a00" />
									<Text className="font-bold text-xs text-foreground uppercase">
										Moderator override enabled
									</Text>
								</View>
							)}
							{user?.id === post.author_id && (
								<NeoButton
									size="md"
									variant="outline"
									className="w-full justify-start"
									startContent={
										<PenSquare
											size={15}
											color={colors.foreground}
											strokeWidth={2.3}
										/>
									}
									onPress={() => {
										setIsMenuOpen(false);
										setIsEditOpen(true);
									}}>
									EDIT POST
								</NeoButton>
							)}
							{canManage && (
								<NeoButton
									size="md"
									variant="destructive"
									className="w-full justify-start"
									startContent={
										<Trash2
											size={15}
											color={colors.destructiveForeground}
											strokeWidth={2.3}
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
							)}
							<NeoButton
								size="md"
								variant="outline"
								className="w-full justify-start"
								startContent={
									<Share2
										size={15}
										color={colors.foreground}
										strokeWidth={2.3}
									/>
								}
								onPress={() => {
									setIsMenuOpen(false);
									handleOpenShare();
								}}>
								SHARE POST
							</NeoButton>
							{user && user.id !== post.author_id && (
								<NeoButton
									size="md"
									variant="outline"
									className="w-full justify-start"
									startContent={
										<Flag
											size={15}
											color="#ff2a00"
											strokeWidth={2.3}
										/>
									}
									onPress={() => {
										setIsMenuOpen(false);
										setIsPostReportOpen(true);
									}}>
									REPORT POST
								</NeoButton>
							)}
						</View>
					</MobileSheet>

					{canManage && (
						<>
							{post.post_type === "dispatch" ? (
								<DispatchComposerModal
									open={isEditOpen}
									onOpenChange={setIsEditOpen}
									editingPost={post}
									onPostUpdated={(updated) => {
										setPost(updated);
										replacePostInFeedCaches(updated);
									}}
								/>
							) : (
								<PostComposerModal
									open={isEditOpen}
									onOpenChange={setIsEditOpen}
									editingPost={post}
									onPostUpdated={(updated) => {
										setPost(updated);
										replacePostInFeedCaches(updated);
									}}
								/>
							)}

							<MobileAlertSheet
								open={isDeleteOpen}
								onOpenChange={setIsDeleteOpen}
								title={
									isAdminModAction
										? "Purge Post"
										: "Delete Post"
								}
								type="error"
								description={`Are you sure you want to permanently delete "${post.title}"? This action cannot be undone.`}
								actions={[
									{
										label: isAdminModAction
											? "Purge Permanently"
											: "Delete Permanently",
										onPress: handleConfirmDelete,
										variant: "destructive",
										loading: isDeleting,
									},
									{
										label: "Cancel",
										onPress: () => setIsDeleteOpen(false),
										variant: "outline",
									},
								]}
							/>
						</>
					)}
				</>
			)}

			{post && (
				<ReportModal
					open={isPostReportOpen}
					onOpenChange={setIsPostReportOpen}
					targetType="post"
					targetId={post.id}
					guild={post.guild || post.author?.guild}
					targetTitle={post.title}
				/>
			)}

			<ReportModal
				open={Boolean(commentToReport)}
				onOpenChange={(open) => {
					if (!open) setCommentToReport(null);
				}}
				targetType="comment"
				targetId={commentToReport?.id || ""}
				guild={post?.guild || commentToReport?.author?.guild}
				targetTitle={
					commentToReport
						? `@${commentToReport.author?.username || "member"}: "${commentToReport.content.slice(0, 60)}"`
						: undefined
				}
			/>

			<MobileAlertSheet
				open={Boolean(commentToDelete)}
				onOpenChange={(open) => {
					if (!open && !isDeletingComment) {
						setCommentToDelete(null);
					}
				}}
				title="Delete Comment"
				type="error"
				description="Are you sure you want to delete this comment? If it has replies, it will be marked as [deleted] to keep conversation context."
				actions={[
					{
						label: "Delete",
						onPress: handleConfirmDeleteComment,
						variant: "destructive",
						loading: isDeletingComment,
					},
					{
						label: "Cancel",
						onPress: () => setCommentToDelete(null),
						variant: "outline",
					},
				]}
			/>

			{post ? (
				<SharePostModal
					open={isShareOpen}
					onOpenChange={setIsShareOpen}
					post={post}
				/>
			) : null}
		</KeyboardAvoidingContainer>
	);
}
