import { useAuthStore } from "@auth/store";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { router, useFocusEffect } from "expo-router";
import {
	Bell,
	BellOff,
	CheckCheck,
	MessageCircle,
	Pin,
	Plus,
	Search,
	Settings,
	Trash2,
	X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useDesktopNavStore } from "@/components/layout";
import {
	MobileAlertSheet,
	MobileSheet,
	MobileTopBar,
	NeoButton,
	NetworkErrorCard,
} from "@/components/ui";
import {
	deleteOrLeaveConversation,
	markAllConversationsRead,
	markConversationRead,
	toggleMuteConversation,
	togglePinConversation,
} from "@/features/messages/api";
import { ChatThreadView } from "@/features/messages/components/ChatThreadView";
import { ConversationRow } from "@/features/messages/components/ConversationRow";
import { ConversationSettingsSheet } from "@/features/messages/components/ConversationSettingsSheet";
import { InboxEmptyState } from "@/features/messages/components/InboxEmptyState";
import { InboxSkeleton } from "@/features/messages/components/InboxSkeleton";
import { useConversationsQuery } from "@/features/messages/queries";
import { useMessagesStore } from "@/features/messages/store";
import type { DirectConversationSummary } from "@/features/messages/types";
import { formatConversationTitle } from "@/features/messages/utils";
import { useResponsiveLayout } from "@/lib/responsive";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { useTabReselect } from "@/lib/tab-events";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

type InboxFilter = "all" | "unread" | "groups";

export interface MessagesWorkspaceProps {
	initialConversationId?: string;
	initialJumpTo?: string;
}

export function MessagesWorkspace({
	initialConversationId,
	initialJumpTo,
}: MessagesWorkspaceProps) {
	const insets = useSafeAreaInsets();
	const { isWideViewport, isDesktopWeb } = useResponsiveLayout();
	const isSidebarCollapsed = useDesktopNavStore((s) => s.isCollapsed);
	const colors = useThemeColors();
	const userId = useAuthStore((s) => s.user?.id);
	const listRef = useRef<FlashListRef<DirectConversationSummary>>(null);
	const isRefreshingRef = useRef(false);

	const [activeConversationId, setActiveConversationId] = useState<
		string | null
	>(initialConversationId ?? null);
	const [activeJumpTo, setActiveJumpTo] = useState<string | undefined>(
		initialJumpTo,
	);
	const [prevInitialId, setPrevInitialId] = useState(initialConversationId);
	const [prevInitialJumpTo, setPrevInitialJumpTo] = useState(initialJumpTo);

	if (
		initialConversationId !== prevInitialId ||
		initialJumpTo !== prevInitialJumpTo
	) {
		setPrevInitialId(initialConversationId);
		setPrevInitialJumpTo(initialJumpTo);
		if (initialConversationId) {
			setActiveConversationId(initialConversationId);
			setActiveJumpTo(initialJumpTo);
		}
	}

	const conversations = useMessagesStore((s) => s.conversations);
	const togglePinConversationLocally = useMessagesStore(
		(s) => s.togglePinConversationLocally,
	);
	const toggleMuteConversationLocally = useMessagesStore(
		(s) => s.toggleMuteConversationLocally,
	);
	const markReadLocally = useMessagesStore((s) => s.markReadLocally);
	const markAllReadLocally = useMessagesStore((s) => s.markAllReadLocally);
	const removeConversationLocally = useMessagesStore(
		(s) => s.removeConversationLocally,
	);

	const conversationsQuery = useConversationsQuery(userId);
	const isLoading = conversationsQuery.isPending;
	const error = conversationsQuery.error
		? conversationsQuery.error.message ||
			"Unable to load your conversations. Check your connection."
		: null;

	const [searchQuery, setSearchQuery] = useState("");
	const [activeFilter, setActiveFilter] = useState<InboxFilter>("all");
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [isRetrying, setIsRetrying] = useState(false);
	const [selectedConversationId, setSelectedConversationId] = useState<
		string | null
	>(null);
	const [actionsOpen, setActionsOpen] = useState(false);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);

	const selectedConversation = useMemo(
		() =>
			conversations.find((c) => c.id === selectedConversationId) ?? null,
		[conversations, selectedConversationId],
	);

	const unreadThreadCount = useMemo(
		() => conversations.filter((c) => c.unread_count > 0).length,
		[conversations],
	);

	const groupThreadCount = useMemo(
		() => conversations.filter((c) => c.type === "group").length,
		[conversations],
	);

	const loadInbox = useCallback(async () => {
		if (!userId) return;
		await conversationsQuery.refetch();
	}, [userId, conversationsQuery]);

	const loadInboxRef = useRef(loadInbox);
	useEffect(() => {
		loadInboxRef.current = loadInbox;
	}, [loadInbox]);

	useFocusEffect(
		useCallback(() => {
			if (conversationsQuery.isStale) {
				void loadInboxRef.current();
			}
		}, [conversationsQuery.isStale]),
	);

	useEffect(() => {
		if (!isSupabaseConfigured || !userId) return;

		let isCancelled = false;
		let inboxChannel: ReturnType<typeof supabase.channel> | null = null;

		const setupChannel = async () => {
			const topic = `user:${userId}:inbox`;
			const existing = supabase
				.getChannels()
				.find((c) => c.topic === `realtime:${topic}`);
			if (existing) {
				await supabase.removeChannel(existing);
				if (
					supabase
						.getChannels()
						.some((c) => c.topic === `realtime:${topic}`)
				) {
					existing.teardown();
				}
			}
			if (isCancelled) return;

			inboxChannel = supabase
				.channel(topic)
				.on("broadcast", { event: "new_message" }, () => {
					void loadInboxRef.current();
				})
				.on(
					"postgres_changes",
					{ event: "INSERT", schema: "public", table: "messages" },
					() => {
						void loadInboxRef.current();
					},
				)
				.on(
					"postgres_changes",
					{ event: "UPDATE", schema: "public", table: "messages" },
					() => {
						void loadInboxRef.current();
					},
				)
				.subscribe();
		};

		void setupChannel();

		return () => {
			isCancelled = true;
			if (inboxChannel) {
				void supabase.removeChannel(inboxChannel);
			}
		};
	}, [userId]);

	const handleRefresh = useCallback(async () => {
		if (isRefreshingRef.current || isLoading) return;
		isRefreshingRef.current = true;
		setIsRefreshing(true);
		try {
			await loadInbox();
		} finally {
			isRefreshingRef.current = false;
			setIsRefreshing(false);
		}
	}, [isLoading, loadInbox]);

	useTabReselect("messages", () => {
		listRef.current?.scrollToOffset({ offset: 0, animated: true });
		void handleRefresh();
	});

	const handleRetry = useCallback(async () => {
		setIsRetrying(true);
		try {
			await loadInbox();
		} finally {
			setIsRetrying(false);
		}
	}, [loadInbox]);

	const filteredConversations = useMemo(() => {
		const trimmed = searchQuery.trim().toLowerCase();

		return conversations.filter((conv) => {
			if (activeFilter === "unread" && conv.unread_count <= 0) {
				return false;
			}
			if (activeFilter === "groups" && conv.type !== "group") {
				return false;
			}
			if (!trimmed) return true;

			const title = formatConversationTitle(conv).toLowerCase();
			const username =
				conv.other_participant?.username?.toLowerCase() ?? "";
			const snippet = conv.last_message?.content?.toLowerCase() ?? "";
			return (
				title.includes(trimmed) ||
				username.includes(trimmed) ||
				snippet.includes(trimmed)
			);
		});
	}, [conversations, searchQuery, activeFilter]);

	const handleOpenConversation = useCallback(
		(conversationId: string) => {
			if (isDesktopWeb) {
				setActiveConversationId(conversationId);
				setActiveJumpTo(undefined);
				return;
			}
			router.push(`/messages/${conversationId}` as never);
		},
		[isDesktopWeb],
	);

	const handleOpenNewMessage = useCallback(() => {
		router.push("/messages/new" as never);
	}, []);

	const handleOpenConversationActions = useCallback(
		(conv: DirectConversationSummary) => {
			setSelectedConversationId(conv.id);
			setActionsOpen(true);
		},
		[],
	);

	const handleMarkAsRead = useCallback(async () => {
		if (!selectedConversation || !userId) return;
		if (selectedConversation.unread_count <= 0) {
			setActionsOpen(false);
			return;
		}
		const targetId = selectedConversation.id;
		setActionsOpen(false);
		markReadLocally(targetId);
		try {
			await markConversationRead(targetId, userId);
			toast.success("Marked as read");
		} catch (err: unknown) {
			void loadInbox();
			const e = err as Error;
			toast.error(e?.message || "Failed to mark conversation as read.");
		}
	}, [selectedConversation, userId, markReadLocally, loadInbox]);

	const handleMarkAllAsRead = useCallback(async () => {
		if (!userId || unreadThreadCount <= 0) return;
		markAllReadLocally();
		try {
			await markAllConversationsRead(userId);
			toast.success("All conversations marked as read");
		} catch (err: unknown) {
			void loadInbox();
			const e = err as Error;
			toast.error(e?.message || "Failed to mark all as read.");
		}
	}, [userId, unreadThreadCount, markAllReadLocally, loadInbox]);

	const handleToggleMute = useCallback(async () => {
		if (!selectedConversation || !userId) return;
		const nextMuted = !selectedConversation.is_muted;
		setActionsOpen(false);
		toggleMuteConversationLocally(
			selectedConversation.id,
			nextMuted,
			userId,
		);
		try {
			await toggleMuteConversation(
				selectedConversation.id,
				userId,
				nextMuted,
			);
			toast.success(
				nextMuted ? "Alerts muted for this chat" : "Alerts unmuted",
			);
		} catch (err: unknown) {
			toggleMuteConversationLocally(
				selectedConversation.id,
				!nextMuted,
				userId,
			);
			const e = err as Error;
			toast.error(e?.message || "Failed to update alert mute.");
		}
	}, [selectedConversation, userId, toggleMuteConversationLocally]);

	const handleTogglePin = useCallback(async () => {
		if (!selectedConversation || !userId) return;
		const nextPinned = !selectedConversation.is_pinned;
		setActionsOpen(false);
		togglePinConversationLocally(selectedConversation.id, nextPinned);
		try {
			await togglePinConversation(
				selectedConversation.id,
				userId,
				nextPinned,
			);
			toast.success(
				nextPinned ? "Conversation pinned" : "Conversation unpinned",
			);
		} catch (err: unknown) {
			togglePinConversationLocally(selectedConversation.id, !nextPinned);
			const e = err as Error;
			toast.error(e?.message || "Failed to update pin status.");
		}
	}, [selectedConversation, userId, togglePinConversationLocally]);

	const handleOpenSettings = useCallback(() => {
		setActionsOpen(false);
		setSettingsOpen(true);
	}, []);

	const handleRequestDelete = useCallback(() => {
		setActionsOpen(false);
		setDeleteConfirmOpen(true);
	}, []);

	const handleConfirmDelete = useCallback(async () => {
		if (!selectedConversation || isDeleting) return;
		setIsDeleting(true);
		try {
			await deleteOrLeaveConversation(selectedConversation.id);
			removeConversationLocally(selectedConversation.id);
			if (selectedConversation.id === activeConversationId) {
				setActiveConversationId(null);
				setActiveJumpTo(undefined);
			}
			setDeleteConfirmOpen(false);
			setSelectedConversationId(null);
			toast.success("Conversation deleted");
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to delete conversation.");
		} finally {
			setIsDeleting(false);
		}
	}, [
		selectedConversation,
		activeConversationId,
		isDeleting,
		removeConversationLocally,
	]);

	const renderItem = useCallback(
		({ item }: { item: DirectConversationSummary }) => (
			<ConversationRow
				conversation={item}
				currentUserId={userId ?? ""}
				isSelected={isDesktopWeb && item.id === activeConversationId}
				onPress={handleOpenConversation}
				onLongPress={
					isWideViewport ? undefined : handleOpenConversationActions
				}
				onMenuPress={
					isWideViewport ? handleOpenConversationActions : undefined
				}
			/>
		),
		[
			userId,
			isWideViewport,
			isDesktopWeb,
			activeConversationId,
			handleOpenConversation,
			handleOpenConversationActions,
		],
	);

	const filterTabs: {
		id: InboxFilter;
		label: string;
		count?: number;
	}[] = [
		{ id: "all", label: "ALL" },
		{
			id: "unread",
			label: "UNREAD",
			count: unreadThreadCount > 0 ? unreadThreadCount : undefined,
		},
		{
			id: "groups",
			label: "GROUPS",
			count: groupThreadCount > 0 ? groupThreadCount : undefined,
		},
	];

	const inboxPane = (
		<>
			{isDesktopWeb ? (
				<View className="flex-row items-center justify-between border-b-2 border-border bg-card px-4 py-3.5">
					<View className="flex-row items-center gap-2">
						<View className="size-2.5 border border-border bg-neo-green" />
						<Text className="font-ndot text-lg leading-none tracking-tight text-foreground uppercase">
							MESSAGES
						</Text>
					</View>
					<Text className="font-mono text-2xs text-muted-foreground uppercase tabular-nums">
						{conversations.length}{" "}
						{conversations.length === 1 ? "CHAT" : "CHATS"}
					</Text>
				</View>
			) : (
				<MobileTopBar sector="MESSAGES" dotColor="#00FF66" />
			)}

			<View className="border-b-2 border-border bg-card px-4 pt-3 pb-3">
				<View className="flex-row items-center gap-2.5">
					<View className="h-12 flex-1 flex-row items-center border-2 border-border bg-surface px-3 shadow-neo-xs">
						<Search
							size={16}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
						<TextInput
							value={searchQuery}
							onChangeText={setSearchQuery}
							placeholder="Search chats, people, or messages..."
							placeholderTextColor={colors.placeholder}
							autoCapitalize="none"
							autoCorrect={false}
							className="h-full flex-1 px-2.5 font-mono text-xs text-foreground"
						/>
						{searchQuery ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Clear search"
								onPress={() => setSearchQuery("")}
								hitSlop={10}
								className="size-7 items-center justify-center border border-border bg-card active:bg-secondary">
								<X
									size={13}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
							</Pressable>
						) : null}
					</View>

					<Pressable
						accessibilityRole="button"
						accessibilityLabel="New conversation"
						onPress={handleOpenNewMessage}
						className="size-12 items-center justify-center border-2 border-border bg-neo-green shadow-neo-xs active:translate-x-0.5 active:translate-y-0.5 active:shadow-none">
						<Plus
							size={20}
							color={colors.inkOnAccent}
							strokeWidth={2.6}
						/>
					</Pressable>
				</View>

				{unreadThreadCount > 0 ? (
					<View className="mt-2.5 flex-row items-center justify-between border-2 border-border bg-surface px-3 py-2">
						<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase">
							{unreadThreadCount} UNREAD{" "}
							{unreadThreadCount === 1 ? "THREAD" : "THREADS"}
						</Text>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Mark all conversations as read"
							onPress={() => void handleMarkAllAsRead()}
							className="flex-row items-center gap-1.5 border border-border bg-card px-2.5 py-1 active:bg-secondary">
							<CheckCheck
								size={13}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
							<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
								MARK ALL READ
							</Text>
						</Pressable>
					</View>
				) : null}

				<View className="mt-2.5 flex-row border-2 border-border bg-surface">
					{filterTabs.map((tab, index) => {
						const isActive = activeFilter === tab.id;
						return (
							<Pressable
								key={tab.id}
								accessibilityRole="tab"
								accessibilityState={{ selected: isActive }}
								onPress={() => setActiveFilter(tab.id)}
								className={`min-h-10 flex-1 flex-row items-center justify-center gap-1.5 px-2 py-2 ${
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
										className={`border border-border px-1.5 py-px ${
											tab.id === "unread"
												? "bg-destructive"
												: isActive
													? "bg-neo-green"
													: "bg-secondary"
										}`}>
										<Text
											className={`font-bold text-3xs tabular-nums ${
												tab.id === "unread"
													? "text-primary-foreground"
													: tab.id === "groups" &&
														  isActive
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

			{isLoading && conversations.length === 0 ? (
				<InboxSkeleton count={6} />
			) : error && conversations.length === 0 ? (
				<View className="flex-1 items-center justify-center p-6">
					<NetworkErrorCard
						message={error}
						onRetry={handleRetry}
						isRetrying={isRetrying}
						className="w-full max-w-md"
					/>
				</View>
			) : (
				<FlashList
					ref={listRef}
					data={filteredConversations}
					extraData={isDesktopWeb ? activeConversationId : undefined}
					keyExtractor={(item) => item.id}
					renderItem={renderItem}
					refreshControl={
						<RefreshControl
							refreshing={isRefreshing}
							onRefresh={handleRefresh}
							tintColor={colors.foreground}
						/>
					}
					contentContainerStyle={{
						paddingBottom: isDesktopWeb
							? 16
							: Math.max(insets.bottom, 10) + 92,
					}}
					ListEmptyComponent={
						<InboxEmptyState
							onNewMessage={handleOpenNewMessage}
							hasSearchQuery={searchQuery.trim().length > 0}
							activeFilter={activeFilter}
							onClearFilter={() => {
								setActiveFilter("all");
								setSearchQuery("");
							}}
						/>
					}
				/>
			)}

			<MobileSheet
				open={actionsOpen}
				onOpenChange={setActionsOpen}
				title={
					selectedConversation
						? formatConversationTitle(selectedConversation)
						: "CONVERSATION"
				}
				subtitle={
					selectedConversation?.type === "group"
						? `${selectedConversation.participants.length} members`
						: "Direct conversation"
				}>
				<View className="pb-4">
					<View className="border-2 border-border bg-surface shadow-neo-xs">
						{selectedConversation &&
						selectedConversation.unread_count > 0 ? (
							<Pressable
								accessibilityRole="button"
								onPress={() => void handleMarkAsRead()}
								className="min-h-13 flex-row items-center gap-3.5 border-b-2 border-border px-4 py-3 active:bg-secondary">
								<CheckCheck
									size={18}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
									MARK AS READ
								</Text>
							</Pressable>
						) : null}

						<Pressable
							accessibilityRole="button"
							onPress={() => void handleTogglePin()}
							className="min-h-13 flex-row items-center gap-3.5 border-b-2 border-border px-4 py-3 active:bg-secondary">
							<Pin
								size={18}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								{selectedConversation?.is_pinned
									? "UNPIN CONVERSATION"
									: "PIN CONVERSATION"}
							</Text>
						</Pressable>

						<Pressable
							accessibilityRole="button"
							onPress={() => void handleToggleMute()}
							className="min-h-13 flex-row items-center gap-3.5 border-b-2 border-border px-4 py-3 active:bg-secondary">
							{selectedConversation?.is_muted ? (
								<Bell
									size={18}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
							) : (
								<BellOff
									size={18}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
							)}
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								{selectedConversation?.is_muted
									? "UNMUTE ALERTS"
									: "MUTE ALERTS"}
							</Text>
						</Pressable>

						<Pressable
							accessibilityRole="button"
							onPress={handleOpenSettings}
							className="min-h-13 flex-row items-center gap-3.5 px-4 py-3 active:bg-secondary">
							<Settings
								size={18}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								CONVERSATION SETTINGS
							</Text>
						</Pressable>
					</View>

					<Pressable
						accessibilityRole="button"
						onPress={handleRequestDelete}
						className="mt-3 min-h-13 flex-row items-center gap-3.5 border-2 border-destructive bg-destructive/10 px-4 py-3 active:bg-destructive/20">
						<Trash2 size={18} color="#ff2a00" strokeWidth={2.4} />
						<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
							{selectedConversation?.type === "group"
								? "LEAVE GROUP"
								: "DELETE CONVERSATION"}
						</Text>
					</Pressable>
				</View>
			</MobileSheet>

			<ConversationSettingsSheet
				open={settingsOpen}
				onOpenChange={setSettingsOpen}
				conversation={selectedConversation}
				onJumpToMessage={(messageId) => {
					if (!selectedConversation) return;
					setSettingsOpen(false);
					if (isDesktopWeb) {
						setActiveConversationId(selectedConversation.id);
						setActiveJumpTo(messageId);
						return;
					}
					router.push(
						`/messages/${selectedConversation.id}?jumpTo=${encodeURIComponent(messageId)}` as never,
					);
				}}
			/>

			<MobileAlertSheet
				open={deleteConfirmOpen}
				onOpenChange={setDeleteConfirmOpen}
				type="warning"
				title={
					selectedConversation?.type === "group"
						? "LEAVE GROUP?"
						: "DELETE CONVERSATION?"
				}
				description={
					selectedConversation?.type === "group"
						? "You will be removed from this group conversation."
						: "This will remove the conversation from your inbox."
				}
				actions={[
					{
						label: "Cancel",
						variant: "outline",
						onPress: () => setDeleteConfirmOpen(false),
					},
					{
						label:
							selectedConversation?.type === "group"
								? "Leave"
								: "Delete",
						variant: "destructive",
						loading: isDeleting,
						onPress: handleConfirmDelete,
					},
				]}
			/>
		</>
	);

	if (isDesktopWeb) {
		return (
			<View className="flex-1 flex-row bg-background">
				<ThemedStatusBar />
				<View
					style={{ width: isSidebarCollapsed ? 420 : 340 }}
					className="h-full shrink-0 border-r-2 border-border bg-background">
					{inboxPane}
				</View>
				<View className="min-w-0 flex-1 bg-background">
					{activeConversationId ? (
						<ChatThreadView
							key={activeConversationId}
							conversationId={activeConversationId}
							jumpToMessageId={activeJumpTo}
							embedded
							onLeaveOrDelete={() => {
								setActiveConversationId(null);
								setActiveJumpTo(undefined);
							}}
						/>
					) : (
						<View className="flex-1 items-center justify-center p-8">
							<View className="w-full max-w-md items-center border-2 border-border bg-card p-8 shadow-neo">
								<View className="size-14 items-center justify-center border-2 border-border bg-neo-green shadow-neo-xs">
									<MessageCircle
										size={26}
										color={colors.inkOnAccent}
										strokeWidth={2.4}
									/>
								</View>
								<Text className="mt-5 text-center font-display text-2xl tracking-tight text-foreground uppercase">
									SELECT A CONVERSATION
								</Text>
								<Text className="mt-2 text-center font-mono text-xs leading-relaxed text-muted-foreground">
									Choose a direct chat or group thread from
									the inbox on the left, or start a new
									conversation.
								</Text>
								<NeoButton
									variant="green"
									size="md"
									className="mt-6"
									onPress={handleOpenNewMessage}>
									+ NEW MESSAGE
								</NeoButton>
							</View>
						</View>
					)}
				</View>
			</View>
		);
	}

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			{inboxPane}
		</View>
	);
}
