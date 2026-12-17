import { useAuthStore } from "@auth/store";
import type { Profile } from "@auth/types";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	ArrowDown,
	ArrowLeft,
	Ban,
	ChevronRight,
	Pin,
	Search,
	Settings,
	Users,
	X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	KeyboardAvoidingContainer,
	MobileSheet,
	NeoButton,
	NetworkErrorCard,
} from "@/components/ui";
import { UserRoleBadge } from "@/features/auth/components/UserRoleBadge";
import {
	applyReactionToggle,
	editMessage,
	fetchConversations,
	fetchMessages,
	markConversationRead,
	sendBatchImageMessage,
	sendMessage,
	toggleMessageReaction,
	togglePinMessage,
	unsendMessage,
	uploadChatMediaFromUri,
} from "@/features/messages/api";
import {
	ChatComposer,
	type ChatReplyTarget,
	type SelectedChatImage,
} from "@/features/messages/components/ChatComposer";
import { ConversationSettingsSheet } from "@/features/messages/components/ConversationSettingsSheet";
import {
	type MessageActionAnchor,
	MessageActionsOverlay,
} from "@/features/messages/components/MessageActionsOverlay";
import { MessageBubble } from "@/features/messages/components/MessageBubble";
import { useMessagesStore } from "@/features/messages/store";
import type { OptimisticMessage } from "@/features/messages/types";
import {
	buildSeenByMessageMap,
	formatConversationTitle,
	generateOptimisticMessageId,
} from "@/features/messages/utils";
import { setActiveConversationId } from "@/features/notifications";
import { PostMediaLightboxModal } from "@/features/posts/components/PostMediaLightboxModal";
import { ActiveDot, usePresenceStore } from "@/features/presence";
import { useSocialStore } from "@/features/social";
import { getMediaKind, isVideoUrl } from "@/lib/media-types";
import {
	validateBatchFileSizes,
	validateUploadFileSize,
} from "@/lib/media-validation";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

const EMPTY_MESSAGES: OptimisticMessage[] = [];

export interface ChatThreadViewProps {
	conversationId: string;
	jumpToMessageId?: string;
	embedded?: boolean;
	onLeaveOrDelete?: () => void;
}

export function ChatThreadView({
	conversationId,
	jumpToMessageId,
	embedded = false,
	onLeaveOrDelete,
}: ChatThreadViewProps) {
	const handledJumpToRef = useRef<string | null>(null);

	const insets = useSafeAreaInsets();
	const colors = useThemeColors();
	const userId = useAuthStore((s) => s.user?.id);
	const profile = useAuthStore((s) => s.profile);

	const conversations = useMessagesStore((s) => s.conversations);
	const setConversations = useMessagesStore((s) => s.setConversations);
	const messages = useMessagesStore(
		(s) =>
			(conversationId ? s.activeMessages[conversationId] : undefined) ??
			EMPTY_MESSAGES,
	);
	const setMessages = useMessagesStore((s) => s.setMessages);
	const addOptimisticMessage = useMessagesStore(
		(s) => s.addOptimisticMessage,
	);
	const resolveOptimisticMessage = useMessagesStore(
		(s) => s.resolveOptimisticMessage,
	);
	const receiveRealtimeMessage = useMessagesStore(
		(s) => s.receiveRealtimeMessage,
	);
	const handleRealtimeMessageUpdate = useMessagesStore(
		(s) => s.handleRealtimeMessageUpdate,
	);
	const updateMessageInThread = useMessagesStore(
		(s) => s.updateMessageInThread,
	);
	const updateParticipantLastReadLocally = useMessagesStore(
		(s) => s.updateParticipantLastReadLocally,
	);
	const markReadLocally = useMessagesStore((s) => s.markReadLocally);

	const isUserOnline = usePresenceStore((s) => s.isUserOnline);
	const getLastSeenText = usePresenceStore((s) => s.getLastSeenText);

	const flatListRef = useRef<FlashListRef<OptimisticMessage>>(null);
	const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

	const [isLoading, setIsLoading] = useState(
		Boolean(conversationId && userId),
	);
	const [isLoadingMore, setIsLoadingMore] = useState(false);
	const [hasMore, setHasMore] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const [searchVisible, setSearchVisible] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [selectedMessage, setSelectedMessage] =
		useState<OptimisticMessage | null>(null);
	const [messageActionAnchor, setMessageActionAnchor] = useState<
		MessageActionAnchor | undefined
	>(undefined);
	const [messageActionsOpen, setMessageActionsOpen] = useState(false);
	const [editSheetOpen, setEditSheetOpen] = useState(false);
	const [editDraft, setEditDraft] = useState("");
	const [isSavingEdit, setIsSavingEdit] = useState(false);
	const [lightboxState, setLightboxState] = useState<{
		urls: string[];
		index: number;
	} | null>(null);
	const [replyingTo, setReplyingTo] = useState<ChatReplyTarget | null>(null);
	const [typingUsers, setTypingUsers] = useState<
		Record<string, { name: string; expiresAt: number }>
	>({});
	const [isScrolledUp, setIsScrolledUp] = useState(false);
	const [unreadWhileScrolled, setUnreadWhileScrolled] = useState(0);

	const isScrolledUpRef = useRef(false);
	const pendingScrollToBottomRef = useRef(false);
	const lastTypingBroadcastRef = useRef(0);

	const messageById = useMemo(() => {
		const map = new Map<string, OptimisticMessage>();
		for (const m of messages) {
			map.set(m.id, m);
		}
		return map;
	}, [messages]);

	const activeTypingNames = useMemo(
		() => Object.values(typingUsers).map((u) => u.name),
		[typingUsers],
	);

	useEffect(() => {
		if (Object.keys(typingUsers).length === 0) return;
		const timer = setInterval(() => {
			const now = Date.now();
			setTypingUsers((prev) => {
				let changed = false;
				const next: Record<
					string,
					{ name: string; expiresAt: number }
				> = {};
				for (const [uid, info] of Object.entries(prev)) {
					if (info.expiresAt > now) {
						next[uid] = info;
					} else {
						changed = true;
					}
				}
				return changed ? next : prev;
			});
		}, 1000);
		return () => clearInterval(timer);
	}, [typingUsers]);

	const conversation = useMemo(
		() => conversations.find((c) => c.id === conversationId) ?? null,
		[conversations, conversationId],
	);

	const mentionCandidates = useMemo(() => {
		const seen = new Set<string>();
		const members: Profile[] = [];
		for (const participant of conversation?.participants ?? []) {
			const memberProfile = participant.profile;
			if (
				!memberProfile?.id ||
				!memberProfile.username ||
				seen.has(memberProfile.id)
			) {
				continue;
			}
			seen.add(memberProfile.id);
			members.push(
				participant.nickname
					? { ...memberProfile, display_name: participant.nickname }
					: memberProfile,
			);
		}
		if (
			conversation?.other_participant?.id &&
			conversation.other_participant.username &&
			!seen.has(conversation.other_participant.id)
		) {
			members.push(conversation.other_participant);
		}
		return members;
	}, [conversation]);

	useEffect(() => {
		setActiveConversationId(conversationId ?? null);
		return () => {
			setActiveConversationId(null);
		};
	}, [conversationId]);

	const loadThread = useCallback(async () => {
		if (!conversationId || !userId) return;
		try {
			const [allConvs, loaded] = await Promise.all([
				fetchConversations(userId),
				fetchMessages(conversationId, 30),
			]);
			setConversations(allConvs);
			setMessages(
				conversationId,
				loaded.map((m) => ({ ...m, status: "sent" })),
			);
			setHasMore(loaded.length >= 30);
			setError(null);
			markReadLocally(conversationId);
			void markConversationRead(conversationId, userId);
			void channelRef.current?.send({
				type: "broadcast",
				event: "read_receipt",
				payload: {
					user_id: userId,
					last_read_at: new Date().toISOString(),
				},
			});
		} catch (err: unknown) {
			const e = err as Error;
			setError(e?.message || "Failed to load conversation.");
		} finally {
			setIsLoading(false);
		}
	}, [
		conversationId,
		userId,
		setConversations,
		setMessages,
		markReadLocally,
	]);

	useEffect(() => {
		if (!conversationId || !userId) return;
		let cancelled = false;
		const run = async () => {
			if (!cancelled) {
				await loadThread();
			}
		};
		void run();
		return () => {
			cancelled = true;
		};
	}, [conversationId, userId, loadThread]);

	useEffect(() => {
		if (!isSupabaseConfigured || !conversationId || !userId) return;

		let isCancelled = false;
		let channel: ReturnType<typeof supabase.channel> | null = null;

		const setupChannel = async () => {
			const topic = `conversation:${conversationId}`;
			const existingChannels = supabase
				.getChannels()
				.filter((c) => c.topic === `realtime:${topic}`);

			for (const existing of existingChannels) {
				try {
					await supabase.removeChannel(existing);
				} catch {
					// Ignore channel removal error and force teardown if still registered
				}
				if (supabase.getChannels().includes(existing)) {
					existing.teardown();
				}
			}

			if (isCancelled) return;

			const nextChannel = supabase
				.channel(topic)
				.on("broadcast", { event: "new_message" }, ({ payload }) => {
					const newMsg = payload?.message as
						| OptimisticMessage
						| undefined;
					if (!newMsg?.id) return;
					receiveRealtimeMessage(newMsg, userId);
					if (newMsg.sender_id !== userId) {
						if (isScrolledUpRef.current) {
							setUnreadWhileScrolled((c) => c + 1);
						}
						setTypingUsers((prev) => {
							if (!(newMsg.sender_id in prev)) return prev;
							const { [newMsg.sender_id]: _removed, ...rest } =
								prev;
							return rest;
						});
						const nowIso = new Date().toISOString();
						markReadLocally(conversationId);
						void markConversationRead(conversationId, userId);
						void nextChannel.send({
							type: "broadcast",
							event: "read_receipt",
							payload: {
								user_id: userId,
								last_read_at: nowIso,
							},
						});
					}
				})
				.on("broadcast", { event: "typing" }, ({ payload }) => {
					const typingUserId = payload?.user_id as string | undefined;
					const displayName = payload?.display_name as
						| string
						| undefined;
					if (!typingUserId || typingUserId === userId) return;
					setTypingUsers((prev) => ({
						...prev,
						[typingUserId]: {
							name: displayName || "Someone",
							expiresAt: Date.now() + 3500,
						},
					}));
				})
				.on(
					"broadcast",
					{ event: "message_reaction" },
					({ payload }) => {
						const messageId = payload?.message_id as
							| string
							| undefined;
						const reactions = payload?.reactions as
							| Record<string, string[]>
							| undefined;
						if (!messageId || !reactions) return;
						updateMessageInThread(
							conversationId,
							messageId,
							(m) => ({
								...m,
								reactions,
							}),
						);
					},
				)
				.on(
					"broadcast",
					{ event: "message_updated" },
					({ payload }) => {
						const updatedMsg = payload?.message as
							| OptimisticMessage
							| undefined;
						if (!updatedMsg?.id) return;
						handleRealtimeMessageUpdate(updatedMsg);
					},
				)
				.on("broadcast", { event: "read_receipt" }, ({ payload }) => {
					if (payload?.user_id && payload?.last_read_at) {
						updateParticipantLastReadLocally(
							conversationId,
							payload.user_id as string,
							payload.last_read_at as string,
						);
					}
				})
				.on(
					"postgres_changes",
					{
						event: "INSERT",
						schema: "public",
						table: "messages",
						filter: `conversation_id=eq.${conversationId}`,
					},
					(payload) => {
						const newRow = payload.new as OptimisticMessage;
						if (!newRow?.id) return;
						receiveRealtimeMessage(newRow, userId);
						if (newRow.sender_id !== userId) {
							const nowIso = new Date().toISOString();
							markReadLocally(conversationId);
							void markConversationRead(conversationId, userId);
							void nextChannel.send({
								type: "broadcast",
								event: "read_receipt",
								payload: {
									user_id: userId,
									last_read_at: nowIso,
								},
							});
						}
					},
				)
				.on(
					"postgres_changes",
					{
						event: "UPDATE",
						schema: "public",
						table: "messages",
						filter: `conversation_id=eq.${conversationId}`,
					},
					(payload) => {
						const updatedRow = payload.new as OptimisticMessage;
						if (!updatedRow?.id) return;
						handleRealtimeMessageUpdate(updatedRow);
					},
				)
				.on(
					"postgres_changes",
					{
						event: "UPDATE",
						schema: "public",
						table: "conversation_participants",
						filter: `conversation_id=eq.${conversationId}`,
					},
					(payload) => {
						const updatedParticipant = payload.new as {
							user_id?: string;
							last_read_at?: string;
						};
						if (
							updatedParticipant?.user_id &&
							updatedParticipant?.last_read_at
						) {
							updateParticipantLastReadLocally(
								conversationId,
								updatedParticipant.user_id,
								updatedParticipant.last_read_at,
							);
						}
					},
				)
				.subscribe((status) => {
					if (status === "SUBSCRIBED") {
						void nextChannel.send({
							type: "broadcast",
							event: "read_receipt",
							payload: {
								user_id: userId,
								last_read_at: new Date().toISOString(),
							},
						});
					}
				});

			channel = nextChannel;
			channelRef.current = nextChannel;
		};

		void setupChannel();

		return () => {
			isCancelled = true;
			if (channel && channelRef.current === channel) {
				channelRef.current = null;
			}
			if (channel) {
				void supabase.removeChannel(channel);
			}
		};
	}, [
		conversationId,
		userId,
		receiveRealtimeMessage,
		handleRealtimeMessageUpdate,
		updateMessageInThread,
		updateParticipantLastReadLocally,
		markReadLocally,
	]);

	const handleLoadMore = async () => {
		if (
			!conversationId ||
			isLoadingMore ||
			!hasMore ||
			messages.length === 0
		) {
			return;
		}
		const oldest = messages[messages.length - 1];
		if (!oldest?.created_at) return;

		setIsLoadingMore(true);
		try {
			const older = await fetchMessages(
				conversationId,
				30,
				oldest.created_at,
			);
			if (older.length < 30) {
				setHasMore(false);
			}
			if (older.length > 0) {
				const existingIds = new Set(messages.map((m) => m.id));
				const uniqueOlder = older
					.filter((m) => !existingIds.has(m.id))
					.map((m) => ({ ...m, status: "sent" as const }));
				setMessages(conversationId, [...messages, ...uniqueOlder]);
			}
		} finally {
			setIsLoadingMore(false);
		}
	};

	const dispatchMessage = async (
		tempId: string,
		content?: string,
		mediaUrls?: string[],
		sharedPostId?: string,
		replyToId?: string | null,
	) => {
		if (!conversationId || !userId) return;
		try {
			const confirmed = await sendMessage(conversationId, userId, {
				content,
				mediaUrls,
				sharedPostId,
				replyToId,
			});
			const confirmedWithReply =
				replyToId && !confirmed.reply_to_id
					? { ...confirmed, reply_to_id: replyToId }
					: confirmed;
			resolveOptimisticMessage(
				conversationId,
				tempId,
				"sent",
				confirmedWithReply,
			);
			void channelRef.current?.send({
				type: "broadcast",
				event: "new_message",
				payload: { message: confirmedWithReply },
			});
		} catch (err: unknown) {
			const e = err as Error;
			resolveOptimisticMessage(
				conversationId,
				tempId,
				"failed",
				undefined,
				e?.message || "Failed to send",
			);
		}
	};

	const handleBroadcastTyping = useCallback(() => {
		if (!userId || !channelRef.current) return;
		const now = Date.now();
		if (now - lastTypingBroadcastRef.current < 1500) return;
		lastTypingBroadcastRef.current = now;
		const myName = profile?.display_name || profile?.username || "Someone";
		void channelRef.current.send({
			type: "broadcast",
			event: "typing",
			payload: {
				user_id: userId,
				display_name: myName,
			},
		});
	}, [userId, profile?.display_name, profile?.username]);

	const handleSelectReply = useCallback(
		(msg: OptimisticMessage) => {
			const senderName = conversation?.participants
				? conversation.participants.find(
						(p) => p.user_id === msg.sender_id,
					)?.nickname ||
					msg.sender?.display_name ||
					msg.sender?.username ||
					"User"
				: msg.sender?.display_name || msg.sender?.username || "User";
			const hasVideoReply =
				msg.attachments?.some((a) => a.type === "video") ||
				msg.media_urls?.some((u) => isVideoUrl(u));
			const preview =
				msg.content?.trim() ||
				((msg.media_urls?.length ?? 0) > 0
					? hasVideoReply
						? "[Video]"
						: "[Photo]"
					: "Message");
			setReplyingTo({
				id: msg.id,
				senderName,
				preview,
			});
			setMessageActionsOpen(false);
		},
		[conversation],
	);

	const handleToggleReaction = useCallback(
		async (msg: OptimisticMessage, emoji: string) => {
			if (!conversationId || !userId) return;
			const previous = msg.reactions ?? {};
			const optimistic = applyReactionToggle(previous, emoji, userId);
			updateMessageInThread(conversationId, msg.id, (m) => ({
				...m,
				reactions: optimistic,
			}));
			setMessageActionsOpen(false);
			try {
				const confirmed = await toggleMessageReaction(
					msg.id,
					emoji,
					userId,
					previous,
				);
				void channelRef.current?.send({
					type: "broadcast",
					event: "message_reaction",
					payload: {
						message_id: msg.id,
						reactions: confirmed,
					},
				});
			} catch (err: unknown) {
				updateMessageInThread(conversationId, msg.id, (m) => ({
					...m,
					reactions: previous,
				}));
				const e = err as Error;
				toast.error(e?.message || "Failed to update reaction.");
			}
		},
		[conversationId, userId, updateMessageInThread],
	);

	const handleJumpToLatest = useCallback(() => {
		flatListRef.current?.scrollToEnd({ animated: true });
		isScrolledUpRef.current = false;
		setIsScrolledUp(false);
		setUnreadWhileScrolled(0);
	}, []);

	const scrollToBottomAfterSend = useCallback(() => {
		pendingScrollToBottomRef.current = true;
		isScrolledUpRef.current = false;
		setIsScrolledUp(false);
		setUnreadWhileScrolled(0);
		requestAnimationFrame(() => {
			flatListRef.current?.scrollToEnd({ animated: true });
		});
	}, []);

	const handleSend = async (payload: {
		content?: string;
		localImageUri?: string;
		localImageFileSize?: number | null;
		localImages?: SelectedChatImage[];
		replyToId?: string | null;
	}) => {
		if (!conversationId || !userId) return;

		if (payload.localImages && payload.localImages.length > 0) {
			const validation = validateBatchFileSizes(payload.localImages);
			if (!validation.valid) {
				toast.error(
					validation.error || "File exceeds the upload size limit.",
					"FILE TOO LARGE",
				);
				return;
			}

			const tempId = generateOptimisticMessageId();
			const optimistic: OptimisticMessage = {
				id: tempId,
				tempId,
				conversation_id: conversationId,
				sender_id: userId,
				content: payload.content ?? null,
				media_urls: payload.localImages.map((img) => img.uri),
				attachments: payload.localImages.map((img) => ({
					url: img.uri,
					type:
						img.type ??
						(getMediaKind(img.uri, img.mimeType) === "video"
							? "video"
							: "image"),
					width: img.width,
					height: img.height,
					size: img.fileSize ?? undefined,
				})),
				shared_post_id: null,
				reply_to_id: payload.replyToId ?? null,
				created_at: new Date().toISOString(),
				sender: profile ?? undefined,
				status: "sending",
				uploadProgress: 0,
			};

			addOptimisticMessage(conversationId, optimistic);
			scrollToBottomAfterSend();

			let lastReportedPct = -1;
			const handleProgress = (progress: number) => {
				const pct = Math.round(
					Math.min(1, Math.max(0, progress)) * 100,
				);
				if (pct === lastReportedPct) return;
				lastReportedPct = pct;
				updateMessageInThread(conversationId, tempId, (m) => ({
					...m,
					uploadProgress: progress,
				}));
			};

			try {
				const confirmed = await sendBatchImageMessage(
					conversationId,
					userId,
					payload.localImages,
					payload.content,
					payload.replyToId,
					handleProgress,
				);
				const confirmedWithReply =
					payload.replyToId && !confirmed.reply_to_id
						? { ...confirmed, reply_to_id: payload.replyToId }
						: confirmed;
				resolveOptimisticMessage(
					conversationId,
					tempId,
					"sent",
					confirmedWithReply,
				);
				void channelRef.current?.send({
					type: "broadcast",
					event: "new_message",
					payload: { message: confirmedWithReply },
				});
			} catch (err: unknown) {
				const e = err as Error;
				resolveOptimisticMessage(
					conversationId,
					tempId,
					"failed",
					undefined,
					e?.message || "Media upload failed",
				);
			}
			return;
		}

		if (payload.localImageUri) {
			const validation = validateUploadFileSize(
				payload.localImageFileSize,
			);
			if (!validation.valid) {
				toast.error(
					validation.error || "File exceeds the 20 MB size limit.",
					"FILE TOO LARGE",
				);
				return;
			}
		}

		const tempId = generateOptimisticMessageId();
		const optimistic: OptimisticMessage = {
			id: tempId,
			tempId,
			conversation_id: conversationId,
			sender_id: userId,
			content: payload.content ?? null,
			media_urls: payload.localImageUri ? [payload.localImageUri] : [],
			shared_post_id: null,
			reply_to_id: payload.replyToId ?? null,
			created_at: new Date().toISOString(),
			sender: profile ?? undefined,
			status: "sending",
		};

		addOptimisticMessage(conversationId, optimistic);
		scrollToBottomAfterSend();

		let uploadedUrls: string[] = [];
		if (payload.localImageUri) {
			try {
				const remoteUrl = await uploadChatMediaFromUri(
					userId,
					payload.localImageUri,
				);
				uploadedUrls = [remoteUrl];
			} catch (err: unknown) {
				const e = err as Error;
				resolveOptimisticMessage(
					conversationId,
					tempId,
					"failed",
					undefined,
					e?.message || "Media upload failed",
				);
				return;
			}
		}

		await dispatchMessage(
			tempId,
			payload.content,
			uploadedUrls,
			undefined,
			payload.replyToId,
		);
	};

	const handleRetry = async (failedMsg: OptimisticMessage) => {
		if (!conversationId || !userId) return;
		const tempId = failedMsg.tempId ?? failedMsg.id;

		const rawUrls =
			failedMsg.media_urls && failedMsg.media_urls.length > 0
				? failedMsg.media_urls
				: [];
		const localIndices = rawUrls.reduce<number[]>((acc, u, idx) => {
			if (!u.startsWith("http://") && !u.startsWith("https://")) {
				acc.push(idx);
			}
			return acc;
		}, []);
		const hasLocalMedia = localIndices.length > 0;

		resolveOptimisticMessage(conversationId, tempId, "sending");
		if (hasLocalMedia) {
			updateMessageInThread(conversationId, tempId, (m) => ({
				...m,
				uploadProgress: 0,
			}));
		}

		let uploadedUrls = rawUrls;
		if (hasLocalMedia) {
			try {
				const progresses = new Array<number>(localIndices.length).fill(
					0,
				);
				let lastReportedPct = -1;
				const localPosMap = new Map<number, number>();
				localIndices.forEach((rawIdx, pos) =>
					localPosMap.set(rawIdx, pos),
				);

				uploadedUrls = await Promise.all(
					rawUrls.map((u, idx) => {
						if (
							u.startsWith("http://") ||
							u.startsWith("https://")
						) {
							return Promise.resolve(u);
						}
						const hint =
							failedMsg.attachments?.[idx]?.type === "video"
								? "video/mp4"
								: undefined;
						const pos = localPosMap.get(idx)!;
						return uploadChatMediaFromUri(userId, u, hint, (p) => {
							progresses[pos] = p;
							const total =
								progresses.reduce((sum, v) => sum + v, 0) /
								localIndices.length;
							const pct = Math.round(
								Math.min(1, Math.max(0, total)) * 100,
							);
							if (pct === lastReportedPct) return;
							lastReportedPct = pct;
							updateMessageInThread(
								conversationId,
								tempId,
								(m) => ({
									...m,
									uploadProgress: total,
								}),
							);
						});
					}),
				);
			} catch {
				resolveOptimisticMessage(conversationId, tempId, "failed");
				return;
			}
		}

		await dispatchMessage(
			tempId,
			failedMsg.content ?? undefined,
			uploadedUrls,
			failedMsg.shared_post_id ?? undefined,
			failedMsg.reply_to_id,
		);
	};

	const handleGoBack = () => {
		if (onLeaveOrDelete) {
			onLeaveOrDelete();
			return;
		}
		if (router.canGoBack()) {
			router.back();
		} else {
			router.replace("/(tabs)/messages" as never);
		}
	};

	const pinnedMessages = useMemo(
		() => messages.filter((m) => m.is_pinned && !m.unsent_at),
		[messages],
	);

	const latestPinned = pinnedMessages[0] ?? null;

	const displayedMessages = useMemo(() => {
		const trimmed = searchQuery.trim().toLowerCase();
		if (!trimmed) return messages;
		return messages.filter(
			(m) =>
				!m.unsent_at &&
				(m.content?.toLowerCase().includes(trimmed) ?? false),
		);
	}, [messages, searchQuery]);

	const chronologicalMessages = useMemo(
		() => [...displayedMessages].reverse(),
		[displayedMessages],
	);

	const seenByMessageMap = useMemo(
		() =>
			buildSeenByMessageMap(
				chronologicalMessages,
				conversation?.participants,
				userId,
			),
		[chronologicalMessages, conversation?.participants, userId],
	);

	const handleLongPressMessage = useCallback(
		(msg: OptimisticMessage, anchor?: MessageActionAnchor) => {
			setSelectedMessage(msg);
			setMessageActionAnchor(anchor);
			setMessageActionsOpen(true);
		},
		[],
	);

	const handleOpenEdit = useCallback(
		(target?: OptimisticMessage) => {
			const msg = target ?? selectedMessage;
			if (!msg) return;
			setSelectedMessage(msg);
			setEditDraft(msg.content ?? "");
			setMessageActionsOpen(false);
			setEditSheetOpen(true);
		},
		[selectedMessage],
	);

	const handleSaveEdit = useCallback(async () => {
		if (!selectedMessage || !conversationId || isSavingEdit) return;
		const trimmed = editDraft.trim();
		if (!trimmed) return;
		setIsSavingEdit(true);
		try {
			const updated = await editMessage(selectedMessage.id, trimmed);
			updateMessageInThread(conversationId, selectedMessage.id, (m) => ({
				...m,
				content: updated.content,
				edited_at: updated.edited_at,
			}));
			void channelRef.current?.send({
				type: "broadcast",
				event: "message_updated",
				payload: { message: updated },
			});
			setEditSheetOpen(false);
			setSelectedMessage(null);
			toast.success("Message updated");
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to edit message.");
		} finally {
			setIsSavingEdit(false);
		}
	}, [
		selectedMessage,
		conversationId,
		editDraft,
		isSavingEdit,
		updateMessageInThread,
	]);

	const handleTogglePinMessage = useCallback(
		async (targetId?: string) => {
			const msg =
				(targetId
					? messages.find((m) => m.id === targetId)
					: selectedMessage) ?? null;
			if (!msg || !conversationId || !userId) return;
			const nextPinned = !msg.is_pinned;
			setMessageActionsOpen(false);
			updateMessageInThread(conversationId, msg.id, (m) => ({
				...m,
				is_pinned: nextPinned,
				pinned_by: nextPinned ? userId : null,
			}));
			try {
				await togglePinMessage(msg.id, nextPinned, userId);
				void channelRef.current?.send({
					type: "broadcast",
					event: "message_updated",
					payload: {
						message: {
							...msg,
							is_pinned: nextPinned,
							pinned_by: nextPinned ? userId : null,
						},
					},
				});
			} catch (err: unknown) {
				updateMessageInThread(conversationId, msg.id, (m) => ({
					...m,
					is_pinned: !nextPinned,
					pinned_by: !nextPinned ? userId : null,
				}));
				const e = err as Error;
				toast.error(e?.message || "Failed to update pinned message.");
			}
		},
		[
			messages,
			selectedMessage,
			conversationId,
			userId,
			updateMessageInThread,
		],
	);

	const handleUnsendMessage = useCallback(
		async (target?: OptimisticMessage) => {
			const msg = target ?? selectedMessage;
			if (!msg || !conversationId) return;
			setMessageActionsOpen(false);
			const nowIso = new Date().toISOString();
			updateMessageInThread(conversationId, msg.id, (m) => ({
				...m,
				content: null,
				media_urls: [],
				attachments: [],
				shared_post_id: null,
				shared_post: undefined,
				is_pinned: false,
				pinned_by: null,
				unsent_at: nowIso,
			}));
			try {
				const updated = await unsendMessage(msg.id);
				void channelRef.current?.send({
					type: "broadcast",
					event: "message_updated",
					payload: { message: updated },
				});
				toast.success("Message unsent");
			} catch (err: unknown) {
				const e = err as Error;
				toast.error(e?.message || "Failed to unsend message.");
				void loadThread();
			}
		},
		[selectedMessage, conversationId, updateMessageInThread, loadThread],
	);

	const handleJumpToMessage = useCallback(
		async (messageId: string) => {
			if (!messageId) return;
			const hadSearch = searchQuery.trim().length > 0;
			if (hadSearch) {
				setSearchQuery("");
			}
			setSearchVisible(false);

			const scrollToChronologicalIndex = (idx: number, delay = 0) => {
				const runScroll = () => {
					void flatListRef.current?.scrollToIndex({
						index: idx,
						animated: true,
						viewPosition: 0.5,
					});
				};
				if (delay > 0) {
					setTimeout(() => requestAnimationFrame(runScroll), delay);
				} else {
					requestAnimationFrame(runScroll);
				}
			};

			const currentChronological = [...messages].reverse();
			const existingIdx = currentChronological.findIndex(
				(m) => m.id === messageId,
			);
			if (existingIdx >= 0) {
				scrollToChronologicalIndex(existingIdx, hadSearch ? 40 : 0);
				return;
			}

			if (!conversationId) {
				toast.error("Couldn't locate that message in this thread.");
				return;
			}

			let combined = [...messages];
			const seen = new Set(combined.map((m) => m.id));
			let found = false;

			try {
				for (let page = 0; page < 6; page++) {
					const oldest = combined[combined.length - 1];
					if (!oldest?.created_at) break;
					const older = await fetchMessages(
						conversationId,
						50,
						oldest.created_at,
					);
					if (older.length < 50) {
						setHasMore(false);
					}
					if (older.length === 0) break;

					const uniqueOlder = older
						.filter((m) => !seen.has(m.id))
						.map((m) => ({ ...m, status: "sent" as const }));
					for (const m of uniqueOlder) {
						seen.add(m.id);
					}
					if (uniqueOlder.length === 0) break;

					combined = [...combined, ...uniqueOlder];
					if (combined.some((m) => m.id === messageId)) {
						found = true;
						break;
					}
				}
			} catch {
				toast.error("Failed to load older messages.");
				return;
			}

			if (combined.length > messages.length) {
				setMessages(conversationId, combined);
			}

			if (!found) {
				toast.error("Couldn't locate that message in this thread.");
				return;
			}

			const updatedChronological = [...combined].reverse();
			const targetIdx = updatedChronological.findIndex(
				(m) => m.id === messageId,
			);
			if (targetIdx >= 0) {
				scrollToChronologicalIndex(targetIdx, 80);
			}
		},
		[conversationId, messages, searchQuery, setMessages],
	);

	useEffect(() => {
		if (
			!jumpToMessageId ||
			isLoading ||
			messages.length === 0 ||
			handledJumpToRef.current === jumpToMessageId
		) {
			return;
		}
		handledJumpToRef.current = jumpToMessageId;
		void handleJumpToMessage(jumpToMessageId);
	}, [jumpToMessageId, isLoading, messages.length, handleJumpToMessage]);

	const handleMediaPress = useCallback((urls: string[], index: number) => {
		setLightboxState({ urls, index });
	}, []);

	const isGroup = conversation?.type === "group";
	const title = conversation
		? formatConversationTitle(conversation)
		: "CONVERSATION";
	const other = conversation?.other_participant;
	const blockedIds = useSocialStore((s) => s.blockedIds);
	const blockedByIds = useSocialStore((s) => s.blockedByIds);
	const unblockAction = useSocialStore((s) => s.unblock);
	const [isUnblockingDirect, setIsUnblockingDirect] = useState(false);
	const isOtherBlockedByMe = Boolean(
		!isGroup && other?.id && blockedIds.includes(other.id),
	);
	const isOtherBlockingMe = Boolean(
		!isGroup && other?.id && blockedByIds.includes(other.id),
	);
	const isDirectConversationBlocked = isOtherBlockedByMe || isOtherBlockingMe;
	const otherOnline =
		!isGroup && other
			? isUserOnline(other.id, other.show_active_status)
			: false;
	const otherLastSeen =
		!isGroup && other && !otherOnline
			? getLastSeenText(other.last_seen_at, other.show_active_status)
			: null;

	const presenceSubtitle = isGroup
		? `${conversation?.participants.length ?? 0} MEMBERS`
		: otherOnline
			? "ACTIVE NOW"
			: otherLastSeen || "OFFLINE";

	return (
		<KeyboardAvoidingContainer className="flex-1 bg-background">
			{!embedded ? <ThemedStatusBar /> : null}

			<View
				style={{
					paddingTop: embedded ? 12 : Math.max(insets.top, 10) + 4,
				}}
				className="flex-row items-center gap-2.5 border-b-2 border-border bg-card px-3 pb-3">
				{!embedded ? (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Go back"
						onPress={handleGoBack}
						hitSlop={6}
						className="size-11 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none">
						<ArrowLeft
							size={19}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					</Pressable>
				) : null}

				<Pressable
					accessibilityRole="button"
					accessibilityLabel={
						isGroup
							? `Open ${title} settings`
							: `Open ${title} profile`
					}
					onPress={() => {
						if (!isGroup && other?.username) {
							router.push(`/u/${other.username}` as never);
						} else {
							setSettingsOpen(true);
						}
					}}
					className="min-w-0 flex-1 flex-row items-center gap-2.5 active:opacity-80">
					<View className="relative shrink-0">
						<View
							className={`size-10 items-center justify-center overflow-hidden border-2 border-border ${
								isGroup ? "bg-neo-green" : "bg-secondary"
							}`}>
							{isGroup ? (
								conversation?.avatar_url?.startsWith("http") ? (
									<ExpoImage
										source={{
											uri: conversation.avatar_url,
										}}
										style={{
											width: "100%",
											height: "100%",
										}}
										contentFit="cover"
									/>
								) : (
									<Users
										size={18}
										color={colors.inkOnAccent}
										strokeWidth={2.4}
									/>
								)
							) : other?.avatar_url?.startsWith("http") ? (
								<ExpoImage
									source={{ uri: other.avatar_url }}
									style={{ width: "100%", height: "100%" }}
									contentFit="cover"
								/>
							) : (
								<Text className="font-bold text-xs text-foreground">
									{title.slice(0, 2).toUpperCase()}
								</Text>
							)}
						</View>
						{!isGroup && other ? (
							<ActiveDot
								userId={other.id}
								targetShowActiveStatus={
									other.show_active_status
								}
								className="absolute -right-0.5 -bottom-0.5"
							/>
						) : null}
					</View>

					<View className="min-w-0 flex-1">
						<Text
							numberOfLines={1}
							className="font-display text-base leading-tight tracking-tight text-foreground uppercase">
							{title}
						</Text>
						<View className="mt-0.5 flex-row flex-wrap items-center gap-1.5">
							{otherOnline ? (
								<View className="size-1.5 border border-border bg-neo-green" />
							) : null}
							<Text
								numberOfLines={1}
								className={`text-2xs uppercase ${
									otherOnline
										? "font-bold text-neo-green-dark"
										: "font-mono text-muted-foreground"
								}`}>
								{presenceSubtitle}
							</Text>
							{!isGroup && other ? (
								<UserRoleBadge
									role={other.role}
									accountType={other.account_type}
									size="sm"
								/>
							) : null}
						</View>
					</View>
				</Pressable>

				<View className="flex-row items-center gap-2">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Search messages"
						onPress={() => {
							setSearchVisible((prev) => !prev);
							if (searchVisible) setSearchQuery("");
						}}
						hitSlop={6}
						className={`size-11 items-center justify-center border-2 border-border shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none ${
							searchVisible ? "bg-neo-green" : "bg-surface"
						}`}>
						<Search
							size={17}
							color={
								searchVisible
									? colors.inkOnAccent
									: colors.foreground
							}
							strokeWidth={2.4}
						/>
					</Pressable>

					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Conversation settings"
						onPress={() => setSettingsOpen(true)}
						hitSlop={6}
						className="size-11 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none">
						<Settings
							size={17}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
					</Pressable>
				</View>
			</View>

			{searchVisible ? (
				<View className="flex-row items-center gap-2 border-b-2 border-border bg-surface px-3.5 py-2">
					<Search
						size={15}
						color={colors.foreground}
						strokeWidth={2.4}
					/>
					<TextInput
						value={searchQuery}
						onChangeText={setSearchQuery}
						placeholder="Search in this conversation..."
						placeholderTextColor={colors.placeholder}
						autoFocus
						autoCapitalize="none"
						autoCorrect={false}
						className="h-9 flex-1 font-mono text-xs text-foreground"
					/>
					{searchQuery.trim().length > 0 ? (
						<Text className="font-bold text-2xs text-muted-foreground tabular-nums">
							{displayedMessages.length}
						</Text>
					) : null}
					{searchQuery ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Clear search"
							onPress={() => setSearchQuery("")}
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
			) : latestPinned ? (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Jump to pinned message"
					onPress={() => handleJumpToMessage(latestPinned.id)}
					className="flex-row items-center justify-between gap-2 border-b-2 border-border bg-neo-yellow/40 px-3.5 py-2 active:bg-neo-yellow/60">
					<View className="min-w-0 flex-1 flex-row items-center gap-2">
						<View className="border border-border bg-neo-yellow p-1">
							<Pin
								size={11}
								color={colors.inkOnAccent}
								strokeWidth={2.5}
							/>
						</View>
						<Text
							numberOfLines={1}
							className="flex-1 font-mono text-xs text-foreground">
							{latestPinned.content?.trim() ||
								(latestPinned.media_urls.length > 0
									? "Pinned photo"
									: "Pinned post")}
						</Text>
					</View>
					<View className="flex-row items-center gap-1">
						{pinnedMessages.length > 1 ? (
							<Text className="font-bold text-2xs text-foreground tabular-nums">
								+{pinnedMessages.length - 1}
							</Text>
						) : null}
						<ChevronRight
							size={14}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					</View>
				</Pressable>
			) : null}

			{isLoading && messages.length === 0 ? (
				<View className="flex-1 items-center justify-center">
					<ActivityIndicator size="large" color={colors.foreground} />
				</View>
			) : error && messages.length === 0 ? (
				<View className="flex-1 items-center justify-center p-6">
					<NetworkErrorCard
						message={error}
						onRetry={loadThread}
						className="w-full max-w-md"
					/>
				</View>
			) : (
				<View className="relative flex-1">
					<FlashList
						ref={flatListRef}
						data={chronologicalMessages}
						keyExtractor={(item) => item.tempId ?? item.id}
						getItemType={(item) =>
							item.message_type === "system"
								? "system"
								: item.shared_post_id
									? "shared_post"
									: item.media_urls.length > 0
										? "media"
										: "text"
						}
						maintainVisibleContentPosition={{
							startRenderingFromBottom: true,
							autoscrollToBottomThreshold: 0.2,
							animateAutoScrollToBottom: true,
						}}
						onStartReached={handleLoadMore}
						onStartReachedThreshold={0.3}
						onContentSizeChange={() => {
							if (pendingScrollToBottomRef.current) {
								pendingScrollToBottomRef.current = false;
								flatListRef.current?.scrollToEnd({
									animated: true,
								});
							}
						}}
						scrollEventThrottle={100}
						onScroll={(e) => {
							const {
								contentOffset,
								contentSize,
								layoutMeasurement,
							} = e.nativeEvent;
							const distanceFromBottom = Math.max(
								0,
								contentSize.height -
									(contentOffset.y +
										layoutMeasurement.height),
							);
							const scrolledUp = distanceFromBottom > 220;
							if (scrolledUp !== isScrolledUpRef.current) {
								isScrolledUpRef.current = scrolledUp;
								setIsScrolledUp(scrolledUp);
							}
							if (
								distanceFromBottom < 60 &&
								unreadWhileScrolled > 0
							) {
								setUnreadWhileScrolled(0);
							}
						}}
						contentContainerStyle={{
							paddingHorizontal: 14,
							paddingVertical: 14,
						}}
						ListHeaderComponent={
							isLoadingMore ? (
								<View className="py-3">
									<ActivityIndicator
										size="small"
										color={colors.foreground}
									/>
								</View>
							) : null
						}
						ListEmptyComponent={
							<View className="flex-1 items-center justify-center px-6 py-12">
								<View className="border-2 border-border bg-card px-5 py-4 shadow-neo-xs">
									<Text className="text-center font-bold text-xs tracking-wider text-foreground uppercase">
										{searchQuery.trim().length > 0
											? "NO MATCHING MESSAGES"
											: "CONVERSATION READY"}
									</Text>
									<Text className="mt-1 text-center font-mono text-2xs text-muted-foreground">
										{searchQuery.trim().length > 0
											? "Try another keyword."
											: "Send a message below to start chatting."}
									</Text>
								</View>
							</View>
						}
						renderItem={({ item, index }) => {
							const prevMsg = chronologicalMessages[index - 1];
							const nextMsg = chronologicalMessages[index + 1];
							const replyTarget = item.reply_to_id
								? (messageById.get(item.reply_to_id) ?? null)
								: null;
							return (
								<MessageBubble
									message={item}
									isOwnMessage={item.sender_id === userId}
									currentUserId={userId}
									currentUserAvatarUrl={profile?.avatar_url}
									conversationType={
										conversation?.type ?? "direct"
									}
									participants={conversation?.participants}
									seenByParticipants={seenByMessageMap.get(
										item.id,
									)}
									previousSenderId={
										prevMsg?.message_type === "system"
											? null
											: prevMsg?.sender_id
									}
									nextSenderId={
										nextMsg?.message_type === "system"
											? null
											: nextMsg?.sender_id
									}
									replyToMessage={replyTarget}
									onRetry={handleRetry}
									onLongPress={handleLongPressMessage}
									onSwipeReply={handleSelectReply}
									onJumpToReply={handleJumpToMessage}
									onToggleReaction={(m, emoji) =>
										void handleToggleReaction(m, emoji)
									}
									onEditMessage={handleOpenEdit}
									onTogglePin={(m) =>
										void handleTogglePinMessage(m.id)
									}
									onUnsendMessage={(m) =>
										void handleUnsendMessage(m)
									}
									onMediaPress={handleMediaPress}
								/>
							);
						}}
					/>

					{isScrolledUp ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Jump to latest messages"
							onPress={handleJumpToLatest}
							className="absolute right-4 bottom-4 min-h-11 flex-row items-center gap-1.5 border-2 border-border bg-neo-yellow px-3.5 py-2 shadow-neo-sm active:translate-x-px active:translate-y-px active:shadow-none">
							<ArrowDown
								size={15}
								color={colors.inkOnAccent}
								strokeWidth={2.5}
							/>
							{unreadWhileScrolled > 0 ? (
								<View className="border border-border bg-destructive px-1.5 py-0.5">
									<Text className="font-bold text-3xs text-destructive-solid-foreground tabular-nums">
										{unreadWhileScrolled > 99
											? "99+"
											: unreadWhileScrolled}
									</Text>
								</View>
							) : (
								<Text className="font-bold text-2xs tracking-wider text-neo-ink uppercase">
									LATEST
								</Text>
							)}
						</Pressable>
					) : null}
				</View>
			)}

			{activeTypingNames.length > 0 ? (
				<View className="flex-row items-center gap-2 border-t border-border/20 bg-card px-4 py-1.5">
					<View className="size-1.5 border border-border bg-neo-green" />
					<Text
						numberOfLines={1}
						className="font-mono text-2xs text-muted-foreground">
						{activeTypingNames.length === 1
							? `${activeTypingNames[0]} is typing...`
							: `${activeTypingNames.length} people are typing...`}
					</Text>
				</View>
			) : null}

			{isDirectConversationBlocked ? (
				<View
					style={{ paddingBottom: Math.max(insets.bottom, 12) }}
					className="flex-row items-center justify-between gap-3 border-t-2 border-border bg-surface px-4 py-3">
					<View className="min-w-0 flex-1 flex-row items-center gap-2.5">
						<Ban
							size={16}
							color={colors.destructive}
							strokeWidth={2.3}
						/>
						<Text className="flex-1 font-mono text-xs text-muted-foreground">
							{isOtherBlockedByMe
								? "You blocked this user. Unblock them to send messages."
								: "You cannot message this user."}
						</Text>
					</View>
					{isOtherBlockedByMe && userId && other?.id ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Unblock user"
							disabled={isUnblockingDirect}
							onPress={() => {
								if (isUnblockingDirect) return;
								setIsUnblockingDirect(true);
								void unblockAction(userId, other.id)
									.catch(() => {
										// Store reverts on error
									})
									.finally(() => {
										setIsUnblockingDirect(false);
									});
							}}
							className="min-h-9 shrink-0 cursor-pointer items-center justify-center border-2 border-border bg-card px-3 py-1.5 active:bg-secondary">
							{isUnblockingDirect ? (
								<ActivityIndicator
									size="small"
									color={colors.foreground}
								/>
							) : (
								<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
									UNBLOCK
								</Text>
							)}
						</Pressable>
					) : null}
				</View>
			) : (
				<ChatComposer
					conversationId={conversationId}
					onSend={handleSend}
					replyingTo={replyingTo}
					onCancelReply={() => setReplyingTo(null)}
					onTyping={handleBroadcastTyping}
					isGroup={isGroup}
					disabled={!userId}
					mentionCandidates={mentionCandidates}
				/>
			)}

			<ConversationSettingsSheet
				open={settingsOpen}
				onOpenChange={setSettingsOpen}
				conversation={conversation}
				pinnedMessages={pinnedMessages}
				onUnpinMessage={(msgId) => void handleTogglePinMessage(msgId)}
				onJumpToMessage={(msgId) => void handleJumpToMessage(msgId)}
				onBroadcastMessage={(msg) => {
					void channelRef.current?.send({
						type: "broadcast",
						event: "new_message",
						payload: { message: msg },
					});
				}}
				onLeaveOrDelete={onLeaveOrDelete}
			/>

			<MessageActionsOverlay
				open={messageActionsOpen}
				onOpenChange={setMessageActionsOpen}
				message={selectedMessage}
				anchor={messageActionAnchor}
				currentUserId={userId}
				onToggleReaction={(m, emoji) =>
					void handleToggleReaction(m, emoji)
				}
				onReply={handleSelectReply}
				onEdit={handleOpenEdit}
				onTogglePin={(m) => void handleTogglePinMessage(m.id)}
				onUnsend={(m) => void handleUnsendMessage(m)}
			/>

			<MobileSheet
				open={editSheetOpen}
				onOpenChange={setEditSheetOpen}
				title="EDIT MESSAGE">
				<MobileSheet.Body className="pb-4">
					<TextInput
						value={editDraft}
						onChangeText={setEditDraft}
						multiline
						autoFocus
						textAlignVertical="top"
						placeholder="Update message..."
						placeholderTextColor={colors.placeholder}
						className="min-h-28 border-2 border-border bg-surface p-3.5 font-mono text-[13px] leading-5 text-foreground"
					/>
				</MobileSheet.Body>
				<MobileSheet.Footer className="border-t-2 border-border pt-3 pb-1">
					<View className="flex-row gap-3">
						<NeoButton
							variant="outline"
							size="md"
							className="h-12 flex-1 bg-surface"
							onPress={() => setEditSheetOpen(false)}>
							CANCEL
						</NeoButton>
						<NeoButton
							variant="primary"
							size="md"
							className="h-12 flex-1"
							loading={isSavingEdit}
							disabled={!editDraft.trim()}
							onPress={() => void handleSaveEdit()}>
							SAVE CHANGES
						</NeoButton>
					</View>
				</MobileSheet.Footer>
			</MobileSheet>

			<PostMediaLightboxModal
				visible={Boolean(lightboxState)}
				mediaUrls={lightboxState?.urls ?? []}
				initialIndex={lightboxState?.index ?? 0}
				onClose={() => setLightboxState(null)}
			/>
		</KeyboardAvoidingContainer>
	);
}
