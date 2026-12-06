import { Image as ExpoImage } from "expo-image";
import { Pin, Users } from "lucide-react-native";
import { memo } from "react";
import { Pressable, Text, View } from "react-native";

import { UserRoleBadge } from "@/features/auth/components/UserRoleBadge";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import { ActiveDot } from "@/features/presence";

import type { DirectConversationSummary } from "../types";
import {
	formatConversationSnippet,
	formatConversationTitle,
	formatShortTimestamp,
} from "../utils";

interface ConversationRowProps {
	conversation: DirectConversationSummary;
	currentUserId: string;
	onPress: (conversationId: string) => void;
	onLongPress?: (conversation: DirectConversationSummary) => void;
}

export const ConversationRow = memo(function ConversationRow({
	conversation,
	currentUserId,
	onPress,
	onLongPress,
}: ConversationRowProps) {
	const isGroup = conversation.type === "group";
	const title = formatConversationTitle(conversation);
	const snippet = formatConversationSnippet(
		conversation.last_message,
		currentUserId,
		conversation.type,
	);
	const timeLabel = formatShortTimestamp(
		conversation.last_message?.created_at ?? conversation.updated_at,
	);
	const hasUnread = conversation.unread_count > 0;
	const other = conversation.other_participant;
	const initials = title.slice(0, 2).toUpperCase();

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`Open conversation with ${title}${hasUnread ? `, ${conversation.unread_count} unread` : ""}`}
			onPress={() => onPress(conversation.id)}
			onLongPress={() => onLongPress?.(conversation)}
			delayLongPress={300}
			className={`flex-row items-center gap-3.5 border-b border-border/20 px-4 py-3.5 active:bg-secondary ${
				hasUnread ? "bg-surface" : "bg-background"
			}`}>
			<View className="relative shrink-0">
				<View
					className={`size-12 items-center justify-center overflow-hidden border-2 border-border ${
						hasUnread ? "shadow-neo-xs" : ""
					} ${isGroup ? "bg-neo-green" : "bg-secondary"}`}>
					{isGroup ? (
						conversation.avatar_url?.startsWith("http") ? (
							<ExpoImage
								source={{ uri: conversation.avatar_url }}
								style={{ width: "100%", height: "100%" }}
								contentFit="cover"
							/>
						) : (
							<Users
								size={20}
								color="#000000"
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
						<Text className="font-bold text-sm text-foreground">
							{initials}
						</Text>
					)}
				</View>
				{!isGroup && other ? (
					<ActiveDot
						userId={other.id}
						targetShowActiveStatus={other.show_active_status}
						size="md"
						className="absolute -right-1 -bottom-1"
					/>
				) : null}
			</View>

			<View className="min-w-0 flex-1">
				<View className="flex-row items-center justify-between gap-2">
					<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
						<Text
							numberOfLines={1}
							className="shrink font-display text-base tracking-tight text-foreground uppercase">
							{title}
						</Text>
						{!isGroup && other?.guild ? (
							<GuildBadge guildId={other.guild} size="sm" />
						) : null}
						{isGroup ? (
							<View className="border border-border bg-card px-1.5 py-px">
								<Text className="font-bold text-3xs text-foreground tabular-nums">
									{conversation.participants.length}
								</Text>
							</View>
						) : null}
					</View>

					<View className="flex-row items-center gap-1.5">
						{conversation.is_pinned ? (
							<View className="border border-border bg-neo-yellow p-0.5">
								<Pin
									size={10}
									color="#000000"
									strokeWidth={2.6}
								/>
							</View>
						) : null}
						<Text
							className={`text-2xs tabular-nums ${
								hasUnread
									? "font-bold text-destructive"
									: "font-mono text-muted-foreground"
							}`}>
							{timeLabel}
						</Text>
					</View>
				</View>

				{!isGroup && other ? (
					<UserRoleBadge
						role={other.role}
						accountType={other.account_type}
						size="sm"
						className="mt-1 self-start"
					/>
				) : null}

				<View className="mt-1 flex-row items-center justify-between gap-3">
					<Text
						numberOfLines={1}
						className={`flex-1 text-xs ${
							hasUnread
								? "font-bold text-foreground"
								: "font-mono text-muted-foreground"
						}`}>
						{snippet}
					</Text>

					{hasUnread ? (
						<View className="min-w-6 items-center justify-center border-2 border-border bg-destructive px-1.5 py-0.5">
							<Text className="font-bold text-3xs leading-none text-primary-foreground tabular-nums">
								{conversation.unread_count > 99
									? "99+"
									: conversation.unread_count}
							</Text>
						</View>
					) : null}
				</View>
			</View>
		</Pressable>
	);
});
