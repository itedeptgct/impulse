import type { Profile } from "@auth/types";
import { Image as ExpoImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Camera, ImagePlus, Reply, Send, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { VideoThumbnail } from "@/components/ui/VideoPlayer";
import { MentionAutocomplete } from "@/features/posts/components/MentionAutocomplete";
import { useKeyboardState } from "@/lib/keyboard";
import { isVideoAsset, isVideoUrl } from "@/lib/media-types";
import {
	validateBatchFileSizes,
	validateUploadFileSize,
} from "@/lib/media-validation";
import { toast } from "@/lib/toast";
import { useWebImagePaste } from "@/lib/use-web-image-paste";
import { useThemeColors } from "@/theme";

import { useMessagesStore } from "../store";

export interface SelectedChatImage {
	uri: string;
	width?: number;
	height?: number;
	fileSize?: number | null;
	type?: "image" | "video";
	mimeType?: string | null;
}

export interface ChatReplyTarget {
	id: string;
	senderName: string;
	preview: string;
}

const INPUT_LINE_HEIGHT = 20;
const MIN_INPUT_HEIGHT = 44;
const INPUT_VERTICAL_PADDING = Platform.OS === "web" ? 24 : 20;
const MAX_INPUT_LINES = Platform.OS === "web" ? 4 : 6;
const MAX_INPUT_HEIGHT =
	MAX_INPUT_LINES * INPUT_LINE_HEIGHT + INPUT_VERTICAL_PADDING;

interface ChatComposerProps {
	conversationId?: string;
	onSend: (payload: {
		content?: string;
		localImageUri?: string;
		localImageFileSize?: number | null;
		localImages?: SelectedChatImage[];
		replyToId?: string | null;
	}) => Promise<void>;
	replyingTo?: ChatReplyTarget | null;
	onCancelReply?: () => void;
	onTyping?: () => void;
	isGroup?: boolean;
	disabled?: boolean;
	mentionCandidates?: Profile[];
}

export function ChatComposer({
	conversationId,
	onSend,
	replyingTo = null,
	onCancelReply,
	onTyping,
	isGroup = false,
	disabled = false,
	mentionCandidates = [],
}: ChatComposerProps) {
	const insets = useSafeAreaInsets();
	const colors = useThemeColors();
	const { isVisible: isKeyboardVisible } = useKeyboardState();
	const [localText, setLocalText] = useState("");
	const [textCursor, setTextCursor] = useState<number | undefined>(undefined);
	const inputRef = useRef<TextInput>(null);
	const storeDraft = useMessagesStore((s) =>
		conversationId ? (s.drafts[conversationId] ?? "") : "",
	);
	const setStoreDraft = useMessagesStore((s) => s.setDraft);
	const clearStoreDraft = useMessagesStore((s) => s.clearDraft);

	const text = conversationId ? storeDraft : localText;
	const setText = (next: string) => {
		if (conversationId) {
			setStoreDraft(conversationId, next);
		} else {
			setLocalText(next);
		}
	};
	const [localImages, setLocalImages] = useState<SelectedChatImage[]>([]);
	const [isSubmitting, setIsSubmitting] = useState(false);

	useEffect(() => {
		if (Platform.OS !== "web") return;
		const node = inputRef.current as unknown as {
			style?: { height?: string; overflowY?: string };
			scrollHeight?: number;
		} | null;
		if (!node?.style || typeof node.scrollHeight !== "number") return;

		if (text.length === 0) {
			node.style.height = `${MIN_INPUT_HEIGHT}px`;
			node.style.overflowY = "hidden";
			return;
		}

		node.style.height = "0px";
		const scrollHeight = node.scrollHeight;
		const nextHeight = Math.min(
			MAX_INPUT_HEIGHT,
			Math.max(MIN_INPUT_HEIGHT, scrollHeight),
		);
		node.style.height = `${nextHeight}px`;
		node.style.overflowY =
			scrollHeight > MAX_INPUT_HEIGHT ? "auto" : "hidden";
	}, [text]);

	const hasMedia = localImages.length > 0;
	const canSend =
		!disabled && !isSubmitting && (text.trim().length > 0 || hasMedia);

	const handlePickImage = async () => {
		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images", "videos"],
			allowsMultipleSelection: true,
			allowsEditing: false,
			quality: 0.85,
		});

		if (result.canceled || result.assets.length === 0) return;

		const validation = validateBatchFileSizes(result.assets);
		if (!validation.valid) {
			toast.error(
				validation.error || "File exceeds the upload size limit.",
				"FILE TOO LARGE",
			);
			return;
		}

		const picked: SelectedChatImage[] = result.assets.map((asset) => {
			const video = isVideoAsset(asset);
			return {
				uri: asset.uri,
				width: asset.width,
				height: asset.height,
				fileSize: asset.fileSize ?? null,
				type: video ? "video" : "image",
				mimeType:
					asset.mimeType ?? (video ? "video/mp4" : "image/jpeg"),
			};
		});
		setLocalImages((prev) => [...prev, ...picked]);
	};

	const handleTakePhoto = async () => {
		try {
			const perm = await ImagePicker.requestCameraPermissionsAsync();
			if (!perm.granted) {
				toast.error(
					"Camera permission is required to capture media.",
					"PERMISSION DENIED",
				);
				return;
			}
			const result = await ImagePicker.launchCameraAsync({
				mediaTypes: ["images", "videos"],
				allowsEditing: false,
				quality: 0.85,
			});
			if (result.canceled || !result.assets[0]?.uri) return;
			const asset = result.assets[0];
			const video = isVideoAsset(asset);
			const validation = validateUploadFileSize(asset.fileSize, video);
			if (!validation.valid) {
				toast.error(
					validation.error || "File exceeds the upload size limit.",
					"FILE TOO LARGE",
				);
				return;
			}
			setLocalImages((prev) => [
				...prev,
				{
					uri: asset.uri,
					width: asset.width,
					height: asset.height,
					fileSize: asset.fileSize ?? null,
					type: video ? "video" : "image",
					mimeType:
						asset.mimeType ?? (video ? "video/mp4" : "image/jpeg"),
				},
			]);
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Unable to open camera.");
		}
	};

	const handleRemoveBatchImage = (indexToRemove: number) => {
		setLocalImages((prev) =>
			prev.filter((_, idx) => idx !== indexToRemove),
		);
	};

	useWebImagePaste({
		enabled: !disabled && !isSubmitting,
		onPasteImages: (images) => {
			if (images.length === 0) return;
			const pasted: SelectedChatImage[] = images.map((img) => ({
				uri: img.uri,
				fileSize: img.fileSize,
				type: "image",
				mimeType: img.mimeType ?? "image/png",
			}));
			setLocalImages((prev) => [...prev, ...pasted]);
			toast.success(
				pasted.length === 1
					? "Image pasted"
					: `${pasted.length} images pasted`,
			);
		},
	});

	const handleSend = async () => {
		if (!canSend) return;
		const rawText = text;
		const content = rawText.trim() || undefined;
		const batchMedia =
			localImages.length > 0 ? [...localImages] : undefined;
		const replyToId = replyingTo?.id ?? null;

		setIsSubmitting(true);
		if (conversationId) {
			clearStoreDraft(conversationId);
		} else {
			setLocalText("");
		}
		setLocalImages([]);
		onCancelReply?.();
		try {
			await onSend({
				content,
				localImages: batchMedia,
				replyToId,
			});
		} catch (err) {
			if (rawText) {
				if (conversationId) {
					setStoreDraft(conversationId, rawText);
				} else {
					setLocalText(rawText);
				}
			}
			if (batchMedia && batchMedia.length > 0) {
				setLocalImages(batchMedia);
			}
			throw err;
		} finally {
			setIsSubmitting(false);
		}
	};

	/**
	 * web: Enter submits, Shift+Enter inserts a newline (native uses
	 * submitBehavior="submit" for the same behaviour).
	 */
	const handleKeyPress = (e: {
		nativeEvent: { key: string; shiftKey?: boolean };
		preventDefault?: () => void;
	}) => {
		if (
			Platform.OS === "web" &&
			e.nativeEvent.key === "Enter" &&
			!e.nativeEvent.shiftKey
		) {
			e.preventDefault?.();
			void handleSend();
		}
	};

	return (
		<View
			style={{
				paddingBottom: isKeyboardVisible ? 10 : insets.bottom + 10,
			}}
			className="border-t-2 border-border bg-card px-3 pt-2.5">
			{replyingTo ? (
				<View className="mb-2.5 flex-row items-center justify-between border-2 border-border bg-surface px-3 py-2">
					<View className="mr-2 min-w-0 flex-1 flex-row items-center gap-2.5">
						<View className="size-6 shrink-0 items-center justify-center border border-border bg-neo-green">
							<Reply
								size={12}
								color={colors.inkOnAccent}
								strokeWidth={2.5}
							/>
						</View>
						<View className="min-w-0 flex-1">
							<Text
								numberOfLines={1}
								className="font-bold text-3xs tracking-wider text-foreground uppercase">
								REPLYING TO {replyingTo.senderName}
							</Text>
							<Text
								numberOfLines={1}
								className="font-mono text-2xs text-muted-foreground">
								{replyingTo.preview}
							</Text>
						</View>
					</View>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Cancel reply"
						hitSlop={10}
						onPress={onCancelReply}
						className="size-7 items-center justify-center border border-border bg-card active:bg-secondary">
						<X
							size={13}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					</Pressable>
				</View>
			) : null}

			{localImages.length > 0 ? (
				<View className="mb-2.5">
					<Text className="mb-1 font-bold text-3xs tracking-wider text-muted-foreground uppercase">
						{(() => {
							const videoCount = localImages.filter(
								(m) => m.type === "video" || isVideoUrl(m.uri),
							).length;
							const total = localImages.length;
							if (videoCount === total) {
								return `${total} VIDEO${total === 1 ? "" : "S"} ATTACHED`;
							}
							if (videoCount === 0) {
								return `${total} PHOTO${total === 1 ? "" : "S"} ATTACHED`;
							}
							return `${total} MEDIA ATTACHED`;
						})()}
					</Text>
					<ScrollView
						horizontal
						showsHorizontalScrollIndicator={false}
						contentContainerStyle={{
							gap: 10,
							paddingTop: 6,
							paddingRight: 8,
						}}>
						{localImages.map((img, idx) => {
							const isVideo =
								img.type === "video" || isVideoUrl(img.uri);
							return (
								<View
									key={`${img.uri}-${idx}`}
									className="relative size-17 border-2 border-border bg-secondary">
									{isVideo ? (
										<VideoThumbnail uri={img.uri} compact />
									) : (
										<ExpoImage
											source={{ uri: img.uri }}
											style={{ width: 64, height: 64 }}
											contentFit="cover"
										/>
									)}
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={`Remove attached media ${idx + 1}`}
										hitSlop={6}
										onPress={() =>
											handleRemoveBatchImage(idx)
										}
										className="absolute -top-2 -right-2 size-6 items-center justify-center border-2 border-border bg-destructive">
										<X
											size={12}
											color={colors.destructiveForeground}
											strokeWidth={2.6}
										/>
									</Pressable>
								</View>
							);
						})}
					</ScrollView>
				</View>
			) : null}

			<MentionAutocomplete
				text={text}
				cursorIndex={textCursor}
				candidates={mentionCandidates}
				scope={isGroup ? "group_chat" : "direct_chat"}
				onSelectText={(next) => {
					setText(next);
					setTextCursor(undefined);
				}}
				className="mb-2"
			/>

			<View className="flex-row items-end gap-2">
				<View className="min-h-12 flex-1 flex-row items-end border-2 border-border bg-surface shadow-neo-xs">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Take photo"
						onPress={() => void handleTakePhoto()}
						disabled={disabled || isSubmitting}
						hitSlop={4}
						className="size-11 shrink-0 cursor-pointer items-center justify-center active:bg-secondary">
						<Camera
							size={18}
							color={colors.foreground}
							strokeWidth={2.2}
						/>
					</Pressable>

					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Attach media"
						onPress={handlePickImage}
						disabled={disabled || isSubmitting}
						hitSlop={4}
						className="size-11 shrink-0 cursor-pointer items-center justify-center border-r border-border/20 active:bg-secondary">
						<ImagePlus
							size={18}
							color={colors.foreground}
							strokeWidth={2.2}
						/>
					</Pressable>

					<TextInput
						ref={inputRef}
						value={text}
						onChangeText={(next) => {
							setTextCursor((prev) =>
								prev !== undefined
									? Math.max(
											0,
											prev + (next.length - text.length),
										)
									: undefined,
							);
							setText(next);
							if (next.trim().length > 0) {
								onTyping?.();
							}
						}}
						onSelectionChange={(e) => {
							const pos = e.nativeEvent.selection.end;
							setTextCursor(pos < text.length ? pos : undefined);
						}}
						placeholder="Write a message..."
						placeholderTextColor={colors.placeholder}
						selectionColor={colors.selection}
						multiline
						numberOfLines={Platform.OS === "web" ? 1 : undefined}
						submitBehavior="submit"
						blurOnSubmit={false}
						onSubmitEditing={handleSend}
						onKeyPress={handleKeyPress}
						maxLength={2000}
						style={
							Platform.OS === "web"
								? ({
										minHeight: MIN_INPUT_HEIGHT,
										maxHeight: MAX_INPUT_HEIGHT,
										lineHeight: INPUT_LINE_HEIGHT,
										paddingTop: 12,
										paddingBottom: 12,
										resize: "none",
										outlineStyle: "none",
									} as any)
								: {
										minHeight: MIN_INPUT_HEIGHT,
										maxHeight: MAX_INPUT_HEIGHT,
										lineHeight: INPUT_LINE_HEIGHT,
									}
						}
						className="min-h-11 flex-1 px-3 py-2.5 font-mono text-[13px] leading-5 text-foreground"
					/>
				</View>

				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Send message"
					onPress={handleSend}
					disabled={!canSend}
					className={`size-12 shrink-0 cursor-pointer items-center justify-center border-2 border-border shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none ${
						canSend ? "bg-neo-green" : "bg-secondary opacity-50"
					}`}>
					{isSubmitting ? (
						<ActivityIndicator
							size="small"
							color={
								canSend ? colors.inkOnAccent : colors.foreground
							}
						/>
					) : (
						<Send
							size={17}
							color={
								canSend ? colors.inkOnAccent : colors.foreground
							}
							strokeWidth={2.5}
						/>
					)}
				</Pressable>
			</View>
		</View>
	);
}
