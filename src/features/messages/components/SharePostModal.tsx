import { useAuthStore } from "@auth/store";
import Clipboard from "@react-native-clipboard/clipboard";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	Check,
	Link2,
	MessageSquare,
	Radio,
	RotateCcw,
	Search,
	Send,
	Share2,
	Users,
	X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";

import { MobileSheet, NeoButton } from "@/components/ui";
import { normalizePostMedia } from "@/features/posts/api";
import type { Post } from "@/features/posts/types";
import {
	generatePostSharePayload,
	sharePost,
} from "@/features/posts/utils/share";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

import { fetchConversations, sendMessage } from "../api";
import { useMessagesStore } from "../store";
import {
	buildSharedPostMessagePayload,
	formatConversationTitle,
} from "../utils";

interface SharePostModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	post: Post;
}

const triggerHaptic = (
	style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light,
) => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(style).catch(() => {});
	}
};

const triggerSuccessHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.notificationAsync(
			Haptics.NotificationFeedbackType.Success,
		).catch(() => {});
	}
};

export function SharePostModal({
	open,
	onOpenChange,
	post,
}: SharePostModalProps) {
	const userId = useAuthStore((s) => s.user?.id);
	const themeColors = useThemeColors();
	const conversations = useMessagesStore((s) => s.conversations);
	const setConversations = useMessagesStore((s) => s.setConversations);

	const [isLoading, setIsLoading] = useState(false);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [retryNonce, setRetryNonce] = useState(0);
	const [sendingId, setSendingId] = useState<string | null>(null);
	const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
	const [searchQuery, setSearchQuery] = useState("");
	const [copied, setCopied] = useState(false);

	const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	);

	const sharePayload = useMemo(() => generatePostSharePayload(post), [post]);
	const displayUrl = useMemo(
		() => sharePayload.url.replace(/^https?:\/\//, ""),
		[sharePayload.url],
	);

	const previewThumb = useMemo(() => {
		const urls = normalizePostMedia(post.image_url || post);
		return urls.find((url) => url.startsWith("http")) ?? null;
	}, [post]);

	const isDispatch = post.post_type === "dispatch";
	const postSentPrefix = `${post.id}:`;
	const sentCount = useMemo(
		() =>
			Object.entries(sentIds).filter(
				([key, val]) => val && key.startsWith(postSentPrefix),
			).length,
		[sentIds, postSentPrefix],
	);

	const handleSheetOpenChange = useCallback(
		(nextOpen: boolean) => {
			if (!nextOpen) {
				setSearchQuery("");
				setCopied(false);
				setLoadError(null);
			}
			onOpenChange(nextOpen);
		},
		[onOpenChange],
	);

	useEffect(() => {
		return () => {
			if (copyResetTimerRef.current) {
				clearTimeout(copyResetTimerRef.current);
			}
		};
	}, []);

	useEffect(() => {
		if (
			!open ||
			!userId ||
			(conversations.length > 0 && retryNonce === 0)
		) {
			return;
		}
		let cancelled = false;
		const load = async () => {
			setIsLoading(true);
			setLoadError(null);
			try {
				const data = await fetchConversations(userId);
				if (!cancelled) {
					setConversations(data);
				}
			} catch (err: unknown) {
				if (!cancelled) {
					const e = err as Error;
					setLoadError(
						e?.message || "Could not load your conversations.",
					);
				}
			} finally {
				if (!cancelled) {
					setIsLoading(false);
				}
			}
		};
		void load();
		return () => {
			cancelled = true;
		};
	}, [open, userId, conversations.length, retryNonce, setConversations]);

	const filteredConversations = useMemo(() => {
		const trimmed = searchQuery.trim().toLowerCase();
		if (!trimmed) return conversations;
		return conversations.filter((item) => {
			const title = formatConversationTitle(item).toLowerCase();
			const username =
				item.other_participant?.username?.toLowerCase() ?? "";
			return title.includes(trimmed) || username.includes(trimmed);
		});
	}, [conversations, searchQuery]);

	const handleSendToChat = async (conversationId: string) => {
		const sentKey = `${post.id}:${conversationId}`;
		if (!userId || sendingId || sentIds[sentKey]) return;
		triggerHaptic();
		setSendingId(conversationId);
		try {
			await sendMessage(
				conversationId,
				userId,
				buildSharedPostMessagePayload(post.id),
			);
			setSentIds((prev) => ({ ...prev, [sentKey]: true }));
			triggerSuccessHaptic();
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to send post to chat.");
		} finally {
			setSendingId(null);
		}
	};

	const handleCopyLink = () => {
		triggerSuccessHaptic();
		Clipboard.setString(sharePayload.url);
		setCopied(true);
		toast.success("Link copied to clipboard");
		if (copyResetTimerRef.current) {
			clearTimeout(copyResetTimerRef.current);
		}
		copyResetTimerRef.current = setTimeout(() => {
			setCopied(false);
		}, 2000);
	};

	const handleExternalShare = async () => {
		triggerHaptic();
		handleSheetOpenChange(false);
		await sharePost(post);
	};

	const handleOpenMessages = () => {
		triggerHaptic();
		handleSheetOpenChange(false);
		router.navigate("/(tabs)/messages");
	};

	return (
		<MobileSheet
			open={open}
			onOpenChange={handleSheetOpenChange}
			title={isDispatch ? "SHARE DISPATCH" : "SHARE POST"}
			subtitle="Send directly to a chat or copy the share link">
			<MobileSheet.Body>
				<View className="gap-3.5 pb-2">
					{/* Post Preview */}
					<View className="flex-row items-center gap-3 border-2 border-border bg-card p-3 shadow-neo-xs">
						{previewThumb ? (
							<View className="size-12 shrink-0 overflow-hidden border-2 border-border bg-surface">
								<ExpoImage
									source={{ uri: previewThumb }}
									style={{ width: "100%", height: "100%" }}
									contentFit="cover"
								/>
							</View>
						) : isDispatch ? (
							<View className="size-11 shrink-0 items-center justify-center border-2 border-border bg-neo-yellow">
								<Radio
									size={18}
									color={themeColors.inkOnAccent}
									strokeWidth={2.5}
								/>
							</View>
						) : null}

						<View className="min-w-0 flex-1">
							<Text
								numberOfLines={2}
								className="font-bold text-xs leading-snug text-foreground">
								{post.title}
							</Text>
							<View className="mt-1.5 flex-row flex-wrap items-center gap-1.5">
								<View
									className={`border border-border px-1.5 py-0.5 ${
										isDispatch
											? "bg-neo-yellow"
											: "bg-secondary"
									}`}>
									<Text
										className={`font-bold text-3xs tracking-wider uppercase ${
											isDispatch
												? "text-neo-ink"
												: "text-foreground"
										}`}>
										{isDispatch ? "DISPATCH" : "POST"}
									</Text>
								</View>
								{post.author?.username ? (
									<Text
										numberOfLines={1}
										className="font-mono text-2xs text-muted-foreground">
										@{post.author.username}
									</Text>
								) : null}
							</View>
						</View>
					</View>

					{/* Shareable URL Strip */}
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Copy share link"
						onPress={handleCopyLink}
						className="flex-row items-center justify-between gap-2 border-2 border-border bg-surface px-3 py-2.5 active:bg-secondary">
						<View className="min-w-0 flex-1 flex-row items-center gap-2">
							<Link2
								size={14}
								color={themeColors.foreground}
								strokeWidth={2.4}
							/>
							<Text
								numberOfLines={1}
								className="min-w-0 flex-1 font-code text-2xs text-muted-foreground">
								{displayUrl}
							</Text>
						</View>
						<View
							className={`border border-border px-2 py-0.5 ${
								copied ? "bg-neo-green" : "bg-secondary"
							}`}>
							<Text
								className={`font-bold text-3xs tracking-wider uppercase ${
									copied ? "text-neo-ink" : "text-foreground"
								}`}>
								{copied ? "COPIED" : "COPY"}
							</Text>
						</View>
					</Pressable>

					{/* Conversation Picker */}
					<View className="mt-1 gap-2">
						<View className="flex-row items-center justify-between">
							<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
								SEND TO CHAT
							</Text>
							{sentCount > 0 ? (
								<View className="border border-border bg-neo-green px-1.5 py-0.5">
									<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
										{sentCount} SENT
									</Text>
								</View>
							) : null}
						</View>

						{conversations.length > 3 ? (
							<View className="flex-row items-center gap-2 border-2 border-border bg-surface px-3 py-2">
								<Search
									size={14}
									color={themeColors.mutedForeground}
									strokeWidth={2.4}
								/>
								<TextInput
									value={searchQuery}
									onChangeText={setSearchQuery}
									placeholder="Filter chats..."
									placeholderTextColor={
										themeColors.placeholder
									}
									autoCapitalize="none"
									autoCorrect={false}
									returnKeyType="search"
									className="min-w-0 flex-1 p-0 font-mono text-xs text-foreground"
								/>
								{searchQuery.length > 0 ? (
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Clear search"
										hitSlop={8}
										onPress={() => setSearchQuery("")}>
										<X
											size={14}
											color={themeColors.foreground}
											strokeWidth={2.5}
										/>
									</Pressable>
								) : null}
							</View>
						) : null}

						{isLoading ? (
							<View className="gap-2">
								{[0, 1, 2].map((idx) => (
									<View
										key={idx}
										className="flex-row items-center justify-between border-2 border-border bg-surface px-3 py-2.5">
										<View className="flex-row items-center gap-2.5">
											<View className="size-9 bg-skeleton" />
											<View className="gap-1.5">
												<View className="h-3 w-28 bg-skeleton" />
												<View className="h-2.5 w-20 bg-skeleton" />
											</View>
										</View>
										<View className="h-8 w-16 bg-skeleton" />
									</View>
								))}
							</View>
						) : loadError ? (
							<View className="items-center gap-2.5 border-2 border-border bg-surface p-4">
								<Text className="text-center font-mono text-xs leading-relaxed text-muted-foreground">
									{loadError}
								</Text>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Retry loading conversations"
									onPress={() => {
										triggerHaptic();
										setRetryNonce((prev) => prev + 1);
									}}
									className="flex-row items-center gap-1.5 border-2 border-border bg-secondary px-3 py-1.5 shadow-neo-xs active:translate-x-px active:translate-y-px">
									<RotateCcw
										size={12}
										color={themeColors.foreground}
										strokeWidth={2.5}
									/>
									<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
										RETRY
									</Text>
								</Pressable>
							</View>
						) : conversations.length === 0 ? (
							<View className="items-center gap-3 border-2 border-border bg-surface p-4">
								<Text className="text-center font-mono text-xs leading-relaxed text-muted-foreground">
									No active chats yet. Start a conversation in
									Messages to share posts directly.
								</Text>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Open messages"
									onPress={handleOpenMessages}
									className="flex-row items-center gap-1.5 border-2 border-border bg-secondary px-3 py-1.5 shadow-neo-xs active:translate-x-px active:translate-y-px">
									<MessageSquare
										size={12}
										color={themeColors.foreground}
										strokeWidth={2.5}
									/>
									<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
										OPEN MESSAGES
									</Text>
								</Pressable>
							</View>
						) : filteredConversations.length === 0 ? (
							<View className="border-2 border-border bg-surface p-4">
								<Text className="text-center font-mono text-xs leading-relaxed text-muted-foreground">
									No chats match &ldquo;{searchQuery.trim()}
									&rdquo;.
								</Text>
							</View>
						) : (
							<ScrollView
								className="max-h-60"
								nestedScrollEnabled
								keyboardShouldPersistTaps="handled"
								showsVerticalScrollIndicator={false}>
								<View className="gap-2 pb-1">
									{filteredConversations.map((item) => {
										const title =
											formatConversationTitle(item);
										const isSent = Boolean(
											sentIds[`${post.id}:${item.id}`],
										);
										const isSending = sendingId === item.id;
										const avatarUrl =
											item.type === "group"
												? item.avatar_url
												: item.other_participant
														?.avatar_url;

										return (
											<View
												key={item.id}
												className="min-h-14 flex-row items-center justify-between gap-2.5 border-2 border-border bg-surface px-3 py-2 shadow-neo-xs">
												<View className="min-w-0 flex-1 flex-row items-center gap-2.5">
													<View className="size-9 shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-card">
														{avatarUrl &&
														avatarUrl.startsWith(
															"http",
														) ? (
															<ExpoImage
																source={{
																	uri: avatarUrl,
																}}
																style={{
																	width: "100%",
																	height: "100%",
																}}
																contentFit="cover"
															/>
														) : item.type ===
														  "group" ? (
															<Users
																size={15}
																color={
																	themeColors.foreground
																}
																strokeWidth={
																	2.5
																}
															/>
														) : (
															<Text className="font-bold text-2xs text-foreground uppercase">
																{title.slice(
																	0,
																	2,
																)}
															</Text>
														)}
													</View>
													<View className="min-w-0 flex-1">
														<Text
															numberOfLines={1}
															className="font-bold text-xs text-foreground uppercase">
															{title}
														</Text>
														<Text
															numberOfLines={1}
															className="font-mono text-2xs text-muted-foreground">
															{item.type ===
															"group"
																? "Group chat"
																: item
																			.other_participant
																			?.username
																	? `@${item.other_participant.username}`
																	: "Direct message"}
														</Text>
													</View>
												</View>

												<Pressable
													accessibilityRole="button"
													accessibilityLabel={
														isSent
															? `Sent to ${title}`
															: `Send to ${title}`
													}
													disabled={
														isSent || isSending
													}
													onPress={() =>
														handleSendToChat(
															item.id,
														)
													}
													className={`h-9 min-w-18 flex-row items-center justify-center gap-1.5 border-2 border-border px-3 ${
														isSent
															? "bg-neo-green"
															: "bg-primary active:translate-x-px active:translate-y-px"
													}`}>
													{isSending ? (
														<ActivityIndicator
															size="small"
															color={
																themeColors.primaryForeground
															}
														/>
													) : isSent ? (
														<>
															<Check
																size={12}
																color={
																	themeColors.inkOnAccent
																}
																strokeWidth={3}
															/>
															<Text className="font-bold text-2xs tracking-wider text-neo-ink uppercase">
																SENT
															</Text>
														</>
													) : (
														<>
															<Send
																size={11}
																color={
																	themeColors.primaryForeground
																}
																strokeWidth={
																	2.5
																}
															/>
															<Text className="font-bold text-2xs tracking-wider text-primary-foreground uppercase">
																SEND
															</Text>
														</>
													)}
												</Pressable>
											</View>
										);
									})}
								</View>
							</ScrollView>
						)}
					</View>
				</View>
			</MobileSheet.Body>

			<MobileSheet.Footer className="border-t-2 border-border pt-3 pb-2">
				<View className="flex-row gap-2.5">
					<NeoButton
						variant={copied ? "green" : "secondary"}
						size="md"
						className="flex-1"
						startContent={
							copied ? (
								<Check
									size={15}
									color={themeColors.inkOnAccent}
									strokeWidth={2.8}
								/>
							) : (
								<Link2
									size={15}
									color={themeColors.foreground}
									strokeWidth={2.5}
								/>
							)
						}
						onPress={handleCopyLink}>
						{copied ? "COPIED" : "COPY LINK"}
					</NeoButton>
					<NeoButton
						variant="primary"
						size="md"
						className="flex-1"
						startContent={
							<Share2
								size={15}
								color={themeColors.primaryForeground}
								strokeWidth={2.5}
							/>
						}
						onPress={handleExternalShare}>
						SHARE
					</NeoButton>
				</View>
			</MobileSheet.Footer>
		</MobileSheet>
	);
}
