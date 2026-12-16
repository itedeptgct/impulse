import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import {
	CornerDownRight,
	Image as ImageIcon,
	Send,
	X,
} from "lucide-react-native";
import type { MarkdownEditorHandle } from "panelui-native";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	ScrollView,
	Text,
	type TextInputProps,
	View,
} from "react-native";

import { DescriptionMarkdownEditor } from "@/components/ui";
import type { GuildId } from "@/features/guilds/types";
import { isAllowedPostMediaAsset } from "@/features/posts/api";
import { toast } from "@/lib/toast";
import { useWebImagePaste } from "@/lib/use-web-image-paste";
import { useThemeColors } from "@/theme";

const MAX_COMMENT_MEDIA = 4;

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export interface CommentComposerProps {
	value: string;
	onChangeText: (next: string) => void;
	mediaUrls: string[];
	onChangeMediaUrls: (next: string[]) => void;
	onSubmit: () => void;
	isSubmitting: boolean;
	isSignedIn: boolean;
	replyingTo: { id: string; username: string } | null;
	onCancelReply: () => void;
	bottomInset: number;
	isKeyboardVisible: boolean;
	editorRef: RefObject<MarkdownEditorHandle | null>;
	mentionGuild?: GuildId | null;
}

/**
 * Sticky bottom comment and reply composer modeled after Reddit's collapsible
 * bar: rests as a single-row "Add a comment..." trigger and expands on tap or
 * reply with input on top, optional image attachments, and a bottom action bar.
 */
export function CommentComposer({
	value,
	onChangeText,
	mediaUrls,
	onChangeMediaUrls,
	onSubmit,
	isSubmitting,
	isSignedIn,
	replyingTo,
	onCancelReply,
	bottomInset,
	isKeyboardVisible,
	editorRef,
	mentionGuild = null,
}: CommentComposerProps) {
	const colors = useThemeColors();
	const [isExpanded, setIsExpanded] = useState(false);
	const prevKeyboardVisibleRef = useRef(isKeyboardVisible);
	const wasSubmittingRef = useRef(isSubmitting);

	const expanded =
		isExpanded ||
		Boolean(replyingTo) ||
		value.length > 0 ||
		mediaUrls.length > 0;
	const canSubmit =
		!isSubmitting &&
		(value.trim().length > 0 || mediaUrls.length > 0) &&
		isSignedIn;

	useEffect(() => {
		const wasVisible = prevKeyboardVisibleRef.current;
		prevKeyboardVisibleRef.current = isKeyboardVisible;
		if (
			wasVisible &&
			!isKeyboardVisible &&
			!replyingTo &&
			value.length === 0 &&
			mediaUrls.length === 0
		) {
			setIsExpanded(false);
		}
	}, [isKeyboardVisible, replyingTo, value.length, mediaUrls.length]);

	useEffect(() => {
		const wasSubmitting = wasSubmittingRef.current;
		wasSubmittingRef.current = isSubmitting;
		if (
			wasSubmitting &&
			!isSubmitting &&
			value.length === 0 &&
			mediaUrls.length === 0 &&
			!replyingTo
		) {
			setIsExpanded(false);
		}
	}, [isSubmitting, value.length, mediaUrls.length, replyingTo]);

	const handlePickMedia = async () => {
		if (
			!isSignedIn ||
			isSubmitting ||
			mediaUrls.length >= MAX_COMMENT_MEDIA
		) {
			return;
		}
		triggerHaptic();
		try {
			const remaining = Math.max(1, MAX_COMMENT_MEDIA - mediaUrls.length);
			const result = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images"],
				allowsMultipleSelection: remaining > 1,
				selectionLimit: remaining,
			});
			if (result.canceled || !result.assets?.length) return;

			const validUris = result.assets
				.filter((asset) => isAllowedPostMediaAsset(asset))
				.map((asset) => asset.uri)
				.filter(Boolean);

			if (validUris.length < result.assets.length) {
				toast.error(
					"Only PNG, JPG, WEBP, or GIF images are supported.",
				);
			}

			if (validUris.length > 0) {
				const merged = Array.from(
					new Set([...mediaUrls, ...validUris]),
				).slice(0, MAX_COMMENT_MEDIA);
				onChangeMediaUrls(merged);
			}
		} catch (err: unknown) {
			toast.error(
				(err as Error).message || "Unable to open media library.",
			);
		}
	};

	const handleRemoveMedia = (index: number) => {
		triggerHaptic();
		onChangeMediaUrls(mediaUrls.filter((_, idx) => idx !== index));
	};

	useWebImagePaste({
		enabled:
			expanded &&
			isSignedIn &&
			!isSubmitting &&
			mediaUrls.length < MAX_COMMENT_MEDIA,
		onPasteImages: (images) => {
			const validUris = images
				.filter((asset) => isAllowedPostMediaAsset(asset))
				.map((asset) => asset.uri)
				.filter(Boolean);
			if (validUris.length === 0) return;
			const merged = Array.from(
				new Set([...mediaUrls, ...validUris]),
			).slice(0, MAX_COMMENT_MEDIA);
			onChangeMediaUrls(merged);
			toast.success(
				validUris.length === 1
					? "Image pasted"
					: `${validUris.length} images pasted`,
			);
		},
	});

	const handleKeyPress: NonNullable<TextInputProps["onKeyPress"]> = (e) => {
		if (Platform.OS !== "web") return;
		const event = e.nativeEvent as {
			key: string;
			shiftKey?: boolean;
			isComposing?: boolean;
		};
		if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
			(e as { preventDefault?: () => void }).preventDefault?.();
			if (canSubmit) {
				onSubmit();
			}
			return;
		}
		if (
			event.key === "Escape" &&
			!value.trim() &&
			mediaUrls.length === 0 &&
			!replyingTo
		) {
			setIsExpanded(false);
		}
	};

	const bottomPadding = isKeyboardVisible ? 10 : Math.max(bottomInset, 10);

	if (!expanded) {
		return (
			<View
				style={{ paddingBottom: bottomPadding }}
				className="border-t-2 border-border bg-surface px-3.5 pt-2.5">
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={
						isSignedIn
							? "Add a comment"
							: "Sign in to add a comment"
					}
					disabled={!isSignedIn}
					onPress={() => {
						triggerHaptic();
						setIsExpanded(true);
						requestAnimationFrame(() => {
							editorRef.current?.focus();
						});
					}}
					className={`min-h-11 flex-row items-center justify-between border-2 border-border bg-card px-3.5 py-2.5 ${
						isSignedIn ? "active:bg-secondary" : "opacity-60"
					}`}>
					<Text className="font-mono text-xs text-muted-foreground">
						{isSignedIn
							? "Add a comment..."
							: "Sign in to add a comment..."}
					</Text>
				</Pressable>
			</View>
		);
	}

	return (
		<View
			style={{ paddingBottom: bottomPadding }}
			className="border-t-2 border-border bg-surface px-3.5 pt-2.5">
			<View className="border-2 border-border bg-card">
				{replyingTo && (
					<View className="flex-row items-center justify-between border-b border-border/30 bg-secondary px-3 py-2">
						<View className="min-w-0 flex-1 flex-row items-center gap-1.5 pr-2">
							<CornerDownRight
								size={13}
								color={colors.foreground}
							/>
							<Text
								numberOfLines={1}
								className="font-bold text-2xs tracking-wider text-foreground uppercase">
								Replying to @{replyingTo.username}
							</Text>
						</View>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Cancel reply"
							onPress={() => {
								triggerHaptic();
								onCancelReply();
							}}
							hitSlop={8}
							className="p-0.5 active:opacity-70">
							<X
								size={14}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
					</View>
				)}

				<DescriptionMarkdownEditor
					ref={editorRef}
					showToolbarActions={false}
					hideHeader
					mode="write"
					mentionsPlacement="top"
					showMentions={isSignedIn}
					mentionScope="comment"
					mentionGuild={mentionGuild}
					value={value}
					onChangeText={onChangeText}
					disabled={!isSignedIn || isSubmitting}
					rows={2}
					maxRows={6}
					autoGrow
					autoFocus={isExpanded || Boolean(replyingTo)}
					maxLength={2000}
					enableLinkPreviews={false}
					inputClassName="border-0 bg-card px-3.5 py-3 font-mono text-sm leading-relaxed text-foreground"
					placeholder={
						replyingTo
							? `Reply to @${replyingTo.username}...`
							: "Add a comment..."
					}
					onKeyPress={handleKeyPress}
				/>

				{mediaUrls.length > 0 && (
					<ScrollView
						horizontal
						showsHorizontalScrollIndicator={false}
						keyboardShouldPersistTaps="handled"
						className="border-t border-border/20 bg-card px-3 py-2"
						contentContainerStyle={{ gap: 8 }}>
						{mediaUrls.map((uri, index) => (
							<View
								key={`${uri}-${index}`}
								className="relative size-16 overflow-hidden border-2 border-border bg-black">
								<ExpoImage
									source={{ uri }}
									style={{ width: "100%", height: "100%" }}
									contentFit="cover"
								/>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={`Remove image ${index + 1}`}
									disabled={isSubmitting}
									onPress={() => handleRemoveMedia(index)}
									hitSlop={6}
									className="absolute top-0.5 right-0.5 size-5 items-center justify-center border border-white/60 bg-black/85 active:opacity-75">
									<X
										size={11}
										color="#FFFFFF"
										strokeWidth={2.8}
									/>
								</Pressable>
							</View>
						))}
					</ScrollView>
				)}

				<View className="flex-row items-center justify-between gap-2 border-t border-border/25 bg-surface px-3 py-2">
					<View className="flex-row items-center gap-2.5">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Attach image"
							disabled={
								!isSignedIn ||
								isSubmitting ||
								mediaUrls.length >= MAX_COMMENT_MEDIA
							}
							onPress={() => void handlePickMedia()}
							className={`min-h-8 flex-row items-center gap-1.5 border border-border bg-card px-2.5 py-1 ${
								!isSignedIn ||
								isSubmitting ||
								mediaUrls.length >= MAX_COMMENT_MEDIA
									? "opacity-45"
									: "active:bg-secondary"
							}`}>
							<ImageIcon
								size={13}
								color={colors.foreground}
								strokeWidth={2.3}
							/>
							<Text className="font-bold text-3xs tracking-wider text-foreground uppercase tabular-nums">
								{mediaUrls.length > 0
									? `MEDIA (${mediaUrls.length}/${MAX_COMMENT_MEDIA})`
									: "IMAGE"}
							</Text>
						</Pressable>

						{value.length > 0 && (
							<Text className="font-mono text-3xs text-muted-foreground tabular-nums">
								{value.length}/2000
							</Text>
						)}
					</View>

					<View className="flex-row items-center gap-2">
						{!value.trim() &&
							mediaUrls.length === 0 &&
							!replyingTo && (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Cancel comment"
									onPress={() => {
										triggerHaptic();
										setIsExpanded(false);
									}}
									className="min-h-8 items-center justify-center px-2.5 py-1 active:opacity-70">
									<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										CANCEL
									</Text>
								</Pressable>
							)}

						<Pressable
							accessibilityRole="button"
							accessibilityLabel={
								replyingTo ? "Send reply" : "Post comment"
							}
							disabled={!canSubmit}
							onPress={onSubmit}
							className={`min-h-8 flex-row items-center gap-1.5 border-2 border-border px-3.5 py-1.5 shadow-neo-xs active:translate-x-px active:translate-y-px ${
								canSubmit
									? "bg-neo-green"
									: "bg-secondary opacity-50"
							}`}>
							{isSubmitting ? (
								<ActivityIndicator
									size="small"
									color={colors.foreground}
								/>
							) : (
								<>
									<Send
										size={13}
										color={
											canSubmit
												? colors.inkOnAccent
												: colors.foreground
										}
										strokeWidth={2.5}
									/>
									<Text
										className={`font-bold text-2xs tracking-wider uppercase ${
											canSubmit
												? "text-neo-ink"
												: "text-foreground"
										}`}>
										{replyingTo ? "REPLY" : "COMMENT"}
									</Text>
								</>
							)}
						</Pressable>
					</View>
				</View>
			</View>
		</View>
	);
}
