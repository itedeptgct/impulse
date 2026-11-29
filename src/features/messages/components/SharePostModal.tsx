import { useAuthStore } from "@auth/store";
import Clipboard from "@react-native-clipboard/clipboard";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { Check, Link2, Send, Share2, Users } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	View,
} from "react-native";

import { MobileSheet, NeoButton } from "@/components/ui";
import type { Post } from "@/features/posts/types";
import {
	generatePostSharePayload,
	sharePost,
} from "@/features/posts/utils/share";
import { toast } from "@/lib/toast";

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

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function SharePostModal({
	open,
	onOpenChange,
	post,
}: SharePostModalProps) {
	const userId = useAuthStore((s) => s.user?.id);
	const conversations = useMessagesStore((s) => s.conversations);
	const setConversations = useMessagesStore((s) => s.setConversations);

	const [isLoading, setIsLoading] = useState(false);
	const [sendingId, setSendingId] = useState<string | null>(null);
	const [sentIds, setSentIds] = useState<Record<string, boolean>>({});

	useEffect(() => {
		if (!open || !userId || conversations.length > 0) return;
		let cancelled = false;
		const load = async () => {
			setIsLoading(true);
			try {
				const data = await fetchConversations(userId);
				if (!cancelled) {
					setConversations(data);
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
	}, [open, userId, conversations.length, setConversations]);

	const handleSendToChat = async (conversationId: string) => {
		if (!userId || sendingId || sentIds[conversationId]) return;
		triggerHaptic();
		setSendingId(conversationId);
		try {
			await sendMessage(
				conversationId,
				userId,
				buildSharedPostMessagePayload(post.id),
			);
			setSentIds((prev) => ({ ...prev, [conversationId]: true }));
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to send post to chat.");
		} finally {
			setSendingId(null);
		}
	};

	const handleCopyLink = () => {
		triggerHaptic();
		const payload = generatePostSharePayload(post);
		Clipboard.setString(payload.url);
		onOpenChange(false);
		toast.success("Link copied");
	};

	const handleExternalShare = async () => {
		triggerHaptic();
		onOpenChange(false);
		await sharePost(post);
	};

	return (
		<MobileSheet
			open={open}
			onOpenChange={onOpenChange}
			title="SHARE POST"
			subtitle="Send to a chat or share externally">
			<MobileSheet.Body className="gap-4 pb-2">
				{/* Post Preview Strip */}
				<View className="border-2 border-border bg-card px-3.5 py-2.5 shadow-neo-xs">
					<Text
						numberOfLines={2}
						className="font-bold text-xs leading-snug text-foreground uppercase">
						{post.title}
					</Text>
					{post.author?.username ? (
						<Text className="mt-1 font-mono text-2xs text-muted-foreground">
							@{post.author.username}
						</Text>
					) : null}
				</View>

				{/* Conversation List */}
				<View className="gap-2">
					<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
						RECENT CONVERSATIONS
					</Text>

					{isLoading ? (
						<View className="gap-2">
							{[0, 1, 2].map((idx) => (
								<View
									key={idx}
									className="flex-row items-center justify-between border-2 border-border bg-surface px-3 py-2.5">
									<View className="flex-row items-center gap-2.5">
										<View className="size-9 bg-skeleton" />
										<View className="h-3.5 w-32 bg-skeleton" />
									</View>
									<View className="h-8 w-16 bg-skeleton" />
								</View>
							))}
						</View>
					) : conversations.length === 0 ? (
						<View className="border-2 border-border bg-surface p-4">
							<Text className="text-center font-mono text-xs leading-relaxed text-muted-foreground">
								No active chats yet. Start a conversation in the
								Messages tab to share posts directly.
							</Text>
						</View>
					) : (
						<View className="gap-2">
							{conversations.slice(0, 6).map((item) => {
								const title = formatConversationTitle(item);
								const isSent = Boolean(sentIds[item.id]);
								const isSending = sendingId === item.id;
								const avatarUrl =
									item.type === "group"
										? item.avatar_url
										: item.other_participant?.avatar_url;

								return (
									<View
										key={item.id}
										className="min-h-14 flex-row items-center justify-between gap-2.5 border-2 border-border bg-surface px-3 py-2 shadow-neo-xs">
										<View className="min-w-0 flex-1 flex-row items-center gap-2.5">
											<View className="size-9 shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-card">
												{avatarUrl &&
												avatarUrl.startsWith("http") ? (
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
												) : item.type === "group" ? (
													<Users
														size={15}
														color="#000000"
														strokeWidth={2.5}
													/>
												) : (
													<Text className="font-bold text-2xs text-foreground uppercase">
														{title.slice(0, 2)}
													</Text>
												)}
											</View>
											<View className="min-w-0 flex-1">
												<Text
													numberOfLines={1}
													className="font-bold text-xs text-foreground uppercase">
													{title}
												</Text>
												<Text className="font-mono text-2xs text-muted-foreground">
													{item.type === "group"
														? "Group chat"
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
											disabled={isSent || isSending}
											onPress={() =>
												handleSendToChat(item.id)
											}
											className={`h-9 min-w-18 flex-row items-center justify-center gap-1.5 border-2 border-border px-3 ${
												isSent
													? "bg-neo-green"
													: "bg-primary active:translate-x-px active:translate-y-px"
											}`}>
											{isSending ? (
												<ActivityIndicator
													size="small"
													color="#faf9f5"
												/>
											) : isSent ? (
												<>
													<Check
														size={12}
														color="#000000"
														strokeWidth={3}
													/>
													<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
														SENT
													</Text>
												</>
											) : (
												<>
													<Send
														size={11}
														color="#faf9f5"
														strokeWidth={2.5}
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
					)}
				</View>
			</MobileSheet.Body>

			<MobileSheet.Footer className="border-t-2 border-border pt-3 pb-2">
				<View className="flex-row gap-2.5">
					<NeoButton
						variant="secondary"
						size="md"
						className="flex-1"
						startContent={
							<Link2
								size={15}
								color="#000000"
								strokeWidth={2.5}
							/>
						}
						onPress={handleCopyLink}>
						COPY LINK
					</NeoButton>
					<NeoButton
						variant="outline"
						size="md"
						className="flex-1 bg-surface"
						startContent={
							<Share2
								size={15}
								color="#000000"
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
