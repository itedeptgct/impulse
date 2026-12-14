import { useAuthStore } from "@auth/store";
import { formatRelativeTime } from "@lib/date";
import { FlashList } from "@shopify/flash-list";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	ArrowUpRight,
	AtSign,
	Bell,
	BellOff,
	CheckCheck,
	MessageCircle,
	MessageSquare,
	Radio,
	Settings,
	ShieldAlert,
	Trash2,
} from "lucide-react-native";
import React, { useCallback, useMemo, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	RefreshControl,
	ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MobileSheet, MobileTopBar, NeoButton } from "@/components/ui";
import { AppealModal } from "@/features/moderation";
import { NotificationPreferencesModal } from "@/features/notifications/components/NotificationPreferencesModal";
import {
	useDeleteNotification,
	useMarkAllNotificationsRead,
	useMarkNotificationRead,
	useNotifications,
} from "@/features/notifications/hooks";
import { resolveNotificationRoute } from "@/features/notifications/push-routing";
import type {
	NotificationItem,
	NotificationType,
} from "@/features/notifications/types";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

type NotificationFilter = "all" | "unread" | "mentions" | "moderation";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

function NotificationTypeBadge({ type }: { type: NotificationType }) {
	const colors = useThemeColors();
	switch (type) {
		case "comment":
			return (
				<View className="flex-row items-center gap-1 border border-border bg-neo-green px-1.5 py-0.5">
					<MessageSquare
						size={10}
						color={colors.inkOnAccent}
						strokeWidth={2.5}
					/>
					<Text className="font-bold text-3xs text-neo-ink uppercase">
						COMMENT
					</Text>
				</View>
			);
		case "reply":
			return (
				<View className="flex-row items-center gap-1 border border-border bg-neo-cyan px-1.5 py-0.5">
					<MessageSquare
						size={10}
						color={colors.inkOnAccent}
						strokeWidth={2.5}
					/>
					<Text className="font-bold text-3xs text-neo-ink uppercase">
						REPLY
					</Text>
				</View>
			);
		case "mention":
			return (
				<View className="flex-row items-center gap-1 border border-border bg-neo-magenta px-1.5 py-0.5">
					<AtSign size={10} color="#FFFFFF" strokeWidth={2.5} />
					<Text className="font-bold text-3xs text-white uppercase">
						MENTION
					</Text>
				</View>
			);
		case "message":
			return (
				<View className="flex-row items-center gap-1 border border-border bg-primary px-1.5 py-0.5">
					<MessageCircle
						size={10}
						color={colors.primaryForeground}
						strokeWidth={2.5}
					/>
					<Text className="font-bold text-3xs text-primary-foreground uppercase">
						MESSAGE
					</Text>
				</View>
			);
		case "moderation":
			return (
				<View className="flex-row items-center gap-1 border border-border bg-destructive px-1.5 py-0.5">
					<ShieldAlert size={10} color="#FFFFFF" strokeWidth={2.5} />
					<Text className="font-bold text-3xs text-white uppercase">
						MODERATION
					</Text>
				</View>
			);
		case "dispatch":
			return (
				<View className="flex-row items-center gap-1 border border-border bg-neo-yellow px-1.5 py-0.5">
					<Radio
						size={10}
						color={colors.inkOnAccent}
						strokeWidth={2.5}
					/>
					<Text className="font-bold text-3xs text-neo-ink uppercase">
						DISPATCH
					</Text>
				</View>
			);
	}
}

function getItemRoute(item: NotificationItem): string | null {
	const actorUsername =
		item.actor?.username ??
		(typeof item.data?.actor_username === "string"
			? item.data.actor_username
			: undefined);

	const route = resolveNotificationRoute({
		type: item.type,
		postId: item.post_id ?? undefined,
		commentId: item.comment_id ?? undefined,
		conversationId: item.conversation_id ?? undefined,
		username: actorUsername,
	});

	if (route && route !== "/notifications") {
		return route;
	}
	return null;
}

function getAppealActionId(item: NotificationItem): string | null {
	if (
		item.type === "moderation" &&
		item.data?.canAppeal === true &&
		typeof item.data?.actionId === "string" &&
		item.data.actionId.trim().length > 0
	) {
		return item.data.actionId.trim();
	}
	return null;
}

export default function NotificationsScreen() {
	const insets = useSafeAreaInsets();
	const colors = useThemeColors();
	const user = useAuthStore((state) => state.user);
	const userId = user?.id;

	const [activeFilter, setActiveFilter] = useState<NotificationFilter>("all");
	const [isPrefsOpen, setIsPrefsOpen] = useState(false);
	const [selectedNotification, setSelectedNotification] =
		useState<NotificationItem | null>(null);
	const [appealTarget, setAppealTarget] = useState<{
		actionId: string;
		summary: string;
	} | null>(null);
	const [submittedAppealIds, setSubmittedAppealIds] = useState<string[]>([]);

	const {
		data,
		isLoading,
		isError,
		isRefetching,
		hasNextPage,
		isFetchingNextPage,
		fetchNextPage,
		refetch,
	} = useNotifications(userId);

	const markRead = useMarkNotificationRead(userId);
	const markAllRead = useMarkAllNotificationsRead(userId);
	const deleteNotif = useDeleteNotification(userId);

	const notifications = useMemo(
		() => data?.pages.flatMap((page) => page) ?? [],
		[data],
	);

	const unreadCount = useMemo(
		() => notifications.filter((item) => !item.read_at).length,
		[notifications],
	);

	const moderationCount = useMemo(
		() => notifications.filter((item) => item.type === "moderation").length,
		[notifications],
	);

	const hasUnread = unreadCount > 0;

	const filteredNotifications = useMemo(() => {
		switch (activeFilter) {
			case "unread":
				return notifications.filter((item) => !item.read_at);
			case "mentions":
				return notifications.filter(
					(item) => item.type === "mention" || item.type === "reply",
				);
			case "moderation":
				return notifications.filter(
					(item) => item.type === "moderation",
				);
			default:
				return notifications;
		}
	}, [notifications, activeFilter]);

	const handlePressNotification = useCallback(
		(item: NotificationItem) => {
			triggerHaptic();
			if (!item.read_at) {
				markRead.mutate(item.id);
			}

			const route = getItemRoute(item);
			if (route) {
				router.push(route as any);
			} else {
				setSelectedNotification(item);
			}
		},
		[markRead],
	);

	const handleOpenDetail = useCallback(
		(item: NotificationItem) => {
			triggerHaptic();
			if (!item.read_at) {
				markRead.mutate(item.id);
			}
			setSelectedNotification(item);
		},
		[markRead],
	);

	const handleOpenAppeal = useCallback(
		(item: NotificationItem, actionId: string) => {
			triggerHaptic();
			if (!item.read_at) {
				markRead.mutate(item.id);
			}
			const summary = item.body
				? `${item.title}\n${item.body}`
				: item.title;
			setSelectedNotification(null);
			setAppealTarget({ actionId, summary });
		},
		[markRead],
	);

	const handlePressActor = useCallback((username?: string | null) => {
		if (!username) return;
		triggerHaptic();
		setSelectedNotification(null);
		router.push(`/u/${username}` as any);
	}, []);

	const handleMarkAllRead = useCallback(() => {
		if (!hasUnread || markAllRead.isPending) return;
		triggerHaptic();
		markAllRead.mutate();
	}, [hasUnread, markAllRead]);

	const handleDeleteNotification = useCallback(
		(notificationId: string) => {
			triggerHaptic();
			if (selectedNotification?.id === notificationId) {
				setSelectedNotification(null);
			}
			deleteNotif.mutate(notificationId, {
				onError: (err: unknown) => {
					const e = err as Error;
					toast.error(e?.message || "Failed to delete notification.");
				},
			});
		},
		[deleteNotif, selectedNotification?.id],
	);

	const handleEndReached = useCallback(() => {
		if (hasNextPage && !isFetchingNextPage) {
			void fetchNextPage();
		}
	}, [hasNextPage, isFetchingNextPage, fetchNextPage]);

	const filterTabs: {
		id: NotificationFilter;
		label: string;
		count?: number;
	}[] = [
		{ id: "all", label: "ALL" },
		{
			id: "unread",
			label: "UNREAD",
			count: unreadCount > 0 ? unreadCount : undefined,
		},
		{ id: "mentions", label: "REPLIES" },
		{
			id: "moderation",
			label: "ALERTS",
			count: moderationCount > 0 ? moderationCount : undefined,
		},
	];

	const renderItem = useCallback(
		({ item }: { item: NotificationItem }) => {
			const isUnread = !item.read_at;
			const isModeration = item.type === "moderation";
			const isDispatch = item.type === "dispatch";
			const appealActionId = getAppealActionId(item);
			const isAppealSubmitted = Boolean(
				appealActionId && submittedAppealIds.includes(appealActionId),
			);
			const actorName =
				item.actor?.display_name || item.actor?.username || "User";
			const initials = actorName.slice(0, 2).toUpperCase();
			const actorUsername =
				item.actor?.username ??
				(typeof item.data?.actor_username === "string"
					? item.data.actor_username
					: null);
			const route = getItemRoute(item);

			return (
				<View
					className={`mx-4 mb-3 border-2 border-border p-4 ${
						isUnread ? "bg-surface shadow-neo-xs" : "bg-card"
					}`}>
					<View className="flex-row items-start gap-3">
						{isModeration ? (
							<View
								accessibilityLabel="Moderation alert"
								className="size-10 shrink-0 items-center justify-center border-2 border-border bg-destructive/15">
								<ShieldAlert
									size={19}
									color={colors.destructive}
									strokeWidth={2.4}
								/>
							</View>
						) : isDispatch ? (
							<View
								accessibilityLabel="Official dispatch"
								className="size-10 shrink-0 items-center justify-center border-2 border-border bg-neo-yellow">
								<Radio
									size={19}
									color={colors.inkOnAccent}
									strokeWidth={2.4}
								/>
							</View>
						) : (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={
									actorUsername
										? `View @${actorUsername} profile`
										: "User avatar"
								}
								disabled={!actorUsername}
								hitSlop={6}
								onPress={() => handlePressActor(actorUsername)}
								className="size-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden border-2 border-border bg-secondary">
								{item.actor?.avatar_url?.startsWith("http") ? (
									<ExpoImage
										source={{ uri: item.actor.avatar_url }}
										style={{
											width: "100%",
											height: "100%",
										}}
										contentFit="cover"
									/>
								) : (
									<Text className="font-bold text-xs text-foreground">
										{initials}
									</Text>
								)}
							</Pressable>
						)}

						<View className="min-w-0 flex-1">
							<View className="flex-row items-center justify-between gap-2">
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={item.title}
									onPress={() =>
										handlePressNotification(item)
									}
									onLongPress={() => handleOpenDetail(item)}
									delayLongPress={300}
									className="min-w-0 flex-1 cursor-pointer flex-row items-center justify-between gap-2 active:opacity-80">
									<View className="flex-row items-center gap-1.5">
										{isUnread ? (
											<View className="size-2 border border-border bg-destructive" />
										) : null}
										<NotificationTypeBadge
											type={item.type}
										/>
									</View>

									<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
										{formatRelativeTime(item.created_at)}
									</Text>
								</Pressable>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Delete notification"
									hitSlop={8}
									onPress={() =>
										handleDeleteNotification(item.id)
									}
									className="size-7 cursor-pointer items-center justify-center border border-border bg-background active:bg-destructive-soft">
									<Trash2
										size={12}
										color={colors.destructive}
										strokeWidth={2.4}
									/>
								</Pressable>
							</View>

							<Pressable
								accessibilityRole="button"
								accessibilityLabel={
									route
										? `Open notification: ${item.title}`
										: `View details: ${item.title}`
								}
								onPress={() => handlePressNotification(item)}
								onLongPress={() => handleOpenDetail(item)}
								delayLongPress={300}
								className="mt-2 cursor-pointer active:opacity-80">
								<Text className="font-bold text-sm leading-snug text-foreground">
									{item.title}
								</Text>

								{item.body ? (
									<Text className="mt-1.5 font-mono text-[13px] leading-5 text-foreground/85">
										{item.body}
									</Text>
								) : null}
							</Pressable>

							<View className="mt-3 flex-row flex-wrap items-center justify-between gap-2">
								<View className="flex-row items-center gap-2">
									{appealActionId ? (
										<Pressable
											accessibilityRole="button"
											accessibilityLabel={
												isAppealSubmitted
													? "Appeal submitted"
													: "Submit moderation appeal"
											}
											disabled={isAppealSubmitted}
											onPress={() =>
												handleOpenAppeal(
													item,
													appealActionId,
												)
											}
											className={`min-h-9 cursor-pointer flex-row items-center gap-1.5 border-2 border-border px-3 py-1.5 shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none ${
												isAppealSubmitted
													? "bg-secondary opacity-60"
													: "bg-primary"
											}`}>
											<ShieldAlert
												size={13}
												color={
													isAppealSubmitted
														? colors.foreground
														: colors.primaryForeground
												}
												strokeWidth={2.4}
											/>
											<Text
												className={`font-bold text-2xs tracking-wider uppercase ${
													isAppealSubmitted
														? "text-foreground"
														: "text-primary-foreground"
												}`}>
												{isAppealSubmitted
													? "APPEAL SUBMITTED"
													: "SUBMIT APPEAL"}
											</Text>
										</Pressable>
									) : null}
								</View>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel={
										route
											? "Open linked item"
											: "View notification details"
									}
									hitSlop={6}
									onPress={() =>
										handlePressNotification(item)
									}
									className="cursor-pointer flex-row items-center gap-1 py-1 active:opacity-70">
									<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										{route ? "OPEN" : "DETAILS"}
									</Text>
									<ArrowUpRight
										size={12}
										color={colors.mutedForeground}
										strokeWidth={2.5}
									/>
								</Pressable>
							</View>
						</View>
					</View>
				</View>
			);
		},
		[
			handleDeleteNotification,
			handleOpenAppeal,
			handleOpenDetail,
			handlePressActor,
			handlePressNotification,
			submittedAppealIds,
			colors.destructive,
			colors.foreground,
			colors.inkOnAccent,
			colors.mutedForeground,
			colors.primaryForeground,
		],
	);

	const selectedRoute = selectedNotification
		? getItemRoute(selectedNotification)
		: null;
	const selectedAppealId = selectedNotification
		? getAppealActionId(selectedNotification)
		: null;
	const selectedAppealSubmitted = Boolean(
		selectedAppealId && submittedAppealIds.includes(selectedAppealId),
	);

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<MobileTopBar sector="NOTIFICATIONS" showBackButton />

			<View className="border-b-2 border-border bg-card px-4 py-3">
				<View className="flex-row items-center justify-between gap-2">
					<View className="flex-row items-center gap-2">
						<Bell
							size={16}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
						<Text className="font-display text-base tracking-tight text-foreground uppercase">
							ACTIVITY
						</Text>
						{unreadCount > 0 ? (
							<View className="border border-border bg-destructive px-1.5 py-0.5">
								<Text className="font-bold text-3xs text-destructive-solid-foreground uppercase tabular-nums">
									{unreadCount} NEW
								</Text>
							</View>
						) : null}
					</View>

					<View className="flex-row items-center gap-2">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Mark all notifications as read"
							disabled={!hasUnread || markAllRead.isPending}
							onPress={handleMarkAllRead}
							className={`h-10 flex-row items-center gap-1.5 border-2 border-border px-3 shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none ${
								hasUnread
									? "bg-neo-green"
									: "bg-surface opacity-50"
							}`}>
							<CheckCheck
								size={14}
								color={
									hasUnread
										? colors.inkOnAccent
										: colors.foreground
								}
								strokeWidth={2.5}
							/>
							<Text
								className={`font-bold text-2xs tracking-wider uppercase ${
									hasUnread
										? "text-neo-ink"
										: "text-foreground"
								}`}>
								MARK ALL READ
							</Text>
						</Pressable>

						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Notification preferences"
							hitSlop={6}
							onPress={() => {
								triggerHaptic();
								setIsPrefsOpen(true);
							}}
							className="size-10 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none">
							<Settings
								size={16}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
						</Pressable>
					</View>
				</View>

				<View className="mt-2.5 flex-row border-2 border-border bg-surface">
					{filterTabs.map((tab, index) => {
						const isActive = activeFilter === tab.id;
						return (
							<Pressable
								key={tab.id}
								accessibilityRole="tab"
								accessibilityState={{ selected: isActive }}
								onPress={() => setActiveFilter(tab.id)}
								className={`min-h-10 flex-1 flex-row items-center justify-center gap-1 px-1.5 py-2 ${
									index < filterTabs.length - 1
										? "border-r-2 border-border"
										: ""
								} ${isActive ? "bg-primary" : "bg-surface active:bg-secondary"}`}>
								<Text
									className={`font-bold text-2xs tracking-wider uppercase ${
										isActive
											? "text-primary-foreground"
											: "text-foreground"
									}`}>
									{tab.label}
								</Text>
								{tab.count !== undefined ? (
									<View
										className={`border border-border px-1 py-px ${
											tab.id === "unread" ||
											tab.id === "moderation"
												? "bg-destructive"
												: isActive
													? "bg-neo-green"
													: "bg-secondary"
										}`}>
										<Text
											className={`font-bold text-3xs tabular-nums ${
												tab.id === "unread" ||
												tab.id === "moderation"
													? "text-destructive-solid-foreground"
													: isActive
														? "text-neo-ink"
														: "text-foreground"
											}`}>
											{tab.count > 99 ? "99+" : tab.count}
										</Text>
									</View>
								) : null}
							</Pressable>
						);
					})}
				</View>
			</View>

			{!userId ? (
				<View className="flex-1 items-center justify-center px-6">
					<View className="w-full max-w-sm items-center border-2 border-border bg-card p-6 shadow-neo">
						<View className="size-12 items-center justify-center border-2 border-border bg-surface">
							<BellOff
								size={22}
								color={colors.foreground}
								strokeWidth={2.2}
							/>
						</View>
						<Text className="mt-4 text-center font-display text-xl text-foreground uppercase">
							SIGN IN REQUIRED
						</Text>
						<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-muted-foreground">
							Sign in to view your notifications and manage alert
							preferences.
						</Text>
					</View>
				</View>
			) : isLoading ? (
				<View className="flex-1 items-center justify-center">
					<ActivityIndicator size="large" color={colors.foreground} />
					<Text className="mt-3 font-mono text-xs text-muted-foreground">
						Loading notifications...
					</Text>
				</View>
			) : isError ? (
				<View className="flex-1 items-center justify-center px-6">
					<View className="w-full max-w-sm items-center border-2 border-border bg-card p-6 shadow-neo">
						<Text className="text-center font-display text-xl text-foreground uppercase">
							UNABLE TO LOAD
						</Text>
						<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-muted-foreground">
							Could not load your notifications right now.
						</Text>
						<View className="mt-5 w-full">
							<NeoButton
								variant="primary"
								size="md"
								className="h-12 w-full"
								onPress={() => refetch()}>
								RETRY
							</NeoButton>
						</View>
					</View>
				</View>
			) : (
				<View className="flex-1">
					<FlashList
						data={filteredNotifications}
						keyExtractor={(item) => item.id}
						renderItem={renderItem}
						contentContainerStyle={
							filteredNotifications.length === 0
								? {
										paddingTop: 48,
										paddingBottom: insets.bottom + 24,
									}
								: {
										paddingTop: 14,
										paddingBottom: insets.bottom + 28,
									}
						}
						refreshControl={
							<RefreshControl
								refreshing={isRefetching}
								onRefresh={() => refetch()}
								tintColor={colors.foreground}
							/>
						}
						onEndReached={handleEndReached}
						onEndReachedThreshold={0.4}
						ListEmptyComponent={
							<View className="mx-6 items-center border-2 border-border bg-card p-6 shadow-neo-sm">
								<View className="size-12 items-center justify-center border-2 border-border bg-surface">
									<Bell
										size={22}
										color={colors.foreground}
										strokeWidth={2.2}
									/>
								</View>
								<Text className="mt-4 text-center font-display text-xl tracking-tight text-foreground uppercase">
									{activeFilter === "unread"
										? "ALL CAUGHT UP"
										: activeFilter === "mentions"
											? "NO REPLIES OR MENTIONS"
											: activeFilter === "moderation"
												? "NO MODERATION ALERTS"
												: "NO NOTIFICATIONS YET"}
								</Text>
								<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-muted-foreground">
									{activeFilter !== "all"
										? "Nothing matches this filter right now."
										: "Dispatches, replies, mentions, messages, and moderation notices will appear here."}
								</Text>
								{activeFilter !== "all" ? (
									<NeoButton
										variant="outline"
										size="md"
										className="mt-5 h-11 w-full bg-surface"
										onPress={() => setActiveFilter("all")}>
										SHOW ALL NOTIFICATIONS
									</NeoButton>
								) : null}
							</View>
						}
						ListFooterComponent={
							isFetchingNextPage ? (
								<View className="items-center py-4">
									<ActivityIndicator
										size="small"
										color={colors.foreground}
									/>
								</View>
							) : null
						}
					/>
				</View>
			)}

			<MobileSheet
				open={Boolean(selectedNotification)}
				onOpenChange={(open) => {
					if (!open) setSelectedNotification(null);
				}}
				title="NOTIFICATION"
				subtitle={
					selectedNotification
						? formatRelativeTime(selectedNotification.created_at)
						: undefined
				}>
				{selectedNotification ? (
					<ScrollView
						showsVerticalScrollIndicator={false}
						contentContainerStyle={{ paddingBottom: 20 }}>
						<View className="mb-3 flex-row items-center justify-between gap-2">
							<NotificationTypeBadge
								type={selectedNotification.type}
							/>
							<Text className="font-mono text-2xs text-muted-foreground">
								{new Date(
									selectedNotification.created_at,
								).toLocaleString()}
							</Text>
						</View>

						<View className="border-2 border-border bg-surface p-4 shadow-neo-xs">
							<Text className="font-bold text-base leading-snug text-foreground">
								{selectedNotification.title}
							</Text>
							{selectedNotification.body ? (
								<Text className="mt-2.5 font-mono text-[13px] leading-6 text-foreground">
									{selectedNotification.body}
								</Text>
							) : null}
						</View>

						<View className="mt-4 gap-2.5">
							{selectedRoute ? (
								<NeoButton
									variant="primary"
									size="md"
									className="h-12 w-full"
									endContent={
										<ArrowUpRight
											size={16}
											color={colors.primaryForeground}
											strokeWidth={2.5}
										/>
									}
									onPress={() => {
										const target = selectedRoute;
										setSelectedNotification(null);
										router.push(target as any);
									}}>
									OPEN IN APP
								</NeoButton>
							) : null}

							{selectedAppealId ? (
								<NeoButton
									variant="primary"
									size="md"
									className="h-12 w-full"
									disabled={selectedAppealSubmitted}
									onPress={() =>
										handleOpenAppeal(
											selectedNotification,
											selectedAppealId,
										)
									}>
									{selectedAppealSubmitted
										? "APPEAL SUBMITTED"
										: "SUBMIT APPEAL"}
								</NeoButton>
							) : null}

							<NeoButton
								variant="outline"
								size="md"
								className="h-12 w-full bg-surface"
								textClassName="text-destructive"
								startContent={
									<Trash2
										size={15}
										color="#ff2a00"
										strokeWidth={2.4}
									/>
								}
								onPress={() =>
									handleDeleteNotification(
										selectedNotification.id,
									)
								}>
								DELETE NOTIFICATION
							</NeoButton>
						</View>
					</ScrollView>
				) : null}
			</MobileSheet>

			<NotificationPreferencesModal
				open={isPrefsOpen}
				onOpenChange={setIsPrefsOpen}
				userId={userId}
			/>

			<AppealModal
				open={Boolean(appealTarget)}
				onOpenChange={(open) => {
					if (!open) {
						setAppealTarget(null);
					}
				}}
				actionId={appealTarget?.actionId ?? null}
				summary={appealTarget?.summary ?? null}
				onAppealSubmitted={() => {
					if (appealTarget?.actionId) {
						const submittedId = appealTarget.actionId;
						setSubmittedAppealIds((prev) =>
							prev.includes(submittedId)
								? prev
								: [...prev, submittedId],
						);
					}
				}}
			/>
		</View>
	);
}
