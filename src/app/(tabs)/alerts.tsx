import { useAuthStore } from "@auth/store";
import { formatRelativeTime } from "@lib/date";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	ArrowUpRight,
	AtSign,
	Bell,
	BellOff,
	Check,
	CheckCheck,
	MessageCircle,
	MessageSquare,
	Radio,
	Search,
	Settings,
	ShieldAlert,
	SlidersHorizontal,
	Trash2,
	UserPlus,
	X,
} from "lucide-react-native";
import { Drawer } from "panelui-native";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	RefreshControl,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FeedColumn } from "@/components/layout";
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
import { useResponsiveLayout } from "@/lib/responsive";
import { useTabReselect } from "@/lib/tab-events";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

type AlertFilter = "all" | "unread" | "mentions" | "moderation";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

function AlertTypeBadge({ type }: { type: NotificationType }) {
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
					<ShieldAlert
						size={10}
						color={colors.destructiveForeground}
						strokeWidth={2.5}
					/>
					<Text className="font-bold text-3xs text-destructive-solid-foreground uppercase">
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
		case "follow":
			return (
				<View className="flex-row items-center gap-1 border border-border bg-neo-cyan px-1.5 py-0.5">
					<UserPlus
						size={10}
						color={colors.inkOnAccent}
						strokeWidth={2.5}
					/>
					<Text className="font-bold text-3xs text-neo-ink uppercase">
						FOLLOW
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

	if (route && route !== "/(tabs)/alerts" && route !== "/notifications") {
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

export default function AlertsScreen() {
	const insets = useSafeAreaInsets();
	const { isWideViewport } = useResponsiveLayout();
	const colors = useThemeColors();
	const user = useAuthStore((state) => state.user);
	const userId = user?.id;
	const listRef = useRef<FlashListRef<NotificationItem>>(null);

	const [activeFilter, setActiveFilter] = useState<AlertFilter>("all");
	const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
	const [alertSearchQuery, setAlertSearchQuery] = useState("");
	const [isPrefsOpen, setIsPrefsOpen] = useState(false);
	const [selectedAlert, setSelectedAlert] = useState<NotificationItem | null>(
		null,
	);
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

	useTabReselect("alerts", () => {
		listRef.current?.scrollToOffset({ offset: 0, animated: true });
		void refetch();
	});

	const markRead = useMarkNotificationRead(userId);
	const markAllRead = useMarkAllNotificationsRead(userId);
	const deleteAlert = useDeleteNotification(userId);

	const alerts = useMemo(
		() =>
			data?.pages
				.flatMap((page) => page)
				.filter((item) => item.type !== "message") ?? [],
		[data],
	);

	const unreadCount = useMemo(
		() => alerts.filter((item) => !item.read_at).length,
		[alerts],
	);

	const moderationCount = useMemo(
		() => alerts.filter((item) => item.type === "moderation").length,
		[alerts],
	);

	const hasUnread = unreadCount > 0;

	const trimmedSearchQuery = alertSearchQuery.trim().toLowerCase();

	const filteredAlerts = useMemo(() => {
		const scoped = (() => {
			switch (activeFilter) {
				case "unread":
					return alerts.filter((item) => !item.read_at);
				case "mentions":
					return alerts.filter(
						(item) =>
							item.type === "mention" || item.type === "reply",
					);
				case "moderation":
					return alerts.filter((item) => item.type === "moderation");
				default:
					return alerts;
			}
		})();

		if (!trimmedSearchQuery) return scoped;
		return scoped.filter((item) => {
			if (item.title.toLowerCase().includes(trimmedSearchQuery)) {
				return true;
			}
			if (item.body?.toLowerCase().includes(trimmedSearchQuery)) {
				return true;
			}
			if (item.type.toLowerCase().includes(trimmedSearchQuery)) {
				return true;
			}
			if (
				item.actor?.username
					?.toLowerCase()
					.includes(trimmedSearchQuery) ||
				item.actor?.display_name
					?.toLowerCase()
					.includes(trimmedSearchQuery)
			) {
				return true;
			}
			return false;
		});
	}, [alerts, activeFilter, trimmedSearchQuery]);

	const handlePressAlert = useCallback(
		(item: NotificationItem) => {
			triggerHaptic();
			if (!item.read_at) {
				markRead.mutate(item.id);
			}

			const route = getItemRoute(item);
			if (route) {
				router.push(route as any);
			} else {
				setSelectedAlert(item);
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
			setSelectedAlert(item);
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
			setSelectedAlert(null);
			setAppealTarget({ actionId, summary });
		},
		[markRead],
	);

	const handlePressActor = useCallback((username?: string | null) => {
		if (!username) return;
		triggerHaptic();
		setSelectedAlert(null);
		router.push(`/u/${username}` as any);
	}, []);

	const handleMarkAllRead = useCallback(() => {
		if (!hasUnread || markAllRead.isPending) return;
		triggerHaptic();
		markAllRead.mutate();
	}, [hasUnread, markAllRead]);

	const handleDeleteAlert = useCallback(
		(alertId: string) => {
			triggerHaptic();
			if (selectedAlert?.id === alertId) {
				setSelectedAlert(null);
			}
			deleteAlert.mutate(alertId, {
				onError: (err: unknown) => {
					const e = err as Error;
					toast.error(e?.message || "Failed to delete alert.");
				},
			});
		},
		[deleteAlert, selectedAlert?.id],
	);

	const handleEndReached = useCallback(() => {
		if (hasNextPage && !isFetchingNextPage) {
			void fetchNextPage();
		}
	}, [hasNextPage, isFetchingNextPage, fetchNextPage]);

	const filterTabs: {
		id: AlertFilter;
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
			label: "MODERATION",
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
			const unreadAccentClass = isDispatch
				? "bg-neo-yellow"
				: item.type === "follow"
					? "bg-neo-cyan"
					: item.type === "comment" || item.type === "reply"
						? "bg-neo-green"
						: "bg-destructive";

			return (
				<FeedColumn>
					<View
						className={
							isWideViewport
								? `mb-3 flex-row items-stretch border-2 border-border ${
										isUnread
											? "bg-surface shadow-neo-xs"
											: "bg-card"
									}`
								: `flex-row items-stretch border-b-2 border-border ${
										isUnread ? "bg-surface" : "bg-card/70"
									}`
						}>
						{!isWideViewport && isUnread ? (
							<View className={`w-1 ${unreadAccentClass}`} />
						) : null}

						<View className="flex-1 flex-row items-start gap-3 px-4 py-3.5">
							{isModeration ? (
								<View
									accessibilityLabel="Moderation alert"
									className="size-10 shrink-0 items-center justify-center border-2 border-border bg-destructive/15">
									<ShieldAlert
										size={18}
										color={colors.destructive}
										strokeWidth={2.4}
									/>
								</View>
							) : isDispatch ? (
								<View
									accessibilityLabel="Official dispatch"
									className="size-10 shrink-0 items-center justify-center border-2 border-border bg-neo-yellow">
									<Radio
										size={18}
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
									onPress={() =>
										handlePressActor(actorUsername)
									}
									className="size-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden border-2 border-border bg-secondary">
									{item.actor?.avatar_url?.startsWith(
										"http",
									) ? (
										<ExpoImage
											source={{
												uri: item.actor.avatar_url,
											}}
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
								<View className="flex-row items-start justify-between gap-2">
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={
											route
												? `Open alert: ${item.title}`
												: `View details: ${item.title}`
										}
										onPress={() => handlePressAlert(item)}
										onLongPress={() =>
											handleOpenDetail(item)
										}
										delayLongPress={300}
										className="min-w-0 flex-1 cursor-pointer active:opacity-80">
										<View className="flex-row items-center gap-2">
											{isUnread ? (
												<View className="size-2 border border-border bg-destructive" />
											) : null}
											<AlertTypeBadge type={item.type} />
											<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
												{formatRelativeTime(
													item.created_at,
												)}
											</Text>
										</View>

										<Text className="mt-1.5 font-bold text-sm leading-snug text-foreground">
											{item.title}
										</Text>

										{item.body ? (
											<Text
												numberOfLines={3}
												className="mt-1 font-mono text-xs leading-5 text-muted-foreground">
												{item.body}
											</Text>
										) : null}
									</Pressable>

									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Delete alert"
										hitSlop={8}
										onPress={() =>
											handleDeleteAlert(item.id)
										}
										className="size-7 shrink-0 cursor-pointer items-center justify-center border border-border bg-card active:bg-destructive-soft">
										<Trash2
											size={12}
											color={colors.destructive}
											strokeWidth={2.4}
										/>
									</Pressable>
								</View>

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
										className={`mt-2.5 min-h-9 cursor-pointer flex-row items-center gap-1.5 self-start border-2 border-border px-3 py-1.5 shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none ${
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
						</View>
					</View>
				</FeedColumn>
			);
		},
		[
			isWideViewport,
			handleDeleteAlert,
			handleOpenAppeal,
			handleOpenDetail,
			handlePressActor,
			handlePressAlert,
			submittedAppealIds,
			colors.destructive,
			colors.inkOnAccent,
			colors.foreground,
			colors.primaryForeground,
		],
	);

	const selectedRoute = selectedAlert ? getItemRoute(selectedAlert) : null;
	const selectedAppealId = selectedAlert
		? getAppealActionId(selectedAlert)
		: null;
	const selectedAppealSubmitted = Boolean(
		selectedAppealId && submittedAppealIds.includes(selectedAppealId),
	);

	const activeFilterShortLabel =
		activeFilter === "unread"
			? "UNREAD"
			: activeFilter === "mentions"
				? "REPLIES"
				: activeFilter === "moderation"
					? "MOD"
					: "ALL";

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<MobileTopBar sector="ALERTS" dotColor="#FF2A00" />

			{isWideViewport ? (
				<View className="border-b border-border/25 bg-background px-6 pt-4 pb-3.5">
					<FeedColumn>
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
									accessibilityLabel="Mark all alerts as read"
									disabled={
										!hasUnread || markAllRead.isPending
									}
									onPress={handleMarkAllRead}
									className={`h-10 cursor-pointer flex-row items-center gap-1.5 border-2 border-border px-3 shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none ${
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
									accessibilityLabel="Alert preferences"
									hitSlop={6}
									onPress={() => {
										triggerHaptic();
										setIsPrefsOpen(true);
									}}
									className="size-10 cursor-pointer items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none">
									<Settings
										size={16}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
								</Pressable>
							</View>
						</View>

						<View className="mt-3 flex-row items-center gap-2">
							<View className="flex-1 flex-row border-2 border-border bg-surface">
								{filterTabs.map((tab, index) => {
									const isActive = activeFilter === tab.id;
									return (
										<Pressable
											key={tab.id}
											accessibilityRole="tab"
											accessibilityState={{
												selected: isActive,
											}}
											onPress={() =>
												setActiveFilter(tab.id)
											}
											className={`min-h-10 flex-1 cursor-pointer flex-row items-center justify-center gap-1 px-1.5 py-2 ${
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
															tab.id ===
																"unread" ||
															tab.id ===
																"moderation"
																? "text-destructive-solid-foreground"
																: isActive
																	? "text-neo-ink"
																	: "text-foreground"
														}`}>
														{tab.count > 99
															? "99+"
															: tab.count}
													</Text>
												</View>
											) : null}
										</Pressable>
									);
								})}
							</View>

							<View className="h-10.5 w-60 flex-row items-center gap-2 border-2 border-border bg-surface px-3 shadow-neo-xs">
								<Search
									size={14}
									color={colors.mutedForeground}
									strokeWidth={2.5}
								/>
								<TextInput
									value={alertSearchQuery}
									onChangeText={setAlertSearchQuery}
									returnKeyType="search"
									accessibilityLabel="Search alerts"
									placeholder="Search alerts..."
									placeholderTextColor={colors.placeholder}
									className="flex-1 font-mono text-xs text-foreground"
								/>
								{alertSearchQuery.length > 0 ? (
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Clear alert search"
										hitSlop={6}
										onPress={() => {
											triggerHaptic();
											setAlertSearchQuery("");
										}}
										className="cursor-pointer border border-border bg-card p-0.5 active:bg-secondary">
										<X
											size={12}
											color={colors.foreground}
											strokeWidth={2.5}
										/>
									</Pressable>
								) : null}
							</View>
						</View>
					</FeedColumn>
				</View>
			) : (
				<View className="border-b-2 border-border bg-background px-4 py-2.5">
					<View className="flex-row items-center gap-2">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Open alert filters"
							onPress={() => {
								triggerHaptic();
								setIsFilterDrawerOpen(true);
							}}
							className="h-11 shrink-0 cursor-pointer flex-row items-center gap-1.5 border-2 border-border bg-surface px-3 shadow-neo-xs active:translate-x-px active:translate-y-px">
							<SlidersHorizontal
								size={15}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
							{unreadCount > 0 ? (
								<View className="size-2 border border-border bg-destructive" />
							) : null}
							<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
								{activeFilterShortLabel}
							</Text>
						</Pressable>

						<View className="h-11 flex-1 flex-row items-center gap-2 border-2 border-border bg-surface px-3 shadow-neo-xs">
							<Search
								size={15}
								color={colors.mutedForeground}
								strokeWidth={2.5}
							/>
							<TextInput
								value={alertSearchQuery}
								onChangeText={setAlertSearchQuery}
								returnKeyType="search"
								accessibilityLabel="Search alerts"
								placeholder="Search alerts..."
								placeholderTextColor={colors.placeholder}
								className="flex-1 font-mono text-xs text-foreground"
							/>
							{alertSearchQuery.length > 0 ? (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Clear alert search"
									hitSlop={6}
									onPress={() => {
										triggerHaptic();
										setAlertSearchQuery("");
									}}
									className="cursor-pointer border border-border bg-card p-1 active:bg-secondary">
									<X
										size={12}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
								</Pressable>
							) : null}
						</View>

						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Mark all alerts as read"
							disabled={!hasUnread || markAllRead.isPending}
							onPress={handleMarkAllRead}
							className={`size-11 shrink-0 items-center justify-center border-2 border-border shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none ${
								hasUnread
									? "bg-neo-green"
									: "bg-surface opacity-50"
							}`}>
							<CheckCheck
								size={16}
								color={
									hasUnread
										? colors.inkOnAccent
										: colors.foreground
								}
								strokeWidth={2.5}
							/>
						</Pressable>
					</View>
				</View>
			)}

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
							Sign in to view your alerts and manage alert
							preferences.
						</Text>
					</View>
				</View>
			) : isLoading ? (
				<View className="flex-1 items-center justify-center">
					<ActivityIndicator size="large" color={colors.foreground} />
					<Text className="mt-3 font-mono text-xs text-muted-foreground">
						Loading alerts...
					</Text>
				</View>
			) : isError ? (
				<View className="flex-1 items-center justify-center px-6">
					<View className="w-full max-w-sm items-center border-2 border-border bg-card p-6 shadow-neo">
						<Text className="text-center font-display text-xl text-foreground uppercase">
							UNABLE TO LOAD
						</Text>
						<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-muted-foreground">
							Could not load your alerts right now.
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
						ref={listRef}
						data={filteredAlerts}
						keyExtractor={(item) => item.id}
						renderItem={renderItem}
						contentContainerStyle={
							filteredAlerts.length === 0
								? {
										paddingTop: isWideViewport ? 48 : 32,
										paddingBottom:
											Math.max(insets.bottom, 10) + 92,
										paddingHorizontal: isWideViewport
											? 24
											: 0,
									}
								: {
										paddingTop: isWideViewport ? 14 : 0,
										paddingBottom:
											Math.max(insets.bottom, 10) + 92,
										paddingHorizontal: isWideViewport
											? 24
											: 0,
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
							<FeedColumn>
								<View
									className={
										isWideViewport ? undefined : "px-4"
									}>
									<View className="items-center border-2 border-border bg-card p-6 shadow-neo-sm">
										<View className="size-12 items-center justify-center border-2 border-border bg-surface">
											<Bell
												size={22}
												color={colors.foreground}
												strokeWidth={2.2}
											/>
										</View>
										<Text className="mt-4 text-center font-display text-xl tracking-tight text-foreground uppercase">
											{trimmedSearchQuery.length > 0
												? "NO MATCHING ALERTS"
												: activeFilter === "unread"
													? "ALL CAUGHT UP"
													: activeFilter ===
														  "mentions"
														? "NO REPLIES OR MENTIONS"
														: activeFilter ===
															  "moderation"
															? "NO MODERATION ALERTS"
															: "NO ALERTS YET"}
										</Text>
										<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-muted-foreground">
											{trimmedSearchQuery.length > 0
												? "Nothing matches your search query."
												: activeFilter !== "all"
													? "Nothing matches this filter right now."
													: "Dispatches, replies, mentions, and moderation notices will appear here."}
										</Text>
										{trimmedSearchQuery.length > 0 ? (
											<NeoButton
												variant="outline"
												size="md"
												className="mt-5 h-11 w-full bg-surface"
												onPress={() =>
													setAlertSearchQuery("")
												}>
												CLEAR SEARCH
											</NeoButton>
										) : activeFilter !== "all" ? (
											<NeoButton
												variant="outline"
												size="md"
												className="mt-5 h-11 w-full bg-surface"
												onPress={() =>
													setActiveFilter("all")
												}>
												SHOW ALL ALERTS
											</NeoButton>
										) : null}
									</View>
								</View>
							</FeedColumn>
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

			<Drawer
				open={isFilterDrawerOpen}
				onOpenChange={setIsFilterDrawerOpen}>
				<Drawer.Content
					side="start"
					size="md"
					className="rounded-none border-e-2 border-border bg-background">
					<Drawer.Header
						title="ALERT FILTERS"
						description="Filter activity and manage delivery."
						className="border-b-2 border-border pb-3"
					/>
					<Drawer.Body className="py-4">
						<Text className="mb-2 font-mono text-2xs tracking-widest text-muted-foreground uppercase">
							FILTER BY
						</Text>
						<View className="mb-5 border-2 border-border bg-surface shadow-neo-xs">
							{filterTabs.map((tab, idx) => {
								const isActive = activeFilter === tab.id;
								return (
									<Pressable
										key={tab.id}
										accessibilityRole="tab"
										accessibilityState={{
											selected: isActive,
										}}
										onPress={() => {
											triggerHaptic();
											setActiveFilter(tab.id);
											setIsFilterDrawerOpen(false);
										}}
										className={`min-h-12 flex-row items-center justify-between px-3.5 py-3 ${
											idx < filterTabs.length - 1
												? "border-b-2 border-border"
												: ""
										} ${
											isActive
												? "bg-primary"
												: "bg-surface active:bg-secondary"
										}`}>
										<View className="flex-row items-center gap-2.5">
											<Text
												className={`font-bold text-xs tracking-wider uppercase ${
													isActive
														? "text-primary-foreground"
														: "text-foreground"
												}`}>
												{tab.label}
											</Text>
											{tab.count !== undefined ? (
												<View
													className={`border border-border px-1.5 py-px ${
														tab.id === "unread" ||
														tab.id === "moderation"
															? "bg-destructive"
															: "bg-neo-green"
													}`}>
													<Text
														className={`font-bold text-3xs tabular-nums ${
															tab.id ===
																"unread" ||
															tab.id ===
																"moderation"
																? "text-destructive-solid-foreground"
																: "text-neo-ink"
														}`}>
														{tab.count > 99
															? "99+"
															: tab.count}
													</Text>
												</View>
											) : null}
										</View>
										{isActive ? (
											<Check
												size={15}
												color={colors.green}
												strokeWidth={2.8}
											/>
										) : null}
									</Pressable>
								);
							})}
						</View>

						<Text className="mb-2 font-mono text-2xs tracking-widest text-muted-foreground uppercase">
							ACTIONS
						</Text>
						<View className="border-2 border-border bg-surface shadow-neo-xs">
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Mark all alerts as read"
								disabled={!hasUnread || markAllRead.isPending}
								onPress={() => {
									handleMarkAllRead();
									setIsFilterDrawerOpen(false);
								}}
								className={`min-h-12 flex-row items-center justify-between border-b-2 border-border px-3.5 py-3 ${
									hasUnread
										? "bg-surface active:bg-secondary"
										: "bg-surface opacity-50"
								}`}>
								<View className="flex-row items-center gap-2.5">
									<CheckCheck
										size={15}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										MARK ALL READ
									</Text>
								</View>
							</Pressable>

							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Alert preferences"
								onPress={() => {
									triggerHaptic();
									setIsFilterDrawerOpen(false);
									setIsPrefsOpen(true);
								}}
								className="min-h-12 flex-row items-center justify-between bg-surface px-3.5 py-3 active:bg-secondary">
								<View className="flex-row items-center gap-2.5">
									<Settings
										size={15}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										ALERT PREFERENCES
									</Text>
								</View>
							</Pressable>
						</View>
					</Drawer.Body>
					<Drawer.Footer className="border-t-2 border-border pt-3">
						<Drawer.Close>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Close alert filters"
								className="h-11 w-full items-center justify-center border-2 border-border bg-primary shadow-neo-xs active:translate-x-px active:translate-y-px">
								<Text className="font-bold text-xs tracking-wider text-primary-foreground uppercase">
									DONE
								</Text>
							</Pressable>
						</Drawer.Close>
					</Drawer.Footer>
				</Drawer.Content>
			</Drawer>

			<MobileSheet
				open={Boolean(selectedAlert)}
				onOpenChange={(open) => {
					if (!open) setSelectedAlert(null);
				}}
				title="ALERT"
				subtitle={
					selectedAlert
						? formatRelativeTime(selectedAlert.created_at)
						: undefined
				}>
				{selectedAlert ? (
					<ScrollView
						showsVerticalScrollIndicator={false}
						contentContainerStyle={{ paddingBottom: 20 }}>
						<View className="mb-3 flex-row items-center justify-between gap-2">
							<AlertTypeBadge type={selectedAlert.type} />
							<Text className="font-mono text-2xs text-muted-foreground">
								{new Date(
									selectedAlert.created_at,
								).toLocaleString()}
							</Text>
						</View>

						<View className="border-2 border-border bg-surface p-4 shadow-neo-xs">
							<Text className="font-bold text-base leading-snug text-foreground">
								{selectedAlert.title}
							</Text>
							{selectedAlert.body ? (
								<Text className="mt-2.5 font-mono text-[13px] leading-6 text-foreground">
									{selectedAlert.body}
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
										setSelectedAlert(null);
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
											selectedAlert,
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
									handleDeleteAlert(selectedAlert.id)
								}>
								DELETE ALERT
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
