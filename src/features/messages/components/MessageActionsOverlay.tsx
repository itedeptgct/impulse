import Clipboard from "@react-native-clipboard/clipboard";
import * as Haptics from "expo-haptics";
import {
	Copy,
	Download,
	Edit3,
	Menu,
	Pin,
	Plus,
	Reply,
	Trash2,
	X,
} from "lucide-react-native";
import { cn, Portal } from "panelui-native";
import { useEffect, useState } from "react";
import {
	BackHandler,
	Platform,
	Pressable,
	StyleSheet,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import Animated, {
	FadeIn,
	SlideInDown,
	useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { downloadMedia } from "@/features/posts/utils/downloadMedia";
import { getOriginalMediaUrl } from "@/features/posts/utils/media-variants";
import { isVideoUrl } from "@/lib/media-types";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

import { EXTRA_REACTIONS, QUICK_REACTIONS } from "../constants";
import type { OptimisticMessage } from "../types";

export interface MessageActionAnchor {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface MessageActionsOverlayProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	message: OptimisticMessage | null;
	anchor?: MessageActionAnchor;
	currentUserId?: string;
	onToggleReaction: (message: OptimisticMessage, emoji: string) => void;
	onReply: (message: OptimisticMessage) => void;
	onEdit: (message: OptimisticMessage) => void;
	onTogglePin: (message: OptimisticMessage) => void;
	onUnsend: (message: OptimisticMessage) => void;
}

interface ActionItem {
	key: string;
	label: string;
	icon: typeof Reply;
	destructive?: boolean;
	onPress: () => void;
}

const triggerLightHaptic = () => {
	if (Platform.OS !== "web") {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
			() => {},
		);
	}
};

export function MessageActionsOverlay({
	open,
	onOpenChange,
	message,
	anchor,
	currentUserId,
	onToggleReaction,
	onReply,
	onEdit,
	onTogglePin,
	onUnsend,
}: MessageActionsOverlayProps) {
	const insets = useSafeAreaInsets();
	const { height: windowHeight } = useWindowDimensions();
	const colors = useThemeColors();
	const reducedMotion = useReducedMotion();

	const [expandedMoreFor, setExpandedMoreFor] = useState<string | null>(null);
	const [expandedEmojiFor, setExpandedEmojiFor] = useState<string | null>(
		null,
	);

	useEffect(() => {
		if (!open || !message || Platform.OS === "web") return;
		const sub = BackHandler.addEventListener("hardwareBackPress", () => {
			setExpandedMoreFor(null);
			setExpandedEmojiFor(null);
			onOpenChange(false);
			return true;
		});
		return () => sub.remove();
	}, [open, message, onOpenChange]);

	if (!open || !message) {
		return null;
	}

	const moreOpen = open && expandedMoreFor === message.id;
	const emojiPickerOpen = open && expandedEmojiFor === message.id;

	const closeOverlay = () => {
		setExpandedMoreFor(null);
		setExpandedEmojiFor(null);
		onOpenChange(false);
	};

	const isOwnMessage = Boolean(
		currentUserId && message.sender_id === currentUserId,
	);
	const mediaUrls =
		message.attachments && message.attachments.length > 0
			? message.attachments.map((a) => a.url)
			: (message.media_urls ?? []);
	const trimmedContent = message.content?.trim() ?? "";

	const handleSaveImage = async (rawUrl: string) => {
		closeOverlay();
		const url = getOriginalMediaUrl(rawUrl);
		const isVideo = isVideoUrl(url);
		const result = await downloadMedia(url);
		if (result.success) {
			toast.success(isVideo ? "Video saved" : "Image saved");
		} else {
			toast.error(
				result.error ||
					(isVideo
						? "Failed to save video."
						: "Failed to save image."),
			);
		}
	};

	const actions: ActionItem[] = [
		{
			key: "reply",
			label: "REPLY",
			icon: Reply,
			onPress: () => {
				triggerLightHaptic();
				onReply(message);
			},
		},
	];

	if (isOwnMessage && Boolean(message.content)) {
		actions.push({
			key: "edit",
			label: "EDIT",
			icon: Edit3,
			onPress: () => {
				triggerLightHaptic();
				onEdit(message);
			},
		});
	}

	if (mediaUrls.length > 0) {
		actions.push({
			key: "save",
			label: "SAVE",
			icon: Download,
			onPress: () => {
				triggerLightHaptic();
				void handleSaveImage(mediaUrls[0]);
			},
		});
	}

	if (trimmedContent.length > 0) {
		actions.push({
			key: "copy",
			label: "COPY",
			icon: Copy,
			onPress: () => {
				triggerLightHaptic();
				Clipboard.setString(trimmedContent);
				closeOverlay();
				toast.success("Message copied");
			},
		});
	}

	actions.push({
		key: "pin",
		label: message.is_pinned ? "UNPIN" : "PIN",
		icon: Pin,
		onPress: () => {
			triggerLightHaptic();
			onTogglePin(message);
		},
	});

	if (isOwnMessage) {
		actions.push({
			key: "unsend",
			label: "UNSEND",
			icon: Trash2,
			destructive: true,
			onPress: () => {
				triggerLightHaptic();
				onUnsend(message);
			},
		});
	}

	const hasOverflow = actions.length > 4;
	const dockActions = hasOverflow ? actions.slice(0, 3) : actions;
	const overflowActions = hasOverflow ? actions.slice(3) : [];

	const dockReserve = (moreOpen ? 190 : 88) + Math.max(insets.bottom, 12);
	const reactionBarHeight = emojiPickerOpen ? 168 : 60;
	const minTop = insets.top + 16;
	const maxTop = Math.max(
		minTop,
		windowHeight - dockReserve - reactionBarHeight - 16,
	);

	let reactionTop: number;
	if (anchor) {
		const preferredTop = anchor.y - 68;
		const resolvedTop =
			preferredTop < minTop
				? anchor.y + anchor.height + 12
				: preferredTop;
		reactionTop = Math.max(minTop, Math.min(maxTop, resolvedTop));
	} else {
		reactionTop = Math.min(maxTop, Math.max(minTop, windowHeight * 0.42));
	}

	const handleSelectEmoji = (emoji: string) => {
		triggerLightHaptic();
		onToggleReaction(message, emoji);
	};

	return (
		<Portal>
			<Animated.View
				entering={reducedMotion ? undefined : FadeIn.duration(140)}
				style={StyleSheet.absoluteFill}
				className="bg-black/60">
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Dismiss message actions"
					onPress={closeOverlay}
					className="absolute inset-0"
				/>

				{/* Floating Quick-Reaction Bar */}
				<Animated.View
					entering={reducedMotion ? undefined : FadeIn.duration(140)}
					pointerEvents="box-none"
					style={{
						position: "absolute",
						left: 16,
						right: 16,
						top: reactionTop,
						alignItems: "center",
					}}>
					<View className="flex-row items-center gap-1 border-2 border-border bg-surface px-1.5 py-1.5 shadow-neo">
						{QUICK_REACTIONS.map((emoji) => {
							const reacted = Boolean(
								currentUserId &&
								message.reactions?.[emoji]?.includes(
									currentUserId,
								),
							);
							return (
								<Pressable
									key={emoji}
									accessibilityRole="button"
									accessibilityLabel={`React with ${emoji}`}
									accessibilityState={{ selected: reacted }}
									onPress={() => handleSelectEmoji(emoji)}
									className={cn(
										"size-11 items-center justify-center border-2",
										reacted
											? "border-border bg-neo-yellow"
											: "border-transparent active:bg-secondary",
									)}>
									<Text className="text-xl">{emoji}</Text>
								</Pressable>
							);
						})}

						<Pressable
							accessibilityRole="button"
							accessibilityLabel={
								emojiPickerOpen
									? "Close more reactions"
									: "More reactions"
							}
							accessibilityState={{ expanded: emojiPickerOpen }}
							onPress={() => {
								triggerLightHaptic();
								setExpandedEmojiFor((prev) =>
									prev === message.id ? null : message.id,
								);
							}}
							className="size-10 items-center justify-center border-2 border-border bg-card active:bg-secondary">
							{emojiPickerOpen ? (
								<X
									size={18}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
							) : (
								<Plus
									size={18}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
							)}
						</Pressable>
					</View>

					{emojiPickerOpen ? (
						<View className="mt-2 max-w-80 flex-row flex-wrap justify-center gap-1 border-2 border-border bg-surface p-2 shadow-neo">
							{EXTRA_REACTIONS.map((emoji) => {
								const reacted = Boolean(
									currentUserId &&
									message.reactions?.[emoji]?.includes(
										currentUserId,
									),
								);
								return (
									<Pressable
										key={emoji}
										accessibilityRole="button"
										accessibilityLabel={`React with ${emoji}`}
										accessibilityState={{
											selected: reacted,
										}}
										onPress={() => handleSelectEmoji(emoji)}
										className={cn(
											"size-11 items-center justify-center border-2",
											reacted
												? "border-border bg-neo-yellow"
												: "border-transparent active:bg-secondary",
										)}>
										<Text className="text-xl">{emoji}</Text>
									</Pressable>
								);
							})}
						</View>
					) : null}
				</Animated.View>

				{/* Bottom Horizontal Action Dock */}
				<Animated.View
					entering={
						reducedMotion ? undefined : SlideInDown.duration(180)
					}
					style={{
						position: "absolute",
						left: 0,
						right: 0,
						bottom: 0,
					}}>
					{moreOpen && overflowActions.length > 0 ? (
						<View className="border-t-2 border-border bg-card">
							{overflowActions.map((action, index) => {
								const IconComponent = action.icon;
								const isLast =
									index === overflowActions.length - 1;
								return (
									<Pressable
										key={action.key}
										accessibilityRole="button"
										onPress={action.onPress}
										className={cn(
											"min-h-13 flex-row items-center gap-3.5 px-4 py-3 active:bg-secondary",
											!isLast && "border-b border-border",
										)}>
										<IconComponent
											size={18}
											color={
												action.destructive
													? colors.destructive
													: colors.foreground
											}
											strokeWidth={2.3}
										/>
										<Text
											className={cn(
												"font-bold text-xs tracking-wider uppercase",
												action.destructive
													? "text-destructive"
													: "text-foreground",
											)}>
											{action.label}
										</Text>
									</Pressable>
								);
							})}
						</View>
					) : null}

					<View
						style={{ paddingBottom: Math.max(insets.bottom, 12) }}
						className="flex-row items-stretch border-t-2 border-border bg-surface px-1.5 pt-2">
						{dockActions.map((action) => {
							const IconComponent = action.icon;
							return (
								<Pressable
									key={action.key}
									accessibilityRole="button"
									accessibilityLabel={action.label}
									onPress={action.onPress}
									className="min-h-14 flex-1 items-center justify-center gap-1.5 px-1 py-1.5 active:bg-secondary">
									<IconComponent
										size={20}
										color={
											action.destructive
												? colors.destructive
												: colors.foreground
										}
										strokeWidth={2.2}
									/>
									<Text
										numberOfLines={1}
										className={cn(
											"font-bold text-3xs tracking-wider uppercase",
											action.destructive
												? "text-destructive"
												: "text-foreground",
										)}>
										{action.label}
									</Text>
								</Pressable>
							);
						})}

						{hasOverflow ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="More message actions"
								accessibilityState={{ expanded: moreOpen }}
								onPress={() => {
									triggerLightHaptic();
									setExpandedMoreFor((prev) =>
										prev === message.id ? null : message.id,
									);
								}}
								className={cn(
									"min-h-14 flex-1 items-center justify-center gap-1.5 px-1 py-1.5 active:bg-secondary",
									moreOpen && "bg-secondary",
								)}>
								<Menu
									size={20}
									color={colors.foreground}
									strokeWidth={2.2}
								/>
								<Text
									numberOfLines={1}
									className="font-bold text-3xs tracking-wider text-foreground uppercase">
									MORE
								</Text>
							</Pressable>
						) : null}
					</View>
				</Animated.View>
			</Animated.View>
		</Portal>
	);
}
