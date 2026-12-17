import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage, type ImageLoadEventData } from "expo-image";
import { router } from "expo-router";
import {
	AlertCircle,
	Edit3,
	MoreHorizontal,
	Pin,
	Plus,
	RefreshCw,
	Reply,
	Trash2,
	X,
} from "lucide-react-native";
import { Avatar, cn, Menu, Message, Tooltip } from "panelui-native";
import { Fragment, memo, useCallback, useMemo, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	Extrapolation,
	interpolate,
	runOnJS,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";

import { UploadProgressBar } from "@/components/ui/UploadProgressBar";
import { VideoThumbnail } from "@/components/ui/VideoPlayer";
import { UserRoleBadge } from "@/features/auth/components/UserRoleBadge";
import {
	getFeedMediaUrl,
	getOriginalMediaUrl,
} from "@/features/posts/utils/media-variants";
import { parseMentionSegments } from "@/features/posts/utils/mentions";
import { handleSpecialMentionPress } from "@/features/posts/utils/special-mention-navigation";
import { isVideoUrl } from "@/lib/media-types";
import { useResponsiveLayout } from "@/lib/responsive";
import { ensureReadableColor, isLightColor, useThemeColors } from "@/theme";

import { EXTRA_REACTIONS, QUICK_REACTIONS } from "../constants";
import type {
	ConversationParticipant,
	ConversationType,
	MessageAttachment,
	OptimisticMessage,
} from "../types";
import {
	formatMessageTime,
	getParticipantDisplayName,
	isMediaOnlyMessage,
	isMessageSeenByOthers,
	shouldShowSenderHeader,
} from "../utils";
import type { MessageActionAnchor } from "./MessageActionsOverlay";
import { SharedPostEmbedCard } from "./SharedPostEmbedCard";

const SWIPE_REPLY_THRESHOLD = 48;
const MAX_SWIPE_X = 72;
const SWIPE_SPRING_CONFIG = { damping: 20, stiffness: 280, mass: 0.6 } as const;

function getSenderInitials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return "U";
	if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
	return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

interface MessageBubbleProps {
	message: OptimisticMessage;
	isOwnMessage: boolean;
	currentUserId?: string;
	currentUserAvatarUrl?: string | null;
	conversationType: ConversationType;
	participants?: ConversationParticipant[];
	seenByParticipants?: ConversationParticipant[];
	previousSenderId?: string | null;
	nextSenderId?: string | null;
	replyToMessage?: OptimisticMessage | null;
	onRetry?: (message: OptimisticMessage) => void;
	onLongPress?: (
		message: OptimisticMessage,
		anchor?: MessageActionAnchor,
	) => void;
	onSwipeReply?: (message: OptimisticMessage) => void;
	onJumpToReply?: (messageId: string) => void;
	onToggleReaction?: (message: OptimisticMessage, emoji: string) => void;
	onEditMessage?: (message: OptimisticMessage) => void;
	onTogglePin?: (message: OptimisticMessage) => void;
	onUnsendMessage?: (message: OptimisticMessage) => void;
	onMediaPress?: (urls: string[], index: number) => void;
}

interface MediaCollageProps {
	messageId: string;
	urls: string[];
	attachments?: MessageAttachment[] | null;
	uploadProgress?: number | null;
	onMediaPress?: (urls: string[], index: number) => void;
	onLongPress: () => void;
}

function MediaCollage({
	messageId,
	urls,
	attachments,
	uploadProgress,
	onMediaPress,
	onLongPress,
}: MediaCollageProps) {
	const { isWideViewport } = useResponsiveLayout();
	const [singleAspectRatio, setSingleAspectRatio] = useState<number | null>(
		null,
	);
	const [fallbackToOriginal, setFallbackToOriginal] = useState<
		Record<string, true>
	>({});

	if (urls.length === 0) return null;

	const collageWidth = isWideViewport ? 380 : 240;

	const resolveDisplayUri = (uri: string) =>
		fallbackToOriginal[uri]
			? getOriginalMediaUrl(uri)
			: getFeedMediaUrl(uri);

	const markFallback = (uri: string) => {
		const feedUri = getFeedMediaUrl(uri);
		const originalUri = getOriginalMediaUrl(uri);
		if (feedUri === originalUri) return;
		setFallbackToOriginal((prev) =>
			prev[uri] ? prev : { ...prev, [uri]: true },
		);
	};

	const handleSingleLoad = (event: ImageLoadEventData) => {
		const naturalW = event?.source?.width;
		const naturalH = event?.source?.height;
		if (!naturalW || !naturalH || naturalW <= 0 || naturalH <= 0) return;
		const ratio = naturalW / naturalH;
		setSingleAspectRatio((prev) => (prev === ratio ? prev : ratio));
	};

	const renderTile = (
		url: string,
		index: number,
		styleClass: string,
		extraCount = 0,
		tileStyle?: { width?: number; height?: number },
	) => {
		const isVideo =
			attachments?.[index]?.type === "video" || isVideoUrl(url);
		const displayUri = isVideo
			? getOriginalMediaUrl(url)
			: resolveDisplayUri(url);
		return (
			<Pressable
				key={`${messageId}-media-${index}`}
				accessibilityRole="imagebutton"
				accessibilityLabel={
					isVideo
						? `Play video ${index + 1} of ${urls.length}`
						: `View media ${index + 1} of ${urls.length} fullscreen`
				}
				onPress={() => onMediaPress?.(urls, index)}
				onLongPress={onLongPress}
				delayLongPress={300}
				style={tileStyle}
				className={`relative cursor-pointer overflow-hidden border-2 border-border bg-primary hover:opacity-95 active:opacity-90 ${styleClass}`}>
				{isVideo ? (
					<VideoThumbnail
						uri={displayUri}
						compact={urls.length > 1}
					/>
				) : (
					<ExpoImage
						source={{ uri: displayUri }}
						recyclingKey={displayUri}
						style={{ width: "100%", height: "100%" }}
						contentFit="cover"
						contentPosition="center"
						onLoad={
							urls.length === 1 ? handleSingleLoad : undefined
						}
						onError={() => markFallback(url)}
					/>
				)}
				{extraCount > 0 ? (
					<View className="absolute inset-0 items-center justify-center bg-black/65">
						<Text className="font-display text-lg text-white">
							+{extraCount}
						</Text>
					</View>
				) : null}
			</Pressable>
		);
	};

	const renderCollageContent = () => {
		if (urls.length === 1) {
			const firstIsVideo =
				attachments?.[0]?.type === "video" || isVideoUrl(urls[0]);
			const minHeight = 140;
			const maxHeight = isWideViewport ? 360 : 280;
			const fallbackHeight = firstIsVideo
				? Math.round(collageWidth * (9 / 16))
				: isWideViewport
					? 240
					: 184;
			const singleHeight =
				!firstIsVideo && singleAspectRatio
					? Math.max(
							minHeight,
							Math.min(
								maxHeight,
								Math.round(collageWidth / singleAspectRatio),
							),
						)
					: fallbackHeight;

			return renderTile(urls[0], 0, "", 0, {
				width: collageWidth,
				height: singleHeight,
			});
		}

		if (urls.length === 2) {
			const tileHeight = isWideViewport ? 192 : 144;
			return (
				<View
					style={{ width: collageWidth }}
					className="flex-row gap-1">
					{renderTile(urls[0], 0, "flex-1", 0, {
						height: tileHeight,
					})}
					{renderTile(urls[1], 1, "flex-1", 0, {
						height: tileHeight,
					})}
				</View>
			);
		}

		if (urls.length === 3) {
			const collageHeight = isWideViewport ? 260 : 196;
			return (
				<View
					style={{ width: collageWidth, height: collageHeight }}
					className="flex-row gap-1">
					{renderTile(urls[0], 0, "h-full flex-1")}
					<View className="flex-1 gap-1">
						{renderTile(urls[1], 1, "flex-1")}
						{renderTile(urls[2], 2, "flex-1")}
					</View>
				</View>
			);
		}

		const extraCount = urls.length > 4 ? urls.length - 4 : 0;
		const rowHeight = isWideViewport ? 144 : 112;

		return (
			<View style={{ width: collageWidth }} className="gap-1">
				<View className="flex-row gap-1">
					{renderTile(urls[0], 0, "flex-1", 0, { height: rowHeight })}
					{renderTile(urls[1], 1, "flex-1", 0, { height: rowHeight })}
				</View>
				<View className="flex-row gap-1">
					{renderTile(urls[2], 2, "flex-1", 0, { height: rowHeight })}
					{renderTile(urls[3], 3, "flex-1", extraCount, {
						height: rowHeight,
					})}
				</View>
			</View>
		);
	};

	const showProgress =
		typeof uploadProgress === "number" && Number.isFinite(uploadProgress);

	return (
		<View style={{ width: collageWidth }} className="relative">
			{renderCollageContent()}
			{showProgress ? (
				<View className="pointer-events-none absolute inset-x-0 bottom-0">
					<UploadProgressBar
						variant="overlay"
						progress={uploadProgress}
					/>
				</View>
			) : null}
		</View>
	);
}

export const MessageBubble = memo(function MessageBubble({
	message,
	isOwnMessage,
	currentUserId,
	currentUserAvatarUrl,
	conversationType,
	participants,
	seenByParticipants,
	previousSenderId,
	nextSenderId,
	replyToMessage,
	onRetry,
	onLongPress,
	onSwipeReply,
	onJumpToReply,
	onToggleReaction,
	onEditMessage,
	onTogglePin,
	onUnsendMessage,
	onMediaPress,
}: MessageBubbleProps) {
	const colors = useThemeColors();
	const bubbleAnchorRef = useRef<View>(null);
	const [menuOpen, setMenuOpen] = useState(false);
	const [showMoreReactions, setShowMoreReactions] = useState(false);
	const [isHovered, setIsHovered] = useState(false);
	const showWebActions = isHovered || menuOpen;
	const reducedMotion = useReducedMotion();
	const translateX = useSharedValue(0);
	const hasTriggeredHaptic = useSharedValue(false);

	const showSender = shouldShowSenderHeader(
		conversationType,
		isOwnMessage,
		message.sender_id,
		previousSenderId,
	);
	const isSameSenderAsNext = nextSenderId === message.sender_id;

	const senderParticipant = participants?.find(
		(p) => p.user_id === message.sender_id,
	);
	const senderProfile = senderParticipant?.profile ?? message.sender;
	const fallbackSenderName =
		senderProfile?.display_name || senderProfile?.username || "User";
	const senderName = participants
		? getParticipantDisplayName(
				participants,
				message.sender_id,
				senderProfile,
			)
		: fallbackSenderName;
	const rawAvatarUrl =
		senderProfile?.avatar_url ??
		(isOwnMessage ? currentUserAvatarUrl : null) ??
		null;
	const avatarUrl =
		rawAvatarUrl && rawAvatarUrl.startsWith("http") ? rawAvatarUrl : null;
	const senderInitials = getSenderInitials(senderName);

	const timeStr = formatMessageTime(message.created_at);
	const isUnsent = Boolean(message.unsent_at);
	const isSystem = message.message_type === "system" && !isUnsent;
	const tooltipLabel = `${timeStr}${message.edited_at && !isUnsent ? " · edited" : ""}`;
	const canInteract = !isUnsent && !isSystem && message.status !== "sending";
	const mediaOnly =
		isMediaOnlyMessage(message) && !replyToMessage && !message.reply_to;
	const mediaUrls =
		message.attachments && message.attachments.length > 0
			? message.attachments.map((a) => a.url)
			: (message.media_urls ?? []);

	const triggerThresholdHaptic = useCallback(() => {
		if (Platform.OS !== "web") {
			void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
				() => {},
			);
		}
	}, []);

	const triggerSwipeReply = useCallback(() => {
		onSwipeReply?.(message);
	}, [message, onSwipeReply]);

	const canSwipe =
		Platform.OS !== "web" && canInteract && Boolean(onSwipeReply);

	const swipeGesture = useMemo(() => {
		return Gesture.Pan()
			.enabled(canSwipe)
			.activeOffsetX(16)
			.failOffsetX(-10)
			.failOffsetY([-10, 10])
			.onUpdate((e) => {
				"worklet";
				const rawX = Math.max(0, e.translationX);
				const damped =
					rawX <= SWIPE_REPLY_THRESHOLD
						? rawX
						: SWIPE_REPLY_THRESHOLD +
							(rawX - SWIPE_REPLY_THRESHOLD) * 0.25;
				const nextX = Math.min(MAX_SWIPE_X, damped);
				translateX.set(nextX);

				if (
					nextX >= SWIPE_REPLY_THRESHOLD &&
					!hasTriggeredHaptic.value
				) {
					hasTriggeredHaptic.set(true);
					runOnJS(triggerThresholdHaptic)();
				} else if (
					nextX < SWIPE_REPLY_THRESHOLD &&
					hasTriggeredHaptic.value
				) {
					hasTriggeredHaptic.set(false);
				}
			})
			.onEnd(() => {
				"worklet";
				if (translateX.value >= SWIPE_REPLY_THRESHOLD) {
					runOnJS(triggerSwipeReply)();
				}
			})
			.onFinalize(() => {
				"worklet";
				hasTriggeredHaptic.set(false);
				translateX.set(
					reducedMotion
						? withTiming(0, { duration: 120 })
						: withSpring(0, SWIPE_SPRING_CONFIG),
				);
			});
	}, [
		canSwipe,
		hasTriggeredHaptic,
		reducedMotion,
		translateX,
		triggerSwipeReply,
		triggerThresholdHaptic,
	]);

	const rowAnimatedStyle = useAnimatedStyle(() => ({
		transform: [{ translateX: translateX.value }],
	}));

	const replyIndicatorStyle = useAnimatedStyle(() => ({
		opacity: interpolate(
			translateX.value,
			[0, 14, SWIPE_REPLY_THRESHOLD],
			[0, 0.5, 1],
			Extrapolation.CLAMP,
		),
		transform: [
			{
				translateX: interpolate(
					translateX.value,
					[0, SWIPE_REPLY_THRESHOLD],
					[-12, 4],
					Extrapolation.CLAMP,
				),
			},
			{
				scale: interpolate(
					translateX.value,
					[0, SWIPE_REPLY_THRESHOLD, MAX_SWIPE_X],
					[0.65, 1, 1.08],
					Extrapolation.CLAMP,
				),
			},
		],
	}));

	const reactionEntries = useMemo(() => {
		const map = message.reactions ?? {};
		return Object.entries(map).filter(([, users]) => users.length > 0);
	}, [message.reactions]);

	const replyPreview = useMemo(() => {
		if (replyToMessage) {
			const rSender = participants
				? getParticipantDisplayName(
						participants,
						replyToMessage.sender_id,
						replyToMessage.sender,
					)
				: replyToMessage.sender?.display_name ||
					replyToMessage.sender?.username ||
					"User";
			const hasVideo =
				replyToMessage.attachments?.some((a) => a.type === "video") ||
				replyToMessage.media_urls?.some((u) => isVideoUrl(u));
			const rText = replyToMessage.unsent_at
				? "Message unsent"
				: replyToMessage.content?.trim() ||
					((replyToMessage.media_urls?.length ?? 0) > 0
						? hasVideo
							? "[Video]"
							: "[Photo]"
						: "Message");
			return {
				id: replyToMessage.id,
				senderName: rSender,
				text: rText,
			};
		}
		if (message.reply_to) {
			return {
				id: message.reply_to.id,
				senderName: message.reply_to.sender_name || "User",
				text:
					message.reply_to.content?.trim() ||
					(message.reply_to.has_media ? "[Photo]" : "Message"),
			};
		}
		return null;
	}, [replyToMessage, message.reply_to, participants]);

	if (isSystem) {
		return (
			<View className="my-2.5 items-center px-6">
				<View className="border border-border/25 bg-card px-3 py-1">
					<Text className="text-center font-mono text-2xs text-muted-foreground">
						{message.content}
					</Text>
				</View>
			</View>
		);
	}

	const isSeen =
		isOwnMessage &&
		message.status !== "sending" &&
		message.status !== "failed" &&
		isMessageSeenByOthers(
			message.created_at,
			message.sender_id,
			participants,
		);

	const hasSeenAvatars = Boolean(
		seenByParticipants && seenByParticipants.length > 0,
	);
	const statusLabel =
		message.status === "sending"
			? "Sending..."
			: message.status === "failed"
				? "Failed"
				: "Sent";

	const ownReplyAccent = ensureReadableColor(colors.green, colors.primary);
	const ownReplySurfaceClass = isLightColor(colors.primary)
		? "bg-black/10"
		: "bg-white/10";

	const handleLongPress = () => {
		if (!canInteract) return;
		if (Platform.OS !== "web") {
			void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
				() => {},
			);
		}
		if (bubbleAnchorRef.current?.measureInWindow) {
			bubbleAnchorRef.current.measureInWindow((x, y, width, height) => {
				onLongPress?.(
					message,
					width > 0 && height > 0
						? { x, y, width, height }
						: undefined,
				);
			});
			return;
		}
		onLongPress?.(message);
	};

	return (
		<GestureDetector gesture={swipeGesture}>
			<View
				onPointerEnter={
					Platform.OS === "web" ? () => setIsHovered(true) : undefined
				}
				onPointerLeave={
					Platform.OS === "web"
						? () => setIsHovered(false)
						: undefined
				}
				className={cn(
					"relative w-full",
					isSameSenderAsNext ? "mb-1.5" : "mb-3",
				)}>
				{canSwipe ? (
					<Animated.View
						pointerEvents="none"
						style={replyIndicatorStyle}
						className="absolute top-0 bottom-0 left-0 justify-center">
						<View className="size-8 items-center justify-center border-2 border-border bg-neo-yellow shadow-neo-xs">
							<Reply
								size={15}
								color={colors.inkOnAccent}
								strokeWidth={2.5}
							/>
						</View>
					</Animated.View>
				) : null}

				<Animated.View style={rowAnimatedStyle}>
					{showSender ? (
						<View className="mb-1 ml-10 flex-row flex-wrap items-center gap-1.5">
							<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
								{senderName}
							</Text>
							<UserRoleBadge
								role={senderProfile?.role}
								accountType={senderProfile?.account_type}
								size="sm"
							/>
						</View>
					) : null}

					<Message
						align={isOwnMessage ? "end" : "start"}
						stacked={isSameSenderAsNext}
						className="items-end gap-2">
						<Message.Avatar>
							<Avatar
								size="sm"
								source={
									avatarUrl ? { uri: avatarUrl } : undefined
								}
								fallback={senderInitials}
								className="rounded-none border-2 border-border bg-card shadow-neo-xs"
								imageProps={{ style: { borderRadius: 0 } }}
							/>
						</Message.Avatar>

						<Message.Content className="max-w-[80%] gap-1">
							<View
								className={cn(
									"max-w-full items-center gap-1.5",
									isOwnMessage
										? "flex-row-reverse"
										: "flex-row",
								)}>
								<Tooltip
									openOn="press"
									duration={2000}
									label={`Sent at ${tooltipLabel}`}>
									<Tooltip.Trigger className="max-w-full min-w-0 shrink">
										<View
											ref={bubbleAnchorRef}
											collapsable={false}
											className="max-w-full">
											{isUnsent ? (
												<Pressable className="max-w-full">
													<Message.Bubble className="rounded-none border border-dashed border-border/50 bg-card px-3.5 py-2">
														<Message.BubbleContent className="font-mono-italic text-xs text-muted-foreground">
															{senderName} unsent
															a message
														</Message.BubbleContent>
													</Message.Bubble>
												</Pressable>
											) : mediaOnly ? (
												<Pressable className="max-w-full">
													<MediaCollage
														messageId={message.id}
														urls={mediaUrls}
														attachments={
															message.attachments
														}
														uploadProgress={
															message.status ===
															"sending"
																? (message.uploadProgress ??
																	null)
																: null
														}
														onMediaPress={
															onMediaPress
														}
														onLongPress={
															handleLongPress
														}
													/>
												</Pressable>
											) : (
												<Pressable
													onLongPress={
														handleLongPress
													}
													delayLongPress={300}
													className="max-w-full">
													<Message.Bubble
														className={cn(
															"rounded-none border-2 border-border px-3.5 py-2.5 shadow-neo-xs",
															isOwnMessage
																? "bg-primary"
																: "bg-surface",
														)}>
														{replyPreview ? (
															<Pressable
																accessibilityRole="button"
																accessibilityLabel={`Jump to replied message from ${replyPreview.senderName}`}
																onPress={() =>
																	onJumpToReply?.(
																		replyPreview.id,
																	)
																}
																style={
																	isOwnMessage
																		? {
																				borderLeftColor:
																					ownReplyAccent,
																			}
																		: undefined
																}
																className={cn(
																	"mb-2 border-l-2 px-2.5 py-1.5",
																	isOwnMessage
																		? ownReplySurfaceClass
																		: "border-l-border bg-card",
																)}>
																<View className="flex-row items-center gap-1">
																	<Reply
																		size={
																			10
																		}
																		color={
																			isOwnMessage
																				? ownReplyAccent
																				: colors.foreground
																		}
																		strokeWidth={
																			2.5
																		}
																	/>
																	<Text
																		numberOfLines={
																			1
																		}
																		style={
																			isOwnMessage
																				? {
																						color: ownReplyAccent,
																					}
																				: undefined
																		}
																		className={cn(
																			"font-bold text-3xs tracking-wider uppercase",
																			isOwnMessage
																				? undefined
																				: "text-foreground",
																		)}>
																		{
																			replyPreview.senderName
																		}
																	</Text>
																</View>
																<Text
																	numberOfLines={
																		1
																	}
																	className={cn(
																		"mt-0.5 font-mono text-2xs",
																		isOwnMessage
																			? "text-primary-foreground/80"
																			: "text-muted-foreground",
																	)}>
																	{
																		replyPreview.text
																	}
																</Text>
															</Pressable>
														) : null}

														{mediaUrls.length >
														0 ? (
															<View className="mb-2">
																<MediaCollage
																	messageId={
																		message.id
																	}
																	urls={
																		mediaUrls
																	}
																	attachments={
																		message.attachments
																	}
																	uploadProgress={
																		message.status ===
																		"sending"
																			? (message.uploadProgress ??
																				null)
																			: null
																	}
																	onMediaPress={
																		onMediaPress
																	}
																	onLongPress={
																		handleLongPress
																	}
																/>
															</View>
														) : null}

														{message.content ? (
															<Text
																key={`${message.id}-${message.content.length}`}
																textBreakStrategy="simple"
																android_hyphenationFrequency="none"
																style={
																	Platform.OS ===
																	"android"
																		? {
																				paddingRight: 2,
																			}
																		: undefined
																}
																className={cn(
																	"font-mono text-[13px] leading-5",
																	isOwnMessage
																		? "text-primary-foreground"
																		: "text-foreground",
																)}>
																{parseMentionSegments(
																	message.content,
																).map(
																	(
																		segment,
																		index,
																	) => {
																		if (
																			segment.type ===
																			"special_mention"
																		) {
																			const chipClass =
																				segment.handle ===
																				"everyone"
																					? "bg-neo-yellow text-neo-ink font-bold"
																					: segment.handle ===
																						  "octagram"
																						? isOwnMessage
																							? "bg-surface text-foreground font-bold"
																							: "bg-primary text-primary-foreground font-bold"
																						: segment.handle ===
																							  "chameleon"
																							? "bg-neo-green text-neo-ink font-bold"
																							: "bg-neo-cyan text-neo-ink font-bold";

																			if (
																				segment.handle ===
																				"everyone"
																			) {
																				return (
																					<Text
																						key={`${index}-${segment.handle}`}
																						accessibilityRole="text"
																						className={
																							chipClass
																						}>
																						{`\u00A0${segment.value}\u00A0`}
																					</Text>
																				);
																			}

																			return (
																				<Text
																					key={`${index}-${segment.handle}`}
																					accessibilityRole="link"
																					onPress={(
																						e,
																					) => {
																						e.stopPropagation();
																						handleSpecialMentionPress(
																							segment.handle,
																							useAuthStore.getState()
																								.profile,
																						);
																					}}
																					className={
																						chipClass
																					}>
																					{`\u00A0${segment.value}\u00A0`}
																				</Text>
																			);
																		}
																		if (
																			segment.type ===
																			"mention"
																		) {
																			return (
																				<Text
																					key={`${index}-${segment.username}`}
																					accessibilityRole="link"
																					onPress={(
																						e,
																					) => {
																						e.stopPropagation();
																						router.push(
																							`/u/${segment.username}` as never,
																						);
																					}}
																					className={cn(
																						"font-bold underline",
																						isOwnMessage
																							? "text-neo-green"
																							: "text-accent",
																					)}>
																					{
																						segment.value
																					}
																				</Text>
																			);
																		}
																		return (
																			<Fragment
																				key={
																					index
																				}>
																				{
																					segment.value
																				}
																			</Fragment>
																		);
																	},
																)}
															</Text>
														) : null}

														{message.shared_post_id ? (
															<SharedPostEmbedCard
																post={
																	message.shared_post
																}
																sharedPostId={
																	message.shared_post_id
																}
															/>
														) : null}
													</Message.Bubble>
												</Pressable>
											)}
										</View>
									</Tooltip.Trigger>
									<Tooltip.Content
										variant="surface"
										placement="top"
										align={isOwnMessage ? "end" : "start"}
										offset={8}
										className="rounded-none border-2 border-border bg-surface px-2.5 py-1 shadow-neo-xs">
										<Tooltip.Arrow className="rounded-none border-border bg-surface" />
										<Tooltip.Text className="font-mono text-2xs text-foreground tabular-nums">
											{tooltipLabel}
										</Tooltip.Text>
									</Tooltip.Content>
								</Tooltip>

								{Platform.OS === "web" && canInteract ? (
									<Message.Actions
										pointerEvents={
											showWebActions ? "auto" : "none"
										}
										className={cn(
											"shrink-0 gap-1 transition-opacity",
											showWebActions
												? "opacity-100"
												: "opacity-0",
										)}>
										{onSwipeReply ? (
											<Pressable
												accessibilityRole="button"
												accessibilityLabel="Reply to message"
												onPress={() =>
													onSwipeReply(message)
												}
												className="size-7 cursor-pointer items-center justify-center border-2 border-border bg-surface hover:bg-neo-yellow active:translate-x-px active:translate-y-px">
												<Reply
													size={13}
													color={colors.foreground}
													strokeWidth={2.5}
												/>
											</Pressable>
										) : null}

										<Menu
											open={menuOpen}
											onOpenChange={(nextOpen) => {
												setMenuOpen(nextOpen);
												if (!nextOpen) {
													setShowMoreReactions(false);
												}
											}}>
											<Menu.Trigger>
												<Pressable
													accessibilityRole="button"
													accessibilityLabel="Message actions"
													className="size-7 cursor-pointer items-center justify-center border-2 border-border bg-surface hover:bg-secondary active:translate-x-px active:translate-y-px">
													<MoreHorizontal
														size={14}
														color={
															colors.foreground
														}
														strokeWidth={2.5}
													/>
												</Pressable>
											</Menu.Trigger>
											<Menu.Content
												align={
													isOwnMessage
														? "end"
														: "start"
												}
												width={268}
												scrollable={false}
												className="rounded-none p-1.5 shadow-neo">
												<Menu.Background className="rounded-none border-2 border-border bg-surface" />

												{onToggleReaction ? (
													<>
														<View className="flex-row items-center justify-between gap-1 px-1 py-1">
															{QUICK_REACTIONS.map(
																(emoji) => {
																	const reacted =
																		Boolean(
																			currentUserId &&
																			message.reactions?.[
																				emoji
																			]?.includes(
																				currentUserId,
																			),
																		);
																	return (
																		<Pressable
																			key={
																				emoji
																			}
																			accessibilityRole="button"
																			accessibilityLabel={`React with ${emoji}`}
																			onPress={() => {
																				setMenuOpen(
																					false,
																				);
																				setShowMoreReactions(
																					false,
																				);
																				onToggleReaction(
																					message,
																					emoji,
																				);
																			}}
																			className={cn(
																				"size-8 cursor-pointer items-center justify-center border border-border",
																				reacted
																					? "bg-neo-yellow"
																					: "bg-card hover:bg-secondary",
																			)}>
																			<Text className="text-sm">
																				{
																					emoji
																				}
																			</Text>
																		</Pressable>
																	);
																},
															)}
															<Pressable
																accessibilityRole="button"
																accessibilityLabel={
																	showMoreReactions
																		? "Close more reactions"
																		: "More reactions"
																}
																accessibilityState={{
																	expanded:
																		showMoreReactions,
																}}
																onPress={() =>
																	setShowMoreReactions(
																		(
																			prev,
																		) =>
																			!prev,
																	)
																}
																className="size-8 cursor-pointer items-center justify-center border border-border bg-card hover:bg-secondary">
																{showMoreReactions ? (
																	<X
																		size={
																			14
																		}
																		color={
																			colors.foreground
																		}
																		strokeWidth={
																			2.5
																		}
																	/>
																) : (
																	<Plus
																		size={
																			14
																		}
																		color={
																			colors.foreground
																		}
																		strokeWidth={
																			2.5
																		}
																	/>
																)}
															</Pressable>
														</View>
														{showMoreReactions ? (
															<View className="flex-row flex-wrap gap-1 px-1 pt-1.5">
																{EXTRA_REACTIONS.map(
																	(emoji) => {
																		const reacted =
																			Boolean(
																				currentUserId &&
																				message.reactions?.[
																					emoji
																				]?.includes(
																					currentUserId,
																				),
																			);
																		return (
																			<Pressable
																				key={
																					emoji
																				}
																				accessibilityRole="button"
																				accessibilityLabel={`React with ${emoji}`}
																				onPress={() => {
																					setMenuOpen(
																						false,
																					);
																					setShowMoreReactions(
																						false,
																					);
																					onToggleReaction(
																						message,
																						emoji,
																					);
																				}}
																				className={cn(
																					"size-8 cursor-pointer items-center justify-center border border-border",
																					reacted
																						? "bg-neo-yellow"
																						: "bg-card hover:bg-secondary",
																				)}>
																				<Text className="text-sm">
																					{
																						emoji
																					}
																				</Text>
																			</Pressable>
																		);
																	},
																)}
															</View>
														) : null}
														<Menu.Separator className="my-1 bg-border" />
													</>
												) : null}

												{onSwipeReply ? (
													<Menu.Item
														className="rounded-none py-2"
														icon={
															<Reply
																size={15}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.4
																}
															/>
														}
														onSelect={() =>
															onSwipeReply(
																message,
															)
														}>
														<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
															Reply
														</Text>
													</Menu.Item>
												) : null}

												{isOwnMessage &&
												Boolean(message.content) &&
												onEditMessage ? (
													<Menu.Item
														className="rounded-none py-2"
														icon={
															<Edit3
																size={15}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.4
																}
															/>
														}
														onSelect={() =>
															onEditMessage(
																message,
															)
														}>
														<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
															Edit message
														</Text>
													</Menu.Item>
												) : null}

												{onTogglePin ? (
													<Menu.Item
														className="rounded-none py-2"
														icon={
															<Pin
																size={15}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.4
																}
															/>
														}
														onSelect={() =>
															onTogglePin(message)
														}>
														<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
															{message.is_pinned
																? "Unpin message"
																: "Pin message"}
														</Text>
													</Menu.Item>
												) : null}

												{isOwnMessage &&
												onUnsendMessage ? (
													<>
														<Menu.Separator className="my-1 bg-border" />
														<Menu.Item
															variant="destructive"
															className="rounded-none py-2"
															icon={
																<Trash2
																	size={15}
																	color="#ff2a00"
																	strokeWidth={
																		2.4
																	}
																/>
															}
															onSelect={() =>
																onUnsendMessage(
																	message,
																)
															}>
															<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
																Unsend message
															</Text>
														</Menu.Item>
													</>
												) : null}
											</Menu.Content>
										</Menu>
									</Message.Actions>
								) : null}
							</View>
						</Message.Content>
					</Message>

					{!isUnsent && reactionEntries.length > 0 ? (
						<View
							className={cn(
								"mt-1 flex-row flex-wrap gap-1",
								isOwnMessage
									? "justify-end pr-10"
									: "justify-start pl-10",
							)}>
							{reactionEntries.map(([emoji, users]) => {
								const reacted = Boolean(
									currentUserId &&
									users.includes(currentUserId),
								);
								return (
									<Pressable
										key={emoji}
										accessibilityRole="button"
										accessibilityLabel={`Toggle ${emoji} reaction (${users.length})`}
										onPress={() =>
											onToggleReaction?.(message, emoji)
										}
										hitSlop={4}
										className={cn(
											"flex-row items-center gap-1 border-2 border-border px-2 py-0.5",
											reacted
												? "bg-neo-yellow"
												: "bg-surface",
										)}>
										<Text className="text-xs">{emoji}</Text>
										<Text
											className={cn(
												"font-bold text-3xs tabular-nums",
												reacted
													? "text-neo-ink"
													: "text-foreground",
											)}>
											{users.length}
										</Text>
									</Pressable>
								);
							})}
						</View>
					) : null}

					{(() => {
						const showPinnedBadge = Boolean(
							message.is_pinned && !isUnsent,
						);
						const showEditedLabel = Boolean(
							message.edited_at && !isUnsent,
						);
						const showStatusLabel =
							isOwnMessage &&
							(message.status === "sending" ||
								message.status === "failed" ||
								(!isSameSenderAsNext &&
									!isSeen &&
									!hasSeenAvatars));
						const showRetryButton = Boolean(
							isOwnMessage &&
							message.status === "failed" &&
							onRetry,
						);
						const showFooter =
							showPinnedBadge ||
							showEditedLabel ||
							showStatusLabel ||
							showRetryButton;

						const visibleSeen =
							seenByParticipants?.slice(0, 5) ?? [];
						const extraSeenCount = Math.max(
							0,
							(seenByParticipants?.length ?? 0) - 5,
						);

						if (!showFooter && !hasSeenAvatars) return null;

						const footerParts = [
							showEditedLabel ? "edited" : null,
							showStatusLabel ? statusLabel : null,
						].filter(Boolean);

						return (
							<View className="mt-1 gap-1">
								{showFooter ? (
									<View
										className={cn(
											"flex-row items-center gap-1.5",
											isOwnMessage
												? "justify-end pr-10"
												: "justify-start pl-10",
										)}>
										{showPinnedBadge ? (
											<Pin
												size={10}
												color={colors.foreground}
												strokeWidth={2.5}
											/>
										) : null}
										{footerParts.length > 0 ? (
											<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
												{footerParts.join(" · ")}
											</Text>
										) : null}

										{showRetryButton && onRetry ? (
											<Pressable
												accessibilityRole="button"
												accessibilityLabel="Retry sending message"
												onPress={() => onRetry(message)}
												hitSlop={6}
												className="flex-row items-center gap-1 border border-destructive bg-destructive/10 px-2 py-0.5">
												<AlertCircle
													size={11}
													color={colors.destructive}
												/>
												<Text className="font-bold text-2xs text-destructive uppercase">
													RETRY
												</Text>
												<RefreshCw
													size={10}
													color={colors.destructive}
												/>
											</Pressable>
										) : null}
									</View>
								) : null}

								{hasSeenAvatars ? (
									<View
										accessibilityLabel={`Seen by ${visibleSeen
											.map(
												(p) =>
													p.profile?.display_name ||
													p.profile?.username ||
													"member",
											)
											.join(", ")}`}
										className={cn(
											"flex-row items-center justify-end",
											isOwnMessage ? "pr-10" : "pr-1",
										)}>
										{visibleSeen.map((participant, idx) => {
											const seenName =
												participant.profile
													?.display_name ||
												participant.profile?.username ||
												"User";
											const seenAvatarUrl =
												participant.profile?.avatar_url;
											const hasImage = Boolean(
												seenAvatarUrl &&
												seenAvatarUrl.startsWith(
													"http",
												),
											);
											return (
												<View
													key={participant.user_id}
													style={
														idx > 0
															? { marginLeft: -4 }
															: undefined
													}
													className="size-4 items-center justify-center overflow-hidden rounded-full border border-background bg-secondary">
													{hasImage ? (
														<ExpoImage
															source={{
																uri: seenAvatarUrl!,
															}}
															style={{
																width: "100%",
																height: "100%",
																borderRadius: 999,
															}}
															contentFit="cover"
														/>
													) : (
														<Text className="font-bold text-[8px] leading-none text-foreground">
															{getSenderInitials(
																seenName,
															).slice(0, 1)}
														</Text>
													)}
												</View>
											);
										})}
										{extraSeenCount > 0 ? (
											<View
												style={{ marginLeft: -4 }}
												className="h-4 min-w-4 items-center justify-center rounded-full border border-background bg-card px-1">
												<Text className="font-bold text-[8px] leading-none text-foreground tabular-nums">
													+{extraSeenCount}
												</Text>
											</View>
										) : null}
									</View>
								) : null}
							</View>
						);
					})()}
				</Animated.View>
			</View>
		</GestureDetector>
	);
});
