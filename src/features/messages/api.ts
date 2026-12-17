import type { Profile } from "@/features/auth/types";
import {
	getContentTypeFromExtension,
	readUriAsBinary,
} from "@/features/auth/utils/upload-utils";
import { getMediaKind, isVideoUrl } from "@/lib/media-types";
import {
	validateBatchFileSizes,
	validateUploadFileSize,
} from "@/lib/media-validation";
import { uploadToR2 } from "@/lib/r2-storage";
import { supabase } from "@/lib/supabase";

import type {
	ConversationAttachmentsData,
	ConversationLinkAttachment,
	ConversationMediaAttachment,
	ConversationParticipant,
	DirectConversationSummary,
	Message,
	MessageAttachment,
	SendMessagePayload,
} from "./types";
import {
	calculateUnreadCount,
	extractUrlsFromText,
	sortConversationsByLatest,
} from "./utils";

const MY_PARTICIPATIONS_SELECT = `
	conversation_id,
	last_read_at,
	role,
	is_pinned,
	conversations (
		id,
		type,
		title,
		avatar_url,
		created_by,
		updated_at
	)
`;

const MY_PARTICIPATIONS_WITH_MUTED_SELECT = `
	conversation_id,
	last_read_at,
	role,
	is_pinned,
	is_muted,
	conversations (
		id,
		type,
		title,
		avatar_url,
		created_by,
		updated_at
	)
`;

const ALL_PARTICIPANTS_SELECT = `
	conversation_id,
	user_id,
	role,
	last_read_at,
	is_pinned,
	nickname,
	created_at,
	profiles:user_id (
		id,
		username,
		display_name,
		avatar_url,
		role,
		account_type,
		guild,
		show_active_status,
		last_seen_at
	)
`;

const ALL_PARTICIPANTS_WITH_MUTED_SELECT = `
	conversation_id,
	user_id,
	role,
	last_read_at,
	is_pinned,
	is_muted,
	nickname,
	created_at,
	profiles:user_id (
		id,
		username,
		display_name,
		avatar_url,
		role,
		account_type,
		guild,
		show_active_status,
		last_seen_at
	)
`;

export async function fetchConversations(
	userId: string,
): Promise<DirectConversationSummary[]> {
	// 1. Fetch conversations that current user participates in
	let { data: myParticipations, error: partError } = await supabase
		.from("conversation_participants")
		.select(MY_PARTICIPATIONS_WITH_MUTED_SELECT)
		.eq("user_id", userId);
	if (
		partError &&
		(partError.code === "42703" ||
			partError.code === "PGRST204" ||
			partError.message?.includes("is_muted"))
	) {
		const retry = await supabase
			.from("conversation_participants")
			.select(MY_PARTICIPATIONS_SELECT)
			.eq("user_id", userId);
		myParticipations = retry.data as unknown as typeof myParticipations;
		partError = retry.error;
	}

	if (partError) throw partError;
	if (!myParticipations || myParticipations.length === 0) return [];

	const conversationIds = myParticipations.map((p) => p.conversation_id);

	// 2. Fetch all participants for these conversations with their profiles
	let { data: allParticipants, error: allPartError } = await supabase
		.from("conversation_participants")
		.select(ALL_PARTICIPANTS_WITH_MUTED_SELECT)
		.in("conversation_id", conversationIds);
	if (
		allPartError &&
		(allPartError.code === "42703" ||
			allPartError.code === "PGRST204" ||
			allPartError.message?.includes("is_muted"))
	) {
		const retry = await supabase
			.from("conversation_participants")
			.select(ALL_PARTICIPANTS_SELECT)
			.in("conversation_id", conversationIds);
		allParticipants = retry.data as unknown as typeof allParticipants;
		allPartError = retry.error;
	}

	if (allPartError) throw allPartError;

	// Group participants by conversation
	const participantsByConv = new Map<string, ConversationParticipant[]>();
	const senderProfileByConvAndUser = new Map<string, Profile>();
	(allParticipants || []).forEach((row: any) => {
		const list = participantsByConv.get(row.conversation_id) || [];
		const profile = row.profiles as Profile;
		list.push({
			conversation_id: row.conversation_id,
			user_id: row.user_id,
			role: row.role,
			last_read_at: row.last_read_at,
			is_pinned: Boolean(row.is_pinned),
			is_muted: Boolean(row.is_muted),
			nickname: row.nickname ?? null,
			created_at: row.created_at,
			profile,
		});
		participantsByConv.set(row.conversation_id, list);
		if (profile) {
			senderProfileByConvAndUser.set(
				`${row.conversation_id}:${row.user_id}`,
				profile,
			);
		}
	});

	// 3. Fetch latest message and unread count per conversation via summary RPC
	const summaryByConv = new Map<
		string,
		{ lastMessage: Message | null; unreadCount: number }
	>();

	const { data: rpcSummaries, error: rpcError } = await supabase.rpc(
		"get_conversation_message_summaries",
		{
			p_conversation_ids: conversationIds,
		},
	);

	if (!rpcError && Array.isArray(rpcSummaries)) {
		for (const row of rpcSummaries as Array<{
			conversation_id: string;
			unread_count: number | null;
			last_message_id: string | null;
			last_message_sender_id: string | null;
			last_message_content: string | null;
			last_message_media_urls: string[] | null;
			last_message_attachments: MessageAttachment[] | null;
			last_message_shared_post_id: string | null;
			last_message_type: Message["message_type"] | null;
			last_message_edited_at: string | null;
			last_message_is_pinned: boolean | null;
			last_message_pinned_by: string | null;
			last_message_unsent_at: string | null;
			last_message_created_at: string | null;
		}>) {
			const lastMessage: Message | null =
				row.last_message_id &&
				row.last_message_sender_id &&
				row.last_message_created_at
					? {
							id: row.last_message_id,
							conversation_id: row.conversation_id,
							sender_id: row.last_message_sender_id,
							content: row.last_message_content,
							media_urls: row.last_message_media_urls || [],
							attachments: Array.isArray(
								row.last_message_attachments,
							)
								? row.last_message_attachments
								: undefined,
							shared_post_id: row.last_message_shared_post_id,
							message_type: row.last_message_type ?? "text",
							edited_at: row.last_message_edited_at ?? null,
							is_pinned: Boolean(row.last_message_is_pinned),
							pinned_by: row.last_message_pinned_by ?? null,
							unsent_at: row.last_message_unsent_at ?? null,
							created_at: row.last_message_created_at,
							sender: senderProfileByConvAndUser.get(
								`${row.conversation_id}:${row.last_message_sender_id}`,
							),
						}
					: null;

			summaryByConv.set(row.conversation_id, {
				lastMessage,
				unreadCount: row.unread_count ?? 0,
			});
		}
	} else if (
		rpcError &&
		rpcError.code !== "42883" &&
		rpcError.code !== "PGRST202" &&
		!rpcError.message?.includes("get_conversation_message_summaries")
	) {
		throw rpcError;
	} else {
		// Bounded fallback before migration is applied
		const { data: recentMessages, error: msgError } = await supabase
			.from("messages")
			.select(
				`
				id,
				conversation_id,
				sender_id,
				content,
				media_urls,
				attachments,
				shared_post_id,
				message_type,
				edited_at,
				is_pinned,
				pinned_by,
				unsent_at,
				created_at,
				sender:sender_id (
					id,
					username,
					display_name,
					avatar_url,
					role,
					account_type,
					guild
				)
			`,
			)
			.in("conversation_id", conversationIds)
			.order("created_at", { ascending: false })
			.limit(Math.max(200, conversationIds.length * 25));

		if (msgError) throw msgError;

		const messagesByConv = new Map<string, Message[]>();
		(recentMessages || []).forEach((row: any) => {
			const list = messagesByConv.get(row.conversation_id) || [];
			list.push({
				id: row.id,
				conversation_id: row.conversation_id,
				sender_id: row.sender_id,
				content: row.content,
				media_urls: row.media_urls || [],
				attachments: Array.isArray(row.attachments)
					? row.attachments
					: undefined,
				shared_post_id: row.shared_post_id,
				message_type: row.message_type ?? "text",
				edited_at: row.edited_at ?? null,
				is_pinned: Boolean(row.is_pinned),
				pinned_by: row.pinned_by ?? null,
				unsent_at: row.unsent_at ?? null,
				created_at: row.created_at,
				sender: row.sender as Profile,
			});
			messagesByConv.set(row.conversation_id, list);
		});

		for (const part of myParticipations) {
			const convMessages = messagesByConv.get(part.conversation_id) || [];
			summaryByConv.set(part.conversation_id, {
				lastMessage: convMessages[0] || null,
				unreadCount: calculateUnreadCount(
					convMessages,
					part.last_read_at,
					userId,
				),
			});
		}
	}

	const summaries: DirectConversationSummary[] = [];

	for (const part of myParticipations) {
		const conv = part.conversations as any;
		if (!conv) continue;

		const convParticipants =
			participantsByConv.get(part.conversation_id) || [];
		const otherParticipant =
			convParticipants.find((p) => p.user_id !== userId)?.profile || null;
		const msgSummary = summaryByConv.get(part.conversation_id);

		summaries.push({
			id: conv.id,
			type: conv.type,
			title: conv.title,
			avatar_url: conv.avatar_url,
			created_by: conv.created_by ?? null,
			updated_at: conv.updated_at,
			is_pinned: Boolean(part.is_pinned),
			is_muted: Boolean((part as { is_muted?: boolean }).is_muted),
			last_message: msgSummary?.lastMessage ?? null,
			unread_count: msgSummary?.unreadCount ?? 0,
			other_participant: otherParticipant,
			participants: convParticipants,
		});
	}

	return sortConversationsByLatest(summaries);
}

export async function getOrCreateDirectConversation(
	targetUserId: string,
): Promise<string> {
	const { data, error } = await supabase.rpc(
		"get_or_create_direct_conversation",
		{
			target_user_id: targetUserId,
		},
	);

	if (error) throw error;
	return data as string;
}

export async function createGroupConversation(
	title: string,
	participantIds: string[],
): Promise<string> {
	const { data, error } = await supabase.rpc("create_group_conversation", {
		p_title: title,
		p_participant_ids: participantIds,
	});

	if (error) throw error;
	return data as string;
}

const BASE_MESSAGE_SELECT = `
	id,
	conversation_id,
	sender_id,
	content,
	media_urls,
	attachments,
	shared_post_id,
	message_type,
	edited_at,
	is_pinned,
	pinned_by,
	unsent_at,
	created_at,
	sender:sender_id (
		id,
		username,
		display_name,
		avatar_url,
		role,
		account_type,
		guild
	),
	shared_post:shared_post_id (
		id,
		title,
		content,
		image_url,
		post_type,
		guild,
		event_date,
		event_location,
		created_at,
		author:author_id (
			id,
			username,
			display_name,
			avatar_url,
			role,
			account_type,
			guild
		)
	)
`;

const EXTENDED_MESSAGE_SELECT = `
	id,
	conversation_id,
	sender_id,
	content,
	media_urls,
	attachments,
	shared_post_id,
	reply_to_id,
	reactions,
	message_type,
	edited_at,
	is_pinned,
	pinned_by,
	unsent_at,
	created_at,
	sender:sender_id (
		id,
		username,
		display_name,
		avatar_url,
		role,
		account_type,
		guild
	),
	shared_post:shared_post_id (
		id,
		title,
		content,
		image_url,
		post_type,
		guild,
		event_date,
		event_location,
		created_at,
		author:author_id (
			id,
			username,
			display_name,
			avatar_url,
			role,
			account_type,
			guild
		)
	)
`;

function isMissingColumnError(err: unknown): boolean {
	const e = err as { code?: string; message?: string } | null;
	if (!e) return false;
	return (
		e.code === "42703" ||
		e.code === "PGRST204" ||
		Boolean(e.message?.includes("reply_to_id")) ||
		Boolean(e.message?.includes("reactions"))
	);
}

function normalizeReactions(raw: unknown): Record<string, string[]> {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
	const out: Record<string, string[]> = {};
	for (const [emoji, users] of Object.entries(
		raw as Record<string, unknown>,
	)) {
		if (Array.isArray(users)) {
			const clean = users.filter(
				(u): u is string => typeof u === "string",
			);
			if (clean.length > 0) {
				out[emoji] = clean;
			}
		}
	}
	return out;
}

function mapMessageRow(row: any): Message {
	const rawSender = Array.isArray(row.sender) ? row.sender[0] : row.sender;
	const rawPost = Array.isArray(row.shared_post)
		? row.shared_post[0]
		: row.shared_post;

	return {
		id: row.id,
		conversation_id: row.conversation_id,
		sender_id: row.sender_id,
		content: row.content,
		media_urls: row.media_urls || [],
		attachments: Array.isArray(row.attachments)
			? row.attachments
			: undefined,
		shared_post_id: row.shared_post_id,
		reply_to_id: row.reply_to_id ?? null,
		reactions: normalizeReactions(row.reactions),
		message_type: row.message_type ?? "text",
		edited_at: row.edited_at ?? null,
		is_pinned: Boolean(row.is_pinned),
		pinned_by: row.pinned_by ?? null,
		unsent_at: row.unsent_at ?? null,
		created_at: row.created_at,
		sender: rawSender as unknown as Profile,
		shared_post: rawPost as unknown as Message["shared_post"],
	};
}

export async function fetchMessages(
	conversationId: string,
	limit = 50,
	before?: string,
): Promise<Message[]> {
	const runQuery = (selectCols: string) => {
		let q = supabase
			.from("messages")
			.select(selectCols)
			.eq("conversation_id", conversationId)
			.order("created_at", { ascending: false })
			.limit(limit);
		if (before) {
			q = q.lt("created_at", before);
		}
		return q;
	};

	let { data, error } = await runQuery(EXTENDED_MESSAGE_SELECT);
	if (error && isMissingColumnError(error)) {
		const fallback = await runQuery(BASE_MESSAGE_SELECT);
		data = fallback.data;
		error = fallback.error;
	}
	if (error) throw error;

	return (data || []).map(mapMessageRow);
}

export async function sendMessage(
	conversationId: string,
	senderId: string,
	payload: SendMessagePayload,
): Promise<Message> {
	const baseInsert = {
		conversation_id: conversationId,
		sender_id: senderId,
		content: payload.content?.trim() || null,
		media_urls: payload.mediaUrls || [],
		attachments: payload.attachments || [],
		shared_post_id: payload.sharedPostId || null,
		message_type: payload.messageType || "text",
	};

	const extendedInsert = payload.replyToId
		? { ...baseInsert, reply_to_id: payload.replyToId }
		: baseInsert;

	const first = await supabase
		.from("messages")
		.insert(extendedInsert)
		.select(EXTENDED_MESSAGE_SELECT)
		.single();

	let data: any = first.data;
	let error = first.error;

	if (error && isMissingColumnError(error)) {
		const fallback = await supabase
			.from("messages")
			.insert(baseInsert)
			.select(BASE_MESSAGE_SELECT)
			.single();
		data = fallback.data;
		error = fallback.error;
	}

	if (error) throw error;
	return mapMessageRow(data);
}

export function applyReactionToggle(
	current: Record<string, string[]> | undefined,
	emoji: string,
	userId: string,
): Record<string, string[]> {
	const next: Record<string, string[]> = { ...(current ?? {}) };
	const existing = next[emoji] ?? [];
	if (existing.includes(userId)) {
		const remaining = existing.filter((id) => id !== userId);
		if (remaining.length === 0) {
			delete next[emoji];
		} else {
			next[emoji] = remaining;
		}
	} else {
		next[emoji] = [...existing, userId];
	}
	return next;
}

export async function toggleMessageReaction(
	messageId: string,
	emoji: string,
	userId: string,
	currentReactions?: Record<string, string[]>,
): Promise<Record<string, string[]>> {
	const nextReactions = applyReactionToggle(currentReactions, emoji, userId);
	const { error } = await supabase
		.from("messages")
		.update({ reactions: nextReactions })
		.eq("id", messageId);

	if (error && !isMissingColumnError(error)) {
		throw error;
	}

	return nextReactions;
}

export async function markConversationRead(
	conversationId: string,
	userId: string,
): Promise<void> {
	const { error } = await supabase
		.from("conversation_participants")
		.update({ last_read_at: new Date().toISOString() })
		.eq("conversation_id", conversationId)
		.eq("user_id", userId);

	if (error) throw error;
}

export async function uploadChatMedia(
	userId: string,
	binaryData: ArrayBuffer | Uint8Array,
	extension = "jpg",
	contentType = "image/jpeg",
	onProgress?: (progress: number) => void,
): Promise<string> {
	const filePath = `${userId}/chat/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${extension}`;
	const { publicUrl } = await uploadToR2(
		"post-media",
		filePath,
		binaryData,
		contentType,
		onProgress ? { onProgress } : undefined,
	);
	if (!publicUrl) {
		throw new Error("Chat media upload did not return a public URL");
	}
	return publicUrl;
}

export async function uploadChatMediaFromUri(
	userId: string,
	uri: string,
	mimeTypeHint?: string | null,
	onProgress?: (progress: number) => void,
): Promise<string> {
	const isOpaqueUri =
		uri.startsWith("data:") ||
		uri.startsWith("blob:") ||
		uri.startsWith("content:") ||
		uri.startsWith("ph:");
	const cleanUri = uri.split("?")[0] ?? uri;
	const extCandidate =
		!isOpaqueUri && cleanUri.includes(".")
			? cleanUri.split(".").pop()?.toLowerCase()
			: null;
	const uriExtension =
		extCandidate && extCandidate.length <= 5 ? extCandidate : null;
	const normalizedHint = mimeTypeHint?.split(";")[0]?.trim().toLowerCase();
	const fallbackMime =
		normalizedHint || getContentTypeFromExtension(uriExtension || "jpg");

	const { data: binaryData, contentType } = await readUriAsBinary(
		uri,
		fallbackMime,
	);
	const mime = (contentType || "").split(";")[0].trim().toLowerCase();
	const extension =
		mime === "image/png"
			? "png"
			: mime === "image/webp"
				? "webp"
				: mime === "image/gif"
					? "gif"
					: mime === "image/jpeg" || mime === "image/jpg"
						? "jpg"
						: mime === "video/mp4" || mime === "video/x-m4v"
							? "mp4"
							: mime === "video/quicktime"
								? "mov"
								: mime === "video/webm"
									? "webm"
									: uriExtension || "jpg";

	return uploadChatMedia(
		userId,
		binaryData,
		extension,
		contentType,
		onProgress,
	);
}

export async function togglePinConversation(
	conversationId: string,
	userId: string,
	isPinned: boolean,
): Promise<void> {
	const { error } = await supabase
		.from("conversation_participants")
		.update({ is_pinned: isPinned })
		.eq("conversation_id", conversationId)
		.eq("user_id", userId);

	if (error) throw error;
}

export async function toggleMuteConversation(
	conversationId: string,
	userId: string,
	isMuted: boolean,
): Promise<void> {
	const { error } = await supabase
		.from("conversation_participants")
		.update({ is_muted: isMuted })
		.eq("conversation_id", conversationId)
		.eq("user_id", userId);

	if (error) throw error;
}

export async function markAllConversationsRead(userId: string): Promise<void> {
	const { error } = await supabase
		.from("conversation_participants")
		.update({ last_read_at: new Date().toISOString() })
		.eq("user_id", userId);

	if (error) throw error;
}

export async function deleteOrLeaveConversation(
	conversationId: string,
): Promise<void> {
	const { error } = await supabase.rpc("delete_or_leave_conversation", {
		p_conversation_id: conversationId,
	});

	if (error) throw error;
}

export async function updateConversationTitle(
	conversationId: string,
	title: string | null,
): Promise<void> {
	const trimmed = title?.trim() || null;
	const { error } = await supabase
		.from("conversations")
		.update({ title: trimmed })
		.eq("id", conversationId);

	if (error) throw error;
}

export async function setParticipantNickname(
	conversationId: string,
	targetUserId: string,
	nickname: string | null,
): Promise<void> {
	const trimmed = nickname?.trim() || null;
	const { error } = await supabase
		.from("conversation_participants")
		.update({ nickname: trimmed })
		.eq("conversation_id", conversationId)
		.eq("user_id", targetUserId);

	if (error) throw error;
}

export async function editMessage(
	messageId: string,
	content: string,
): Promise<Message> {
	const trimmed = content.trim();
	if (!trimmed) {
		throw new Error("Message content cannot be empty");
	}
	const { data, error } = await supabase
		.from("messages")
		.update({
			content: trimmed,
			edited_at: new Date().toISOString(),
		})
		.eq("id", messageId)
		.select()
		.single();

	if (error) throw error;
	return {
		...data,
		media_urls: data.media_urls || [],
	} as Message;
}

export async function togglePinMessage(
	messageId: string,
	isPinned: boolean,
	userId: string,
): Promise<void> {
	const { error } = await supabase
		.from("messages")
		.update({
			is_pinned: isPinned,
			pinned_by: isPinned ? userId : null,
		})
		.eq("id", messageId);

	if (error) throw error;
}

export async function unsendMessage(messageId: string): Promise<Message> {
	const { data, error } = await supabase
		.from("messages")
		.update({
			content: null,
			media_urls: [],
			attachments: [],
			shared_post_id: null,
			is_pinned: false,
			pinned_by: null,
			unsent_at: new Date().toISOString(),
		})
		.eq("id", messageId)
		.select()
		.single();

	if (error) throw error;
	return {
		...data,
		media_urls: [],
		attachments: [],
	} as Message;
}

export async function sendSystemMessage(
	conversationId: string,
	senderId: string,
	content: string,
): Promise<Message> {
	return sendMessage(conversationId, senderId, {
		content,
		messageType: "system",
	});
}

export async function addGroupMember(
	conversationId: string,
	targetUserId: string,
): Promise<ConversationParticipant> {
	const { data, error } = await supabase
		.from("conversation_participants")
		.insert({
			conversation_id: conversationId,
			user_id: targetUserId,
			role: "member",
		})
		.select(
			`
			conversation_id,
			user_id,
			role,
			last_read_at,
			is_pinned,
			nickname,
			created_at,
			profiles:user_id (
				id,
				username,
				display_name,
				avatar_url,
				role,
				account_type,
				guild,
				show_active_status,
				last_seen_at
			)
		`,
		)
		.single();

	if (error) throw error;
	return {
		conversation_id: data.conversation_id,
		user_id: data.user_id,
		role: data.role,
		last_read_at: data.last_read_at,
		is_pinned: Boolean(data.is_pinned),
		nickname: data.nickname ?? null,
		created_at: data.created_at,
		profile: data.profiles as unknown as Profile,
	};
}

export async function removeGroupMember(
	conversationId: string,
	targetUserId: string,
): Promise<void> {
	const { error } = await supabase
		.from("conversation_participants")
		.delete()
		.eq("conversation_id", conversationId)
		.eq("user_id", targetUserId);

	if (error) throw error;
}

export async function updateGroupAvatar(
	conversationId: string,
	actorId: string,
	actorName: string,
	uri: string,
	fileSize?: number | null,
): Promise<{ avatarUrl: string; systemMessage: Message | null }> {
	const validation = validateUploadFileSize(fileSize);
	if (!validation.valid) {
		throw new Error(
			validation.error || "File exceeds the 20 MB size limit.",
		);
	}

	const avatarUrl = await uploadChatMediaFromUri(actorId, uri);

	const { error } = await supabase
		.from("conversations")
		.update({ avatar_url: avatarUrl })
		.eq("id", conversationId);

	if (error) throw error;

	let systemMessage: Message | null = null;
	try {
		systemMessage = await sendSystemMessage(
			conversationId,
			actorId,
			`${actorName} updated the group photo.`,
		);
	} catch {
		// System announcement failure should not block the avatar update
	}

	return { avatarUrl, systemMessage };
}

export async function deleteGroupConversation(
	conversationId: string,
): Promise<void> {
	const { error } = await supabase.rpc("delete_empty_group_conversation", {
		target_conversation_id: conversationId,
	});

	if (error) throw error;
}

export interface BatchImageAssetInput {
	uri: string;
	width?: number;
	height?: number;
	fileSize?: number | null;
	type?: "image" | "video";
	mimeType?: string | null;
}

export async function sendBatchImageMessage(
	conversationId: string,
	senderId: string,
	assets: BatchImageAssetInput[],
	caption?: string,
	replyToId?: string | null,
	onProgress?: (progress: number) => void,
): Promise<Message> {
	const validation = validateBatchFileSizes(assets);
	if (!validation.valid) {
		throw new Error(
			validation.error || "File exceeds the upload size limit.",
		);
	}

	const progresses =
		onProgress && assets.length > 0
			? new Array<number>(assets.length).fill(0)
			: null;
	if (onProgress) {
		onProgress(0);
	}

	const uploadedUrls = await Promise.all(
		assets.map((asset, index) =>
			uploadChatMediaFromUri(
				senderId,
				asset.uri,
				asset.mimeType,
				progresses && onProgress
					? (p) => {
							progresses[index] = p;
							const total =
								progresses.reduce((sum, v) => sum + v, 0) /
								assets.length;
							onProgress(Math.min(1, Math.max(0, total)));
						}
					: undefined,
			),
		),
	);

	const attachments: MessageAttachment[] = assets.map((asset, index) => ({
		url: uploadedUrls[index],
		type:
			asset.type ??
			(isVideoUrl(uploadedUrls[index]) ||
			getMediaKind(asset.uri, asset.mimeType) === "video"
				? "video"
				: "image"),
		width: asset.width,
		height: asset.height,
		size: asset.fileSize ?? undefined,
	}));

	const message = await sendMessage(conversationId, senderId, {
		content: caption,
		mediaUrls: uploadedUrls,
		attachments,
		replyToId,
	});

	await supabase
		.from("conversations")
		.update({ updated_at: new Date().toISOString() })
		.eq("id", conversationId);

	return message;
}

const ATTACHMENT_MESSAGE_SELECT = `
	id,
	sender_id,
	content,
	media_urls,
	attachments,
	created_at,
	sender:sender_id (
		id,
		username,
		display_name
	)
`;

const LINK_MESSAGE_SELECT = `
	id,
	sender_id,
	content,
	created_at,
	sender:sender_id (
		id,
		username,
		display_name
	)
`;

interface AttachmentMessageRow {
	id: string;
	sender_id: string;
	content: string | null;
	media_urls?: string[] | null;
	attachments?: MessageAttachment[] | null;
	created_at: string;
	sender?:
		| { id: string; username?: string | null; display_name?: string | null }
		| Array<{
				id: string;
				username?: string | null;
				display_name?: string | null;
		  }>
		| null;
}

function getAttachmentSenderName(row: AttachmentMessageRow): string {
	const rawSender = Array.isArray(row.sender) ? row.sender[0] : row.sender;
	return rawSender?.display_name || rawSender?.username || "User";
}

export async function fetchConversationAttachments(
	conversationId: string,
): Promise<ConversationAttachmentsData> {
	const [mediaRes, linkRes] = await Promise.all([
		supabase
			.from("messages")
			.select(ATTACHMENT_MESSAGE_SELECT)
			.eq("conversation_id", conversationId)
			.is("unsent_at", null)
			.neq("message_type", "system")
			.neq("media_urls", "{}")
			.order("created_at", { ascending: false })
			.limit(200),
		supabase
			.from("messages")
			.select(LINK_MESSAGE_SELECT)
			.eq("conversation_id", conversationId)
			.is("unsent_at", null)
			.neq("message_type", "system")
			.or(
				"content.ilike.%http://%,content.ilike.%https://%,content.ilike.%www.%",
			)
			.order("created_at", { ascending: false })
			.limit(200),
	]);

	if (mediaRes.error) throw mediaRes.error;
	if (linkRes.error) throw linkRes.error;

	const media: ConversationMediaAttachment[] = [];
	for (const row of (mediaRes.data || []) as AttachmentMessageRow[]) {
		const senderName = getAttachmentSenderName(row);
		const seenUrls = new Set<string>();
		const candidates = [
			...(Array.isArray(row.attachments)
				? row.attachments.map((att) => att?.url).filter(Boolean)
				: []),
			...(Array.isArray(row.media_urls) ? row.media_urls : []),
		];

		candidates.forEach((rawUrl, index) => {
			if (typeof rawUrl !== "string" || !rawUrl.trim()) return;
			const cleanUrl = rawUrl.trim();
			if (seenUrls.has(cleanUrl)) return;
			seenUrls.add(cleanUrl);
			media.push({
				id: `${row.id}-media-${index}`,
				messageId: row.id,
				url: cleanUrl,
				senderId: row.sender_id,
				senderName,
				createdAt: row.created_at,
			});
		});
	}

	const links: ConversationLinkAttachment[] = [];
	for (const row of (linkRes.data || []) as AttachmentMessageRow[]) {
		const content = row.content?.trim();
		if (!content) continue;
		const extracted = extractUrlsFromText(content);
		if (extracted.length === 0) continue;

		const senderName = getAttachmentSenderName(row);
		extracted.forEach((item, index) => {
			links.push({
				id: `${row.id}-link-${index}`,
				messageId: row.id,
				url: item.url,
				displayUrl: item.displayUrl,
				domain: item.domain,
				snippet: content,
				senderId: row.sender_id,
				senderName,
				createdAt: row.created_at,
			});
		});
	}

	return { media, links };
}
