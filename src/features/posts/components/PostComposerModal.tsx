import { useAuthStore } from "@auth/store";
import { Image as ExpoImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import {
	AlertCircle,
	AlertTriangle,
	Camera,
	Check,
	CornerDownLeft,
	Globe,
	Image as ImageIcon,
	Plus,
	Shield,
	X,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Modal,
	Pressable,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	DescriptionMarkdownEditor,
	KeyboardAwareScrollView,
	ModalSurface,
	NeoButton,
	UploadProgressBar,
	VideoThumbnail,
} from "@/components/ui";
import { isVideoAsset, isVideoUrl } from "@/lib/media-types";
import { validateUploadFileSize } from "@/lib/media-validation";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";
import { useWebImagePaste } from "@/lib/use-web-image-paste";
import { ensureReadableColor, useThemeColors } from "@/theme";

import {
	createPost,
	isAllowedPostMediaAsset,
	isRemoteMediaUrl,
	normalizePollOptionsInput,
	normalizePostMedia,
	normalizePostTags,
	resolvePostGuild,
	serializePostMediaUrl,
	updatePost,
} from "../api";
import type { ComposerTray } from "../store";
import type { CreatePostInput, Post, PostVisibility } from "../types";
import {
	clearPostDraft,
	hasPostDraftContent,
	isPostEditDirty,
	loadPostDraft,
	savePostDraft,
} from "../utils/drafts";
import { formatHashtag } from "../utils/search-filter";
import { PollComposerSection } from "./PollComposerSection";

export interface PostComposerModalProps {
	open?: boolean;
	visible?: boolean;
	onOpenChange?: (open: boolean) => void;
	onClose?: () => void;
	onPostCreated?: (post: Post) => void;
	onPostUpdated?: (post: Post) => void;
	onCreated?: (post: Post) => void;
	editingPost?: Post | null;
	initialPost?: Post | null;
	initialTray?: ComposerTray | null;
}

function PostComposerDiscardOverlay({
	isEditing,
	onDismiss,
	onKeepDraft,
	onDiscard,
}: {
	isEditing: boolean;
	onDismiss: () => void;
	onKeepDraft: () => void;
	onDiscard: () => void;
}) {
	const insets = useSafeAreaInsets();
	const themeColors = useThemeColors();
	return (
		<View className="absolute inset-0 z-50 justify-end bg-black/50">
			<Pressable className="flex-1" onPress={onDismiss} />
			<View
				style={{ paddingBottom: insets.bottom + 20 }}
				className="border-x-2 border-t-2 border-border bg-background px-5 pt-5 shadow-neo-lg">
				<View className="mb-4 flex-row items-start gap-3">
					<View className="size-10 items-center justify-center border-2 border-border bg-card shadow-neo-sm">
						<AlertTriangle
							size={20}
							color={themeColors.destructive}
							strokeWidth={2.5}
						/>
					</View>
					<View className="flex-1 pr-2">
						<Text className="font-ndot-caps text-base tracking-wide text-foreground uppercase">
							{isEditing
								? "DISCARD UNSAVED CHANGES?"
								: "UNSAVED POST DRAFT"}
						</Text>
						<Text className="mt-1 font-mono text-xs leading-relaxed text-muted-foreground">
							{isEditing
								? "Your edits to this post have not been saved yet."
								: "Save your draft to continue later, or discard it permanently."}
						</Text>
					</View>
				</View>

				<View className="gap-2.5">
					{!isEditing ? (
						<NeoButton
							variant="primary"
							size="lg"
							className="w-full"
							onPress={onKeepDraft}>
							KEEP DRAFT
						</NeoButton>
					) : null}
					<NeoButton
						variant="destructive"
						size="lg"
						className="w-full"
						onPress={onDiscard}>
						{isEditing ? "DISCARD CHANGES" : "DISCARD"}
					</NeoButton>
					<NeoButton
						variant="outline"
						size="lg"
						className="w-full"
						onPress={onDismiss}>
						KEEP EDITING
					</NeoButton>
				</View>
			</View>
		</View>
	);
}

export function PostComposerModal({
	open,
	visible,
	onOpenChange,
	onClose,
	onPostCreated,
	onPostUpdated,
	onCreated,
	editingPost = null,
	initialPost = null,
	initialTray = null,
}: PostComposerModalProps) {
	const isOpen = open ?? visible ?? false;
	const handleClose = () => {
		onOpenChange?.(false);
		onClose?.();
	};

	const currentEditPost = editingPost || initialPost || null;
	const isEditing = Boolean(currentEditPost);

	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const { isWideViewport } = useResponsiveLayout();
	const fullBleed = !isWideViewport;
	const themeColors = useThemeColors();

	const [title, setTitle] = useState("");
	const [content, setContent] = useState("");
	const [visibility, setVisibility] = useState<PostVisibility>("public");
	const [activeTray, setActiveTray] = useState<"media" | null>(null);
	const [selectedTags, setSelectedTags] = useState<string[]>([]);
	const [tagInput, setTagInput] = useState("");
	const [isAddingTag, setIsAddingTag] = useState(false);
	const [mediaUrls, setMediaUrls] = useState<string[]>([]);
	const [videoUris, setVideoUris] = useState<Record<string, true>>({});
	const [pollEnabled, setPollEnabled] = useState(false);
	const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
	const [pollAllowCustomChoices, setPollAllowCustomChoices] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [uploadProgress, setUploadProgress] = useState<number | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [draftRestored, setDraftRestored] = useState(false);
	const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);

	const isDraftHydratedRef = useRef(false);
	const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const isEditingOtherUser = Boolean(
		currentEditPost && user?.id && currentEditPost.author_id !== user.id,
	);
	const effectiveGuild = resolvePostGuild(
		currentEditPost?.guild,
		currentEditPost?.author?.guild,
		profile?.guild,
		isEditingOtherUser,
	);

	const resetComposerFields = (tray: ComposerTray | null = null) => {
		setTitle("");
		setContent("");
		setVisibility("public");
		setActiveTray(tray);
		setSelectedTags([]);
		setMediaUrls([]);
		setVideoUris({});
		setPollEnabled(false);
		setPollOptions(["", ""]);
		setPollAllowCustomChoices(false);
		setTagInput("");
		setIsAddingTag(false);
		setDraftRestored(false);
		setUploadProgress(null);
	};

	useEffect(() => {
		if (!isOpen) {
			isDraftHydratedRef.current = false;
			if (autosaveTimerRef.current) {
				clearTimeout(autosaveTimerRef.current);
				autosaveTimerRef.current = null;
			}
			queueMicrotask(() => {
				setCloseConfirmOpen(false);
			});
			return;
		}

		let cancelled = false;

		if (currentEditPost) {
			isDraftHydratedRef.current = true;
			queueMicrotask(() => {
				if (cancelled) return;
				setError(null);
				setTagInput("");
				setIsAddingTag(false);
				setCloseConfirmOpen(false);
				setDraftRestored(false);
				setTitle(currentEditPost.title || "");
				setContent(currentEditPost.content || "");
				setVisibility(currentEditPost.visibility || "public");
				setSelectedTags(normalizePostTags(currentEditPost.tags));
				const media = normalizePostMedia(currentEditPost);
				setMediaUrls(media);
				setActiveTray(media.length > 0 ? "media" : null);
			});
		} else {
			isDraftHydratedRef.current = false;
			void loadPostDraft().then((saved) => {
				if (cancelled) return;
				setError(null);
				setTagInput("");
				setIsAddingTag(false);
				setCloseConfirmOpen(false);
				if (saved) {
					setTitle(saved.title);
					setContent(saved.content);
					setVisibility(saved.visibility);
					setSelectedTags(saved.selectedTags);
					setMediaUrls(saved.mediaUrls);
					setActiveTray(saved.activeTray ?? initialTray);
					setPollEnabled(Boolean(saved.pollEnabled));
					setPollOptions(
						saved.pollOptions && saved.pollOptions.length >= 2
							? saved.pollOptions
							: ["", ""],
					);
					setPollAllowCustomChoices(
						Boolean(saved.pollAllowCustomChoices),
					);
					setDraftRestored(true);
				} else {
					resetComposerFields(initialTray);
				}
				isDraftHydratedRef.current = true;
			});
		}

		return () => {
			cancelled = true;
		};
	}, [isOpen, currentEditPost, initialTray]);

	useEffect(() => {
		if (!isOpen || isEditing || !isDraftHydratedRef.current) return;

		if (autosaveTimerRef.current) {
			clearTimeout(autosaveTimerRef.current);
		}
		autosaveTimerRef.current = setTimeout(() => {
			void savePostDraft({
				title,
				content,
				visibility,
				selectedTags,
				mediaUrls,
				activeTray,
				pollEnabled,
				pollOptions,
				pollAllowCustomChoices,
			});
		}, 400);

		return () => {
			if (autosaveTimerRef.current) {
				clearTimeout(autosaveTimerRef.current);
				autosaveTimerRef.current = null;
			}
		};
	}, [
		isOpen,
		isEditing,
		title,
		content,
		visibility,
		selectedTags,
		mediaUrls,
		activeTray,
		pollEnabled,
		pollOptions,
		pollAllowCustomChoices,
	]);

	const handleRequestClose = () => {
		if (isSubmitting) return;
		if (isEditing && currentEditPost) {
			const dirty = isPostEditDirty(
				{
					title,
					content,
					visibility,
					selectedTags,
					mediaUrls,
				},
				currentEditPost,
			);
			if (dirty) {
				setCloseConfirmOpen(true);
				return;
			}
			handleClose();
			return;
		}

		const hasContent = hasPostDraftContent({
			title,
			content,
			selectedTags,
			mediaUrls,
			pollEnabled,
			pollOptions,
		});
		if (hasContent) {
			setCloseConfirmOpen(true);
			return;
		}
		if (autosaveTimerRef.current) {
			clearTimeout(autosaveTimerRef.current);
			autosaveTimerRef.current = null;
		}
		void clearPostDraft();
		handleClose();
	};

	const handleKeepDraft = async () => {
		if (autosaveTimerRef.current) {
			clearTimeout(autosaveTimerRef.current);
			autosaveTimerRef.current = null;
		}
		await savePostDraft({
			title,
			content,
			visibility,
			selectedTags,
			mediaUrls,
			activeTray,
			pollEnabled,
			pollOptions,
			pollAllowCustomChoices,
		});
		setCloseConfirmOpen(false);
		handleClose();
		toast.info("Draft saved");
	};

	const handleDiscardAndClose = async () => {
		if (autosaveTimerRef.current) {
			clearTimeout(autosaveTimerRef.current);
			autosaveTimerRef.current = null;
		}
		if (!isEditing) {
			await clearPostDraft();
			resetComposerFields(null);
		}
		setCloseConfirmOpen(false);
		handleClose();
	};

	const commitTag = (rawText: string) => {
		const normalized = rawText
			.trim()
			.toLowerCase()
			.replace(/^#+/, "")
			.replace(/[^a-z0-9_-]/g, "");

		if (normalized.length >= 2 && normalized.length <= 24) {
			const formattedTag = `#${normalized.toUpperCase()}`;
			if (
				!selectedTags.some((t) => formatHashtag(t) === formattedTag) &&
				selectedTags.length < 5
			) {
				setSelectedTags((prev) => [...prev, formattedTag]);
			}
		}
		setTagInput("");
		setIsAddingTag(false);
	};

	const pickMedia = async () => {
		try {
			const result = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images", "videos"],
				allowsMultipleSelection: true,
			});
			if (result.canceled || !result.assets?.length) return;

			for (const asset of result.assets) {
				const sizeCheck = validateUploadFileSize(
					asset.fileSize,
					isVideoAsset(asset),
				);
				if (!sizeCheck.valid) {
					setError(
						sizeCheck.error ||
							"File exceeds the upload size limit.",
					);
					return;
				}
			}

			const allowedAssets = result.assets.filter(
				(asset) => isAllowedPostMediaAsset(asset) && asset.uri,
			);
			const validUris = allowedAssets.map((asset) => asset.uri);

			if (validUris.length > 0) {
				const nextVideos: Record<string, true> = {};
				for (const asset of allowedAssets) {
					if (isVideoAsset(asset) && asset.uri) {
						nextVideos[asset.uri] = true;
					}
				}
				if (Object.keys(nextVideos).length > 0) {
					setVideoUris((prev) => ({ ...prev, ...nextVideos }));
				}
				setMediaUrls((prev) =>
					Array.from(new Set([...prev, ...validUris])),
				);
				setActiveTray("media");
				setError(null);
			}
		} catch (err: unknown) {
			setError((err as Error).message || "Unable to open media library.");
		}
	};

	useWebImagePaste({
		enabled: isOpen && !isSubmitting,
		onPasteImages: (images) => {
			const validUris = images
				.filter((asset) => isAllowedPostMediaAsset(asset))
				.map((asset) => asset.uri)
				.filter(Boolean);
			if (validUris.length === 0) return;
			setMediaUrls((prev) =>
				Array.from(new Set([...prev, ...validUris])),
			);
			setActiveTray("media");
			toast.success(
				validUris.length === 1
					? "Image pasted"
					: `${validUris.length} images pasted`,
			);
		},
	});

	const takePhoto = async () => {
		try {
			const perm = await ImagePicker.requestCameraPermissionsAsync();
			if (!perm.granted) {
				setError("Camera permission is required to take a photo.");
				return;
			}
			const result = await ImagePicker.launchCameraAsync({
				mediaTypes: ["images"],
				quality: 0.85,
			});
			if (result.canceled || !result.assets?.length) return;

			const validUris = result.assets
				.filter((asset) => isAllowedPostMediaAsset(asset))
				.map((asset) => asset.uri)
				.filter(Boolean);

			if (validUris.length > 0) {
				setMediaUrls((prev) =>
					Array.from(new Set([...prev, ...validUris])),
				);
				setActiveTray("media");
			}
		} catch (err: unknown) {
			setError((err as Error).message || "Unable to open camera.");
		}
	};

	const handleSubmit = async () => {
		if (isSubmitting) return;

		if (!title.trim() || !user?.id) {
			setError("Post title cannot be blank.");
			return;
		}

		if (title.trim().length > 120) {
			setError("Post title cannot exceed 120 characters.");
			return;
		}

		if (content.trim().length > 5000) {
			setError("Post content cannot exceed 5,000 characters.");
			return;
		}

		if (visibility === "house" && !effectiveGuild) {
			setError(
				"House affiliation required before sending house-only posts.",
			);
			return;
		}

		const normalizedPollOptions = pollEnabled
			? normalizePollOptionsInput(pollOptions)
			: [];
		if (pollEnabled && normalizedPollOptions.length < 2) {
			setError("Polls require at least 2 unique non-empty choices.");
			return;
		}

		const hasLocalMedia = mediaUrls.some((u) => !isRemoteMediaUrl(u));
		setIsSubmitting(true);
		setUploadProgress(hasLocalMedia ? 0 : null);
		setError(null);

		const input: CreatePostInput = {
			title: title.trim(),
			content: content.trim(),
			visibility,
			guild:
				currentEditPost?.post_type === "dispatch"
					? (currentEditPost.guild ?? null)
					: visibility === "house"
						? effectiveGuild
						: effectiveGuild || null,
			image_url: serializePostMediaUrl(mediaUrls),
			image_urls: mediaUrls,
			tags: selectedTags,
			...(!isEditing && pollEnabled
				? {
						poll: {
							options: normalizedPollOptions,
							allow_custom_choices: pollAllowCustomChoices,
						},
					}
				: {}),
		};

		try {
			const uploadOpts = hasLocalMedia
				? {
						onUploadProgress: (progress: number) =>
							setUploadProgress(progress),
					}
				: undefined;
			if (currentEditPost) {
				const updated = await updatePost(
					currentEditPost.id,
					input,
					uploadOpts,
				);
				onPostUpdated?.(updated);
				onCreated?.(updated);
				handleClose();
				toast.success("Saved");
			} else {
				const fallbackHandle =
					profile?.username || user.email?.split("@")[0] || "0xKAI";
				const newPost = await createPost(
					input,
					{
						id: user.id,
						username: fallbackHandle,
						display_name: profile?.display_name || fallbackHandle,
						avatar_url: profile?.avatar_url || null,
						email: profile?.email || user.email,
						role: profile?.role || "user",
						guild: profile?.guild || null,
					},
					uploadOpts,
				);
				if (autosaveTimerRef.current) {
					clearTimeout(autosaveTimerRef.current);
					autosaveTimerRef.current = null;
				}
				await clearPostDraft();
				resetComposerFields(null);
				onPostCreated?.(newPost);
				onCreated?.(newPost);
				handleClose();
				toast.success("Post published");
			}
		} catch (err: unknown) {
			setError(
				(err as Error).message ||
					"Failed to publish post across network.",
			);
		} finally {
			setIsSubmitting(false);
			setUploadProgress(null);
		}
	};

	const mediaActive = activeTray === "media" || mediaUrls.length > 0;
	const traySlots = [
		{
			key: "media" as const,
			title: "GALLERY",
			sub:
				mediaUrls.length > 0
					? `${mediaUrls.length} SELECTED`
					: "PNG, JPG, WEBP",
			icon: ImageIcon,
			active: mediaActive,
			iconColor: mediaActive ? "#FF007A" : themeColors.foreground,
			subClass: "text-neo-magenta",
			onPress: () => {
				void pickMedia();
			},
		},
		{
			key: "camera" as const,
			title: "TAKE PHOTO",
			sub: "CAMERA CAPTURE",
			icon: Camera,
			active: false,
			iconColor: themeColors.foreground,
			subClass: "text-neo-cyan",
			onPress: () => {
				void takePhoto();
			},
		},
	];

	const hasInvalidPoll =
		!isEditing &&
		pollEnabled &&
		normalizePollOptionsInput(pollOptions).length < 2;

	const isSubmitDisabled =
		isSubmitting ||
		!title.trim() ||
		title.length > 120 ||
		content.length > 5000 ||
		hasInvalidPoll;

	return (
		<Modal
			visible={isOpen}
			animationType="slide"
			presentationStyle="fullScreen"
			statusBarTranslucent={true}
			navigationBarTranslucent={true}
			onRequestClose={handleRequestClose}>
			<ModalSurface
				overlay={
					closeConfirmOpen ? (
						<PostComposerDiscardOverlay
							isEditing={isEditing}
							onDismiss={() => setCloseConfirmOpen(false)}
							onKeepDraft={() => void handleKeepDraft()}
							onDiscard={() => void handleDiscardAndClose()}
						/>
					) : null
				}>
				{/* Clean 3-Slot Header */}
				<View className="flex-row items-center justify-between border-b-2 border-border bg-background px-4 py-3">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Cancel"
						hitSlop={8}
						onPress={handleRequestClose}
						className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
						<X
							size={16}
							color={themeColors.foreground}
							strokeWidth={2.5}
						/>
					</Pressable>

					<View className="items-center">
						<Text className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
							{isEditing ? "EDIT POST" : "CREATE POST"}
						</Text>
						{draftRestored && !isEditing ? (
							<View className="mt-0.5 border border-border bg-neo-yellow px-1.5 py-0.5">
								<Text className="font-bold text-3xs tracking-widest text-neo-ink uppercase">
									DRAFT RESTORED
								</Text>
							</View>
						) : null}
					</View>

					<Pressable
						accessibilityRole="button"
						accessibilityLabel={
							isEditing ? "Save post" : "Publish post"
						}
						onPress={handleSubmit}
						disabled={isSubmitDisabled}
						className={`h-9 flex-row items-center gap-1.5 border-2 border-border px-3.5 shadow-neo-xs ${
							isSubmitDisabled
								? "bg-secondary"
								: "bg-neo-green active:translate-x-px active:translate-y-px"
						}`}>
						{isSubmitting ? (
							<ActivityIndicator
								size={14}
								color={themeColors.foreground}
							/>
						) : (
							<>
								<Text
									className={`font-bold text-2xs tracking-widest uppercase ${
										isSubmitDisabled
											? "text-muted-foreground"
											: "text-neo-ink"
									}`}>
									{isEditing ? "SAVE" : "PUBLISH"}
								</Text>
								<CornerDownLeft
									size={13}
									color={
										isSubmitDisabled
											? themeColors.mutedForeground
											: themeColors.inkOnAccent
									}
									strokeWidth={2.5}
								/>
							</>
						)}
					</Pressable>
				</View>

				{isSubmitting && uploadProgress !== null ? (
					<UploadProgressBar
						progress={uploadProgress}
						label="UPLOADING MEDIA"
					/>
				) : null}

				<KeyboardAwareScrollView
					style={{ flex: 1 }}
					className="flex-1"
					showsVerticalScrollIndicator={false}
					keyboardShouldPersistTaps="handled"
					contentContainerStyle={{
						flexGrow: 1,
						paddingTop: fullBleed ? 0 : 16,
						paddingHorizontal: fullBleed ? 0 : 16,
						paddingBottom: 40,
					}}>
					<View
						className={
							fullBleed
								? "w-full"
								: "mx-auto w-full max-w-xl gap-5"
						}>
						{error && (
							<View
								className={
									fullBleed
										? "flex-row items-center gap-2.5 border-b-2 border-destructive bg-destructive/10 px-4 py-3"
										: "flex-row items-center gap-2.5 border-2 border-destructive bg-destructive/10 p-3"
								}>
								<AlertCircle
									size={16}
									color={themeColors.destructive}
									strokeWidth={2.5}
								/>
								<Text className="flex-1 font-mono text-xs text-destructive">
									{error}
								</Text>
							</View>
						)}

						{/* Target Audience Segmented Bar */}
						<View
							className={
								fullBleed
									? "bg-surface"
									: "bg-surface shadow-neo-sm"
							}>
							<View
								className={`flex-row items-stretch overflow-hidden bg-surface ${
									fullBleed
										? "border-b-2 border-border"
										: "border-2 border-border"
								}`}>
								<Pressable
									accessibilityRole="radio"
									accessibilityState={{
										checked: visibility === "public",
									}}
									onPress={() => setVisibility("public")}
									className={`h-11 flex-1 flex-row items-center justify-center gap-2 border-r-2 border-border ${
										visibility === "public"
											? "bg-primary"
											: "bg-surface active:bg-secondary"
									}`}>
									<Globe
										size={14}
										color={
											visibility === "public"
												? themeColors.primaryForeground
												: themeColors.foreground
										}
										strokeWidth={2.4}
									/>
									<Text
										className={`font-bold text-xs tracking-widest uppercase ${
											visibility === "public"
												? "text-primary-foreground"
												: "text-foreground"
										}`}>
										PUBLIC
									</Text>
								</Pressable>

								<Pressable
									accessibilityRole="radio"
									accessibilityState={{
										checked: visibility === "house",
									}}
									onPress={() => setVisibility("house")}
									className={`h-11 flex-1 flex-row items-center justify-center gap-2 ${
										visibility === "house"
											? "bg-primary"
											: "bg-surface active:bg-secondary"
									}`}>
									{(() => {
										const houseSelectedColor =
											ensureReadableColor(
												themeColors.green,
												themeColors.primary,
											);
										return (
											<>
												<Shield
													size={14}
													color={
														visibility === "house"
															? houseSelectedColor
															: themeColors.foreground
													}
													strokeWidth={2.4}
												/>
												<Text
													style={
														visibility === "house"
															? {
																	color: houseSelectedColor,
																}
															: undefined
													}
													className={`font-bold text-xs tracking-widest uppercase ${
														visibility === "house"
															? ""
															: "text-foreground"
													}`}>
													HOUSE-ONLY
												</Text>
											</>
										);
									})()}
								</Pressable>
							</View>
						</View>

						{/* Unified Editor Card */}
						<View
							className={
								fullBleed ? "bg-card" : "bg-card shadow-neo"
							}>
							<View
								className={`overflow-hidden bg-card ${
									fullBleed
										? "border-b-2 border-border"
										: "border-2 border-border"
								}`}>
								{/* Headline Strip */}
								<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-4 py-2">
									<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
										HEADLINE *
									</Text>
									<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
										{title.length}/120
									</Text>
								</View>
								<TextInput
									value={title}
									onChangeText={setTitle}
									maxLength={120}
									placeholder="ENTER POST TITLE..."
									placeholderTextColor={
										themeColors.placeholder
									}
									selectionColor={themeColors.selection}
									className="bg-card px-4 py-3 font-display text-xl text-foreground uppercase"
								/>

								{/* Content Strip */}
								<View className="flex-row items-center justify-between border-y-2 border-border bg-surface px-4 py-2">
									<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
										CONTENT (OPTIONAL)
									</Text>
									<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
										{content.length}/5000
									</Text>
								</View>

								<DescriptionMarkdownEditor
									value={content}
									onChangeText={setContent}
									maxLength={5000}
									disabled={isSubmitting}
									mentionScope="post"
									mentionGuild={
										visibility === "house"
											? effectiveGuild
											: null
									}
									placeholder="Drop your thoughts, markdown, $math$, or ```code```..."
									emptyPreviewText="Nothing to preview yet."
								/>

								{/* Attached Media Strip */}
								{mediaUrls.length > 0 && (
									<View className="flex-row flex-wrap gap-2.5 border-t-2 border-border bg-surface p-3">
										{mediaUrls.map((uri, idx) => {
											const isVideo =
												isVideoUrl(uri) ||
												Boolean(videoUris[uri]);
											return (
												<View
													key={uri}
													className="relative size-18 border-2 border-border bg-card">
													{isVideo ? (
														<VideoThumbnail
															uri={uri}
															compact
														/>
													) : (
														<ExpoImage
															source={{ uri }}
															style={{
																width: "100%",
																height: "100%",
															}}
															contentFit="cover"
														/>
													)}
													<Pressable
														accessibilityRole="button"
														accessibilityLabel={`Remove media ${idx + 1}`}
														onPress={() => {
															const next =
																mediaUrls.filter(
																	(_, i) =>
																		i !==
																		idx,
																);
															setMediaUrls(next);
															if (
																videoUris[uri]
															) {
																setVideoUris(
																	(prev) => {
																		const rest =
																			{
																				...prev,
																			};
																		delete rest[
																			uri
																		];
																		return rest;
																	},
																);
															}
															if (
																next.length ===
																	0 &&
																activeTray ===
																	"media"
															) {
																setActiveTray(
																	null,
																);
															}
														}}
														className="absolute -top-1.5 -right-1.5 border border-border bg-destructive p-0.5">
														<X
															size={10}
															color={
																themeColors.destructiveForeground
															}
															strokeWidth={2.5}
														/>
													</Pressable>
												</View>
											);
										})}
									</View>
								)}

								{/* Docked Attachment Toolbar */}
								<View className="flex-row items-stretch border-t-2 border-border bg-surface">
									{traySlots.map((slot, idx) => {
										const Icon = slot.icon;
										return (
											<Pressable
												key={slot.key}
												accessibilityRole="button"
												accessibilityLabel={slot.title}
												onPress={slot.onPress}
												className={`h-11 flex-1 flex-row items-center justify-center gap-1.5 ${
													idx < traySlots.length - 1
														? "border-r-2 border-border"
														: ""
												} ${
													slot.active
														? "bg-primary"
														: "bg-surface active:bg-secondary"
												}`}>
												<Icon
													size={14}
													color={slot.iconColor}
													strokeWidth={2.4}
												/>
												<Text
													className={`font-bold text-3xs tracking-widest uppercase ${
														slot.active
															? "text-primary-foreground"
															: "text-foreground"
													}`}>
													{slot.key === "media"
														? `MEDIA${mediaUrls.length > 0 ? ` (${mediaUrls.length})` : ""}`
														: "CAMERA"}
												</Text>
											</Pressable>
										);
									})}
								</View>
							</View>
						</View>

						{!isEditing && (
							<PollComposerSection
								enabled={pollEnabled}
								onToggleEnabled={(next) => {
									setPollEnabled(next);
									if (next && pollOptions.length < 2) {
										setPollOptions(["", ""]);
									}
								}}
								options={pollOptions}
								onChangeOptions={setPollOptions}
								allowCustomChoices={pollAllowCustomChoices}
								onToggleAllowCustomChoices={
									setPollAllowCustomChoices
								}
								disabled={isSubmitting}
								fullBleed={fullBleed}
							/>
						)}

						{/* Tags Card */}
						<View
							className={
								fullBleed ? "bg-card" : "bg-card shadow-neo-sm"
							}>
							<View
								className={`overflow-hidden bg-card ${
									fullBleed
										? "border-b-2 border-border"
										: "border-2 border-border"
								}`}>
								<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-4 py-2">
									<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
										TAGS
									</Text>
									<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
										{selectedTags.length}/5
									</Text>
								</View>

								<View
									className={`flex-row flex-wrap items-center gap-2 bg-card ${
										fullBleed ? "px-4 py-3.5" : "p-3"
									}`}>
									{selectedTags.map((tag) => {
										const displayTag = formatHashtag(tag);
										return (
											<Pressable
												key={tag}
												accessibilityRole="button"
												accessibilityLabel={`Remove tag ${displayTag}`}
												onPress={() =>
													setSelectedTags((prev) =>
														prev.filter(
															(t) => t !== tag,
														),
													)
												}
												className="flex-row items-center gap-1.5 border border-border bg-surface px-2.5 py-1 active:bg-destructive/15">
												<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
													{displayTag}
												</Text>
												<X
													size={11}
													color={
														themeColors.foreground
													}
													strokeWidth={2.5}
												/>
											</Pressable>
										);
									})}

									{isAddingTag ? (
										<View className="flex-row items-center gap-1 border-2 border-border bg-surface px-2.5 py-1">
											<TextInput
												value={tagInput}
												onChangeText={setTagInput}
												onSubmitEditing={() =>
													commitTag(tagInput)
												}
												autoFocus
												placeholder="TAG_NAME"
												placeholderTextColor={
													themeColors.placeholder
												}
												selectionColor={
													themeColors.selection
												}
												className="min-w-20 font-bold text-2xs text-foreground uppercase"
											/>
											<Pressable
												accessibilityRole="button"
												accessibilityLabel="Confirm tag"
												onPress={() =>
													commitTag(tagInput)
												}>
												<Check
													size={13}
													color={
														themeColors.foreground
													}
													strokeWidth={3}
												/>
											</Pressable>
										</View>
									) : (
										selectedTags.length < 5 && (
											<Pressable
												accessibilityRole="button"
												accessibilityLabel="Add tag"
												onPress={() =>
													setIsAddingTag(true)
												}
												className="flex-row items-center gap-1 border border-dashed border-border bg-surface px-2.5 py-1 active:bg-neo-green">
												<Plus
													size={12}
													color={
														themeColors.foreground
													}
													strokeWidth={2.5}
												/>
												<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
													ADD TAG
												</Text>
											</Pressable>
										)
									)}
								</View>
							</View>
						</View>
					</View>
				</KeyboardAwareScrollView>
			</ModalSurface>
		</Modal>
	);
}
