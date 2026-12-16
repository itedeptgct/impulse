const corsHeaders: Record<string, string> = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers":
		"authorization, x-client-info, apikey, content-type, x-webhook-secret",
	"Access-Control-Allow-Methods": "POST, OPTIONS",
};

export interface NotificationRow {
	id: string;
	recipient_id: string;
	actor_id?: string | null;
	type:
		| "comment"
		| "reply"
		| "mention"
		| "message"
		| "moderation"
		| "dispatch"
		| "follow";
	title: string;
	body: string;
	post_id?: string | null;
	comment_id?: string | null;
	conversation_id?: string | null;
	profile_id?: string | null;
	data?: Record<string, unknown> | null;
	read_at?: string | null;
	created_at?: string;
}

export interface WebhookPayload {
	type?: string;
	table?: string;
	schema?: string;
	record?: NotificationRow;
	old_record?: NotificationRow | null;
}

export interface ExpoPushMessage {
	to: string;
	title: string;
	subtitle?: string;
	body: string;
	sound: "default";
	priority: "high";
	ttl: number;
	channelId: string;
	categoryId?: string;
	data: {
		notificationId: string;
		type: string;
		postId: string | null;
		commentId: string | null;
		conversationId: string | null;
		username: string | null;
	};
}

function getDataString(
	data: Record<string, unknown> | null | undefined,
	key: string,
): string | null {
	if (!data || typeof data !== "object") return null;
	const value = data[key];
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

function getDataNumber(
	data: Record<string, unknown> | null | undefined,
	key: string,
): number {
	if (!data || typeof data !== "object") return 0;
	const value = data[key];
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function cleanPushText(raw: unknown): string {
	if (typeof raw !== "string") return "";
	return raw
		.replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
		.replace(/`{1,3}([^`]+)`{1,3}/g, "$1")
		.replace(/[*_~]{1,2}([^*_~]+)[*_~]{1,2}/g, "$1")
		.replace(/^#{1,6}\s+/gm, "")
		.replace(/^>\s+/gm, "")
		.replace(/\s+/g, " ")
		.trim();
}

export function truncateWords(text: string, maxLength: number): string {
	if (text.length <= maxLength) return text;
	const slice = text.slice(0, Math.max(1, maxLength - 1));
	const lastSpace = slice.lastIndexOf(" ");
	const cut =
		lastSpace >= Math.floor(maxLength * 0.55)
			? slice.slice(0, lastSpace)
			: slice;
	return `${cut.trimEnd()}\u2026`;
}

function formatGuildLabel(guild: string | null): string {
	switch (guild) {
		case "octagram":
			return "OCTAGRAM";
		case "chameleon":
			return "CHAMELEON";
		case "blue_jays":
			return "BLUE JAYS";
		default:
			return "IMPULSE";
	}
}

export interface FormattedPushContent {
	title: string;
	subtitle?: string;
	body: string;
	channelId: string;
	categoryId: string;
}

export function formatPushNotificationContent(
	record: NotificationRow,
): FormattedPushContent {
	const data = record.data ?? null;
	const actorUsername = getDataString(data, "actor_username");
	const actorName =
		getDataString(data, "actor_name") ??
		(actorUsername ? `@${actorUsername}` : null) ??
		"Someone";
	const postTitle = cleanPushText(getDataString(data, "post_title"));
	const rawTitle = cleanPushText(record.title);
	const rawBody = cleanPushText(record.body);
	const usernameSubtitle =
		actorUsername && actorName !== `@${actorUsername}`
			? `@${actorUsername}`
			: undefined;

	switch (record.type) {
		case "comment": {
			const title = postTitle
				? `${actorName} commented on "${truncateWords(postTitle, 42)}"`
				: rawTitle || `${actorName} commented on your post`;
			return {
				title,
				subtitle: usernameSubtitle,
				body: rawBody
					? truncateWords(rawBody, 160)
					: "Tap to view the comment.",
				channelId: "default",
				categoryId: "comment",
			};
		}

		case "reply": {
			return {
				title: `${actorName} replied to your comment`,
				subtitle: postTitle
					? truncateWords(postTitle, 48)
					: usernameSubtitle,
				body: rawBody
					? truncateWords(rawBody, 160)
					: "Tap to view the reply.",
				channelId: "default",
				categoryId: "reply",
			};
		}

		case "mention": {
			const mentionSource = getDataString(data, "mention_source");
			const mentionKind = getDataString(data, "mention_kind");
			const mentionTarget = getDataString(data, "mention_target");
			const targetPhrase =
				mentionKind === "everyone"
					? "@everyone"
					: mentionKind === "house" && mentionTarget
						? `@${mentionTarget}`
						: "you";

			if (mentionSource === "message") {
				const convTitle = cleanPushText(
					getDataString(data, "conversation_title"),
				);
				return {
					title: convTitle
						? `${actorName} mentioned ${targetPhrase} in ${truncateWords(convTitle, 36)}`
						: `${actorName} mentioned ${targetPhrase} in a group chat`,
					subtitle: usernameSubtitle,
					body: rawBody
						? truncateWords(rawBody, 160)
						: "Tap to view the message.",
					channelId: "messages",
					categoryId: "mention",
				};
			}

			const inPost =
				mentionSource === "post" ||
				(!mentionSource &&
					rawTitle.toLowerCase().includes("in a post"));
			const title = inPost
				? `${actorName} mentioned ${targetPhrase} in a post`
				: `${actorName} mentioned ${targetPhrase} in a comment`;
			return {
				title,
				subtitle: postTitle
					? truncateWords(postTitle, 48)
					: usernameSubtitle,
				body: rawBody
					? truncateWords(rawBody, 160)
					: "Tap to view where you were mentioned.",
				channelId: "default",
				categoryId: "mention",
			};
		}

		case "message": {
			const convType = getDataString(data, "conversation_type");
			const convTitle = cleanPushText(
				getDataString(data, "conversation_title"),
			);
			const mediaCount = getDataNumber(data, "media_count");
			const attachmentCount = getDataNumber(data, "attachment_count");
			const hasSharedPost = data?.has_shared_post === true;

			let messagePreview = rawBody;
			if (!messagePreview) {
				if (hasSharedPost) {
					messagePreview = "Shared a post";
				} else if (mediaCount > 0) {
					messagePreview =
						mediaCount === 1
							? "Sent a photo"
							: `Sent ${mediaCount} photos`;
				} else if (attachmentCount > 0) {
					messagePreview = "Sent an attachment";
				} else {
					messagePreview = "Sent a message";
				}
			}

			if (convType === "group") {
				const fallbackTitle = convTitle || rawTitle || "Group Chat";
				const bodyText =
					actorName !== "Someone" &&
					!messagePreview.startsWith(`${actorName}:`)
						? `${actorName}: ${messagePreview}`
						: messagePreview;
				return {
					title: truncateWords(fallbackTitle, 56),
					subtitle: actorName !== "Someone" ? actorName : undefined,
					body: truncateWords(bodyText, 160),
					channelId: "messages",
					categoryId: "message",
				};
			}

			return {
				title: truncateWords(
					actorName !== "Someone"
						? actorName
						: rawTitle || "New Message",
					56,
				),
				subtitle: usernameSubtitle,
				body: truncateWords(messagePreview, 160),
				channelId: "messages",
				categoryId: "message",
			};
		}

		case "dispatch": {
			const guildLabel = formatGuildLabel(getDataString(data, "guild"));
			const strippedRawTitle = rawTitle.replace(
				/^(?:\[?(?:OCTAGRAM|CHAMELEON|BLUE JAYS|GLOBAL)\s*(?:DISPATCH)?\]?\s*:?\s*)/i,
				"",
			);
			const headline =
				postTitle || strippedRawTitle || "Official Dispatch";
			const eventLocation = cleanPushText(
				getDataString(data, "event_location"),
			);
			const baseBody =
				rawBody ||
				(headline !== "Official Dispatch"
					? headline
					: "New official dispatch posted.");
			const fullBody =
				eventLocation && !baseBody.includes(eventLocation)
					? `${baseBody} · ${eventLocation}`
					: baseBody;

			return {
				title: `[${guildLabel}] ${truncateWords(headline, 54)}`,
				subtitle: "Official Dispatch",
				body: truncateWords(fullBody, 160),
				channelId: "dispatches",
				categoryId: "dispatch",
			};
		}

		case "moderation": {
			return {
				title: truncateWords(rawTitle || "Moderation Update", 64),
				subtitle: "Impulse Safety",
				body: truncateWords(
					rawBody || "Open the app to review this moderation update.",
					180,
				),
				channelId: "moderation",
				categoryId: "moderation",
			};
		}

		case "follow": {
			return {
				title: `${actorName} started following you`,
				subtitle: usernameSubtitle,
				body: rawBody
					? truncateWords(rawBody, 160)
					: actorUsername
						? `@${actorUsername} is now following your posts.`
						: "Tap to view their profile.",
				channelId: "default",
				categoryId: "follow",
			};
		}

		default: {
			return {
				title: truncateWords(rawTitle || "Impulse", 64),
				body: truncateWords(rawBody, 180),
				channelId: "default",
				categoryId: record.type,
			};
		}
	}
}

export interface ExpoPushTicket {
	status: "ok" | "error";
	id?: string;
	message?: string;
	details?: {
		error?: string;
		[key: string]: unknown;
	};
}

export interface SendPushDeps {
	supabase: any;
	webhookSecret?: string | null;
	expoAccessToken?: string | null;
	sendExpoPush?: (
		messages: ExpoPushMessage[],
	) => Promise<{ data?: ExpoPushTicket[] }>;
}

export function buildExpoPushHeaders(
	expoAccessToken?: string | null,
): Record<string, string> {
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
		Accept: "application/json",
	};
	const trimmed = expoAccessToken?.trim();
	if (trimmed && trimmed.length > 0) {
		headers.Authorization = `Bearer ${trimmed}`;
	}
	return headers;
}

export function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			...corsHeaders,
			"Content-Type": "application/json",
		},
	});
}

const textEncoder = new TextEncoder();

function timingSafeEqualStrings(a: string, b: string): boolean {
	if (!a || !b) return false;
	const aBytes = textEncoder.encode(a);
	const bBytes = textEncoder.encode(b);
	const maxLen = Math.max(aBytes.length, bBytes.length);
	let diff = aBytes.length ^ bBytes.length;
	for (let i = 0; i < maxLen; i++) {
		diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
	}
	return diff === 0;
}

function isExpoPushToken(token: unknown): token is string {
	return (
		typeof token === "string" &&
		(token.startsWith("ExponentPushToken[") ||
			token.startsWith("ExpoPushToken["))
	);
}

function chunkArray<T>(items: T[], size = 100): T[][] {
	const chunks: T[][] = [];
	for (let i = 0; i < items.length; i += size) {
		chunks.push(items.slice(i, i + size));
	}
	return chunks;
}

export async function handleSendPush(
	request: Request,
	deps: SendPushDeps,
): Promise<Response> {
	if (request.method === "OPTIONS") {
		return new Response("ok", { headers: corsHeaders });
	}

	if (request.method !== "POST") {
		return jsonResponse({ error: "Method Not Allowed" }, 405);
	}

	// 1. Require the shared secret because Supabase JWT verification is disabled
	const configuredSecret = deps.webhookSecret?.trim();

	if (!configuredSecret) {
		console.error("[send-push] PUSH_WEBHOOK_SECRET is not configured");
		return jsonResponse(
			{ error: "Push webhook secret is not configured" },
			500,
		);
	}

	const xWebhookSecret = request.headers.get("x-webhook-secret")?.trim();
	const authHeader =
		request.headers.get("authorization") ??
		request.headers.get("Authorization") ??
		"";
	const bearerToken = authHeader.startsWith("Bearer ")
		? authHeader.slice(7).trim()
		: authHeader.startsWith("bearer ")
			? authHeader.slice(7).trim()
			: "";

	const secretMatches =
		(xWebhookSecret
			? timingSafeEqualStrings(xWebhookSecret, configuredSecret)
			: false) ||
		(bearerToken
			? timingSafeEqualStrings(bearerToken, configuredSecret)
			: false);

	if (!secretMatches) {
		return jsonResponse({ error: "Unauthorized" }, 401);
	}

	// 2. Parse JSON payload
	let payload: WebhookPayload;
	try {
		payload = (await request.json()) as WebhookPayload;
	} catch {
		return jsonResponse({ error: "Invalid JSON payload" }, 400);
	}

	const record = payload?.record;
	if (!record || typeof record !== "object" || !record.recipient_id) {
		return jsonResponse(
			{ error: "Missing record or record.recipient_id" },
			400,
		);
	}

	if (record.data && record.data.send_push === false) {
		return jsonResponse({ skipped: "push_opted_out" }, 200);
	}

	const client = deps.supabase;

	// 3. Query notification_preferences (push_enabled) for record.recipient_id
	const { data: pref, error: prefError } = await client
		.from("notification_preferences")
		.select("push_enabled")
		.eq("user_id", record.recipient_id)
		.maybeSingle();

	if (prefError) {
		console.error("[send-push] Error fetching preferences:", prefError);
	}

	if (pref && pref.push_enabled === false) {
		return jsonResponse({ skipped: "push_disabled" }, 200);
	}

	if (record.type === "message" && record.conversation_id) {
		const { data: participantRow, error: participantError } = await client
			.from("conversation_participants")
			.select("is_muted")
			.eq("conversation_id", record.conversation_id)
			.eq("user_id", record.recipient_id)
			.maybeSingle();

		if (participantError) {
			console.error(
				"[send-push] Error checking conversation mute state:",
				participantError,
			);
		} else if (participantRow?.is_muted === true) {
			return jsonResponse({ skipped: "conversation_muted" }, 200);
		}
	}

	// 4. Query user_push_tokens for all expo_push_token rows belonging to record.recipient_id
	const { data: tokenRows, error: tokenError } = await client
		.from("user_push_tokens")
		.select("expo_push_token")
		.eq("user_id", record.recipient_id);

	if (tokenError) {
		console.error("[send-push] Error fetching tokens:", tokenError);
		return jsonResponse({ error: "Failed to fetch push tokens" }, 500);
	}

	const rawTokens: string[] = (
		(tokenRows as Array<{ expo_push_token?: string | null }>) ?? []
	)
		.map((row) => row.expo_push_token)
		.filter((token): token is string => Boolean(token));

	const validTokens = Array.from(new Set(rawTokens.filter(isExpoPushToken)));

	if (validTokens.length === 0) {
		return jsonResponse({ sent: 0 }, 200);
	}

	// 5. Build Expo Push messages
	const actorUsername = getDataString(record.data ?? null, "actor_username");
	const formatted = formatPushNotificationContent(record);

	const pushData = {
		notificationId: record.id,
		type: record.type,
		postId: record.post_id ?? null,
		commentId: record.comment_id ?? null,
		conversationId: record.conversation_id ?? null,
		username: actorUsername,
	};

	const messages: ExpoPushMessage[] = validTokens.map((token) => ({
		to: token,
		title: formatted.title,
		...(formatted.subtitle ? { subtitle: formatted.subtitle } : {}),
		body: formatted.body,
		sound: "default",
		priority: "high",
		ttl: 86400,
		channelId: formatted.channelId,
		categoryId: formatted.categoryId,
		data: pushData,
	}));

	// 6. Send via Expo Push API (chunked at 100)
	const chunks = chunkArray(messages, 100);
	const allTickets: ExpoPushTicket[] = [];
	const tokensToDelete = new Set<string>();
	const expoHeaders = buildExpoPushHeaders(deps.expoAccessToken);

	for (const chunk of chunks) {
		let result: { data?: ExpoPushTicket[] } | null = null;

		if (deps.sendExpoPush) {
			result = await deps.sendExpoPush(chunk);
		} else {
			try {
				const response = await fetch(
					"https://exp.host/--/api/v2/push/send",
					{
						method: "POST",
						headers: expoHeaders,
						body: JSON.stringify(chunk),
					},
				);

				if (!response.ok) {
					console.error(
						`[send-push] Expo push API returned HTTP ${response.status}: ${await response.text()}`,
					);
					continue;
				}

				result = (await response.json()) as { data?: ExpoPushTicket[] };
			} catch (fetchErr) {
				console.error("[send-push] Failed to post to Expo:", fetchErr);
				continue;
			}
		}

		const tickets = result?.data;
		if (Array.isArray(tickets)) {
			allTickets.push(...tickets);
			for (let i = 0; i < chunk.length; i++) {
				const ticket = tickets[i];
				if (
					ticket &&
					ticket.status === "error" &&
					ticket.details?.error === "DeviceNotRegistered"
				) {
					tokensToDelete.add(chunk[i].to);
				}
			}
		}
	}

	// 7. Prune unregistered tokens from user_push_tokens
	if (tokensToDelete.size > 0) {
		const staleList = Array.from(tokensToDelete);
		const { error: deleteError } = await client
			.from("user_push_tokens")
			.delete()
			.eq("user_id", record.recipient_id)
			.in("expo_push_token", staleList);

		if (deleteError) {
			console.error(
				"[send-push] Failed to delete stale push tokens:",
				deleteError,
			);
		} else {
			console.log(
				`[send-push] Pruned ${staleList.length} unregistered token(s) for user ${record.recipient_id}`,
			);
		}
	}

	return jsonResponse(
		{
			sent: messages.length,
			tickets: allTickets,
			pruned: tokensToDelete.size,
		},
		200,
	);
}
