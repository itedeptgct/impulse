import { searchUsers } from "@auth/api";
import { useAuthStore } from "@auth/store";
import type { Profile } from "@auth/types";
import { FlashList } from "@shopify/flash-list";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	Check,
	ChevronRight,
	MessageSquare,
	Search,
	Users,
	X,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { KeyboardAvoidingContainer, NeoButton } from "@/components/ui";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import {
	createGroupConversation,
	getOrCreateDirectConversation,
} from "@/features/messages/api";
import { canCreateGroupChat } from "@/features/messages/utils";
import { ActiveDot } from "@/features/presence";
import { useKeyboardState } from "@/lib/keyboard";
import { ThemedStatusBar, useThemeColors } from "@/theme";

type ComposeMode = "direct" | "group";

export default function NewConversationModal() {
	const insets = useSafeAreaInsets();
	const { isVisible: isKeyboardVisible } = useKeyboardState();
	const colors = useThemeColors();
	const currentUserId = useAuthStore((s) => s.user?.id);

	const [mode, setMode] = useState<ComposeMode>("direct");
	const [groupTitle, setGroupTitle] = useState("");
	const [selectedUsers, setSelectedUsers] = useState<Profile[]>([]);
	const [query, setQuery] = useState("");
	const [results, setResults] = useState<Profile[]>([]);
	const [isSearching, setIsSearching] = useState(false);
	const [isCreating, setIsCreating] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const selectedUserIds = selectedUsers.map((u) => u.id);

	const runSearch = useCallback(
		async (term: string) => {
			const trimmed = term.trim();
			if (!trimmed) {
				setResults([]);
				return;
			}
			setIsSearching(true);
			setError(null);
			try {
				const users = await searchUsers(trimmed);
				setResults(users.filter((u) => u.id !== currentUserId));
			} catch (err: unknown) {
				const e = err as Error;
				setError(e?.message || "Failed to search users.");
			} finally {
				setIsSearching(false);
			}
		},
		[currentUserId],
	);

	useEffect(() => {
		const timer = setTimeout(() => {
			void runSearch(query);
		}, 250);
		return () => clearTimeout(timer);
	}, [query, runSearch]);

	const handleSelectDirect = async (targetUserId: string) => {
		if (isCreating) return;
		setIsCreating(true);
		setError(null);
		try {
			const convId = await getOrCreateDirectConversation(targetUserId);
			router.replace(`/messages/${convId}` as never);
		} catch (err: unknown) {
			const e = err as Error;
			setError(e?.message || "Could not start conversation.");
			setIsCreating(false);
		}
	};

	const toggleGroupMember = (user: Profile) => {
		setSelectedUsers((prev) =>
			prev.some((u) => u.id === user.id)
				? prev.filter((u) => u.id !== user.id)
				: [...prev, user],
		);
	};

	const handleCreateGroup = async () => {
		if (isCreating || !canCreateGroupChat(groupTitle, selectedUserIds)) {
			return;
		}
		setIsCreating(true);
		setError(null);
		try {
			const convId = await createGroupConversation(
				groupTitle.trim(),
				selectedUserIds,
			);
			router.replace(`/messages/${convId}` as never);
		} catch (err: unknown) {
			const e = err as Error;
			setError(e?.message || "Could not create group chat.");
			setIsCreating(false);
		}
	};

	const canSubmitGroup = canCreateGroupChat(groupTitle, selectedUserIds);

	return (
		<KeyboardAvoidingContainer className="flex-1 bg-background">
			<ThemedStatusBar />

			<View
				style={{ paddingTop: Math.max(insets.top, 10) + 4 }}
				className="flex-row items-center justify-between border-b-2 border-border bg-card px-4 pb-3">
				<View>
					<Text className="font-display text-2xl leading-none tracking-tight text-foreground uppercase">
						NEW MESSAGE
					</Text>
					<Text className="mt-1 font-mono text-2xs text-muted-foreground">
						{mode === "direct"
							? "Start a 1-on-1 conversation"
							: "Create a group chat with members"}
					</Text>
				</View>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Close new message screen"
					onPress={() => router.back()}
					hitSlop={6}
					className="size-11 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none">
					<X size={19} color={colors.foreground} strokeWidth={2.5} />
				</Pressable>
			</View>

			<View className="border-b-2 border-border bg-card px-4 py-3.5">
				<View className="mb-3 flex-row border-2 border-border bg-surface">
					<Pressable
						accessibilityRole="tab"
						accessibilityState={{ selected: mode === "direct" }}
						onPress={() => {
							setMode("direct");
							setError(null);
						}}
						className={`min-h-11 flex-1 flex-row items-center justify-center gap-1.5 border-r-2 border-border py-2 ${
							mode === "direct" ? "bg-primary" : "bg-surface"
						}`}>
						<MessageSquare
							size={14}
							color={
								mode === "direct"
									? colors.primaryForeground
									: colors.foreground
							}
							strokeWidth={2.4}
						/>
						<Text
							className={`font-bold text-xs tracking-wider uppercase ${
								mode === "direct"
									? "text-primary-foreground"
									: "text-foreground"
							}`}>
							DIRECT
						</Text>
					</Pressable>

					<Pressable
						accessibilityRole="tab"
						accessibilityState={{ selected: mode === "group" }}
						onPress={() => {
							setMode("group");
							setError(null);
						}}
						className={`min-h-11 flex-1 flex-row items-center justify-center gap-1.5 py-2 ${
							mode === "group" ? "bg-neo-green" : "bg-surface"
						}`}>
						<Users
							size={15}
							color={
								mode === "group"
									? colors.inkOnAccent
									: colors.foreground
							}
							strokeWidth={2.4}
						/>
						<Text
							className={`font-bold text-xs tracking-wider uppercase ${
								mode === "group"
									? "text-neo-ink"
									: "text-foreground"
							}`}>
							GROUP CHAT
						</Text>
					</Pressable>
				</View>

				{mode === "group" ? (
					<View className="mb-3">
						<TextInput
							value={groupTitle}
							onChangeText={setGroupTitle}
							placeholder="Group name (e.g. OS Project Team)"
							placeholderTextColor={colors.placeholder}
							maxLength={60}
							className="h-11 border-2 border-border bg-surface px-3 font-mono text-xs text-foreground"
						/>
						<View className="mt-1.5 flex-row items-center justify-between">
							<Text className="font-mono text-2xs text-muted-foreground uppercase">
								MEMBERS SELECTED
							</Text>
							<Text
								className={`font-bold text-2xs uppercase tabular-nums ${
									selectedUsers.length >= 2
										? "text-neo-green-dark"
										: "text-muted-foreground"
								}`}>
								{selectedUsers.length} SELECTED (MIN 2)
							</Text>
						</View>

						{selectedUsers.length > 0 ? (
							<ScrollView
								horizontal
								showsHorizontalScrollIndicator={false}
								className="mt-2.5"
								contentContainerStyle={{ gap: 8 }}>
								{selectedUsers.map((user) => {
									const label =
										user.display_name ||
										user.username ||
										"User";
									return (
										<Pressable
											key={user.id}
											accessibilityRole="button"
											accessibilityLabel={`Remove ${label}`}
											onPress={() =>
												toggleGroupMember(user)
											}
											className="flex-row items-center gap-1.5 border-2 border-border bg-neo-green px-2.5 py-1.5">
											<Text className="font-bold text-2xs text-neo-ink">
												{label}
											</Text>
											<X
												size={12}
												color={colors.inkOnAccent}
												strokeWidth={2.8}
											/>
										</Pressable>
									);
								})}
							</ScrollView>
						) : null}
					</View>
				) : null}

				<View className="h-12 flex-row items-center border-2 border-border bg-surface px-3 shadow-neo-xs">
					<Search
						size={16}
						color={colors.foreground}
						strokeWidth={2.4}
					/>
					<TextInput
						value={query}
						onChangeText={setQuery}
						placeholder="Search people by name or @handle..."
						placeholderTextColor={colors.placeholder}
						autoCapitalize="none"
						autoCorrect={false}
						className="h-full flex-1 px-2.5 font-mono text-xs text-foreground"
					/>
					{query ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Clear search"
							onPress={() => setQuery("")}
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

				{error ? (
					<Text className="mt-2 font-bold text-xs text-destructive">
						{error}
					</Text>
				) : null}
			</View>

			{isSearching ? (
				<View className="flex-1 items-center justify-center">
					<ActivityIndicator size="large" color={colors.foreground} />
				</View>
			) : (
				<View className="flex-1">
					<FlashList
						data={results}
						keyExtractor={(item) => item.id}
						keyboardShouldPersistTaps="handled"
						contentContainerStyle={{
							paddingHorizontal: 16,
							paddingTop: 12,
							paddingBottom: insets.bottom + 88,
						}}
						ListEmptyComponent={
							<View className="flex-1 items-center justify-center px-6 py-12">
								<View className="border-2 border-border bg-card px-5 py-4 shadow-neo-xs">
									<Text className="text-center font-bold text-xs tracking-wider text-foreground uppercase">
										{query.trim()
											? `NO PEOPLE MATCHING "${query.trim()}"`
											: "FIND PEOPLE"}
									</Text>
									<Text className="mt-1 text-center font-mono text-2xs text-muted-foreground">
										{query.trim()
											? "Check the spelling or try their @handle."
											: "Type a display name or @handle above."}
									</Text>
								</View>
							</View>
						}
						renderItem={({ item }) => {
							const isSelected = selectedUserIds.includes(
								item.id,
							);
							const name =
								item.display_name || item.username || "User";
							return (
								<Pressable
									disabled={isCreating}
									accessibilityRole="button"
									accessibilityLabel={
										mode === "direct"
											? `Message ${name}`
											: `${isSelected ? "Deselect" : "Select"} ${name}`
									}
									onPress={() =>
										mode === "direct"
											? handleSelectDirect(item.id)
											: toggleGroupMember(item)
									}
									className={`mb-2.5 flex-row items-center justify-between border-2 border-border p-3 shadow-neo-xs active:bg-secondary ${
										isSelected
											? "bg-neo-green/25"
											: "bg-surface"
									}`}>
									<View className="flex-1 flex-row items-center gap-3">
										<View className="relative">
											<View className="size-11 items-center justify-center overflow-hidden border-2 border-border bg-secondary">
												{item.avatar_url?.startsWith(
													"http",
												) ? (
													<ExpoImage
														source={{
															uri: item.avatar_url,
														}}
														style={{
															width: "100%",
															height: "100%",
														}}
														contentFit="cover"
													/>
												) : (
													<Text className="font-bold text-xs text-foreground">
														{name
															.slice(0, 2)
															.toUpperCase()}
													</Text>
												)}
											</View>
											<ActiveDot
												userId={item.id}
												targetShowActiveStatus={
													item.show_active_status
												}
												className="absolute -right-0.5 -bottom-0.5"
											/>
										</View>

										<View className="min-w-0 flex-1">
											<Text
												numberOfLines={1}
												className="font-display text-sm tracking-tight text-foreground uppercase">
												{name}
											</Text>
											<Text
												numberOfLines={1}
												className="font-mono text-2xs text-muted-foreground">
												@{item.username}
											</Text>
										</View>
									</View>

									<View className="ml-2 flex-row items-center gap-2">
										{item.guild ? (
											<GuildBadge
												guildId={item.guild}
												size="sm"
											/>
										) : null}
										{mode === "group" ? (
											<View
												className={`size-7 items-center justify-center border-2 border-border ${
													isSelected
														? "bg-neo-green"
														: "bg-card"
												}`}>
												{isSelected ? (
													<Check
														size={15}
														color={
															colors.inkOnAccent
														}
														strokeWidth={3}
													/>
												) : null}
											</View>
										) : (
											<ChevronRight
												size={16}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
										)}
									</View>
								</Pressable>
							);
						}}
					/>
				</View>
			)}

			{mode === "group" ? (
				<View
					style={{
						paddingBottom: isKeyboardVisible
							? 12
							: insets.bottom + 12,
					}}
					className="border-t-2 border-border bg-card px-4 pt-3">
					<NeoButton
						variant="primary"
						size="lg"
						className="h-12 w-full"
						disabled={!canSubmitGroup || isCreating}
						loading={isCreating}
						onPress={handleCreateGroup}>
						{isCreating
							? "CREATING GROUP..."
							: `CREATE GROUP CHAT (${selectedUsers.length})`}
					</NeoButton>
				</View>
			) : null}
		</KeyboardAvoidingContainer>
	);
}
