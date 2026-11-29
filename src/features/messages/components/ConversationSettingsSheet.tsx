import { searchUsers } from "@auth/api";
import { useAuthStore } from "@auth/store";
import type { Profile } from "@auth/types";
import { useQueryClient } from "@tanstack/react-query";
import { Image as ExpoImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import {
	ArrowLeft,
	ArrowUpRight,
	Camera,
	Check,
	Pin,
	Search,
	Trash2,
	UserMinus,
	UserPen,
	UserPlus,
	Users,
	X,
} from "lucide-react-native";
import { useState } from "react";
import {
	ActivityIndicator,
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";

import { MobileAlertSheet, MobileSheet, NeoButton } from "@/components/ui";
import { validateUploadFileSize } from "@/lib/media-validation";
import { toast } from "@/lib/toast";

import {
	addGroupMember,
	deleteGroupConversation,
	removeGroupMember,
	sendSystemMessage,
	setParticipantNickname,
	updateConversationTitle,
	updateGroupAvatar,
} from "../api";
import { useMessagesStore } from "../store";
import type {
	ConversationParticipant,
	DirectConversationSummary,
	Message,
} from "../types";
import { formatConversationTitle } from "../utils";

interface ConversationSettingsSheetProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	conversation: DirectConversationSummary | null;
	pinnedMessages?: Message[];
	onUnpinMessage?: (messageId: string) => void;
	onJumpToMessage?: (messageId: string) => void;
	onBroadcastMessage?: (message: Message) => void;
}

export function ConversationSettingsSheet({
	open,
	onOpenChange,
	conversation,
	pinnedMessages = [],
	onUnpinMessage,
	onJumpToMessage,
	onBroadcastMessage,
}: ConversationSettingsSheetProps) {
	const queryClient = useQueryClient();
	const currentUserId = useAuthStore((s) => s.user?.id);
	const currentProfile = useAuthStore((s) => s.profile);

	const updateParticipantNicknameLocally = useMessagesStore(
		(s) => s.updateParticipantNicknameLocally,
	);
	const updateConversationTitleLocally = useMessagesStore(
		(s) => s.updateConversationTitleLocally,
	);
	const updateConversationAvatarLocally = useMessagesStore(
		(s) => s.updateConversationAvatarLocally,
	);
	const removeConversationLocally = useMessagesStore(
		(s) => s.removeConversationLocally,
	);
	const addParticipantLocally = useMessagesStore(
		(s) => s.addParticipantLocally,
	);
	const removeParticipantLocally = useMessagesStore(
		(s) => s.removeParticipantLocally,
	);
	const receiveRealtimeMessage = useMessagesStore(
		(s) => s.receiveRealtimeMessage,
	);

	const [groupTitleDraft, setGroupTitleDraft] = useState<string | null>(null);
	const [editingParticipant, setEditingParticipant] =
		useState<ConversationParticipant | null>(null);
	const [nicknameInput, setNicknameInput] = useState("");
	const [isAddingMember, setIsAddingMember] = useState(false);
	const [memberQuery, setMemberQuery] = useState("");
	const [searchResults, setSearchResults] = useState<Profile[]>([]);
	const [isSearchingUsers, setIsSearchingUsers] = useState(false);
	const [savingKey, setSavingKey] = useState<string | null>(null);
	const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

	const handleOpenChange = (nextOpen: boolean) => {
		if (!nextOpen) {
			setGroupTitleDraft(null);
			setEditingParticipant(null);
			setNicknameInput("");
			setIsAddingMember(false);
			setMemberQuery("");
			setSearchResults([]);
			setDeleteConfirmOpen(false);
		}
		onOpenChange(nextOpen);
	};

	if (!conversation) return null;

	const isGroup = conversation.type === "group";
	const other = conversation.other_participant;
	const activeParticipants = conversation.participants;
	const canDeleteGroup =
		isGroup &&
		conversation.created_by === currentUserId &&
		activeParticipants.length === 1;
	const displayTitle = formatConversationTitle(conversation);
	const groupTitle = groupTitleDraft ?? conversation.title ?? "";
	const isTitleDirty =
		groupTitleDraft !== null &&
		groupTitleDraft.trim() !== (conversation.title ?? "").trim();
	const actorName =
		currentProfile?.display_name || currentProfile?.username || "Someone";

	const handlePickGroupPhoto = async () => {
		if (!currentUserId || savingKey) return;
		const result = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			allowsEditing: true,
			aspect: [1, 1],
			quality: 0.85,
		});
		if (result.canceled || !result.assets[0]?.uri) return;
		const asset = result.assets[0];
		const validation = validateUploadFileSize(asset.fileSize);
		if (!validation.valid) {
			toast.error(
				validation.error || "File exceeds the 10 MB size limit.",
				"FILE TOO LARGE",
			);
			return;
		}
		setSavingKey("avatar");
		try {
			const { avatarUrl, systemMessage } = await updateGroupAvatar(
				conversation.id,
				currentUserId,
				actorName,
				asset.uri,
				asset.fileSize,
			);
			updateConversationAvatarLocally(conversation.id, avatarUrl);
			if (systemMessage) {
				receiveRealtimeMessage(systemMessage, currentUserId);
				onBroadcastMessage?.(systemMessage);
			}
			toast.success("Group photo updated");
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to update group photo.");
		} finally {
			setSavingKey(null);
		}
	};

	const handleConfirmDeleteGroup = async () => {
		if (!canDeleteGroup || savingKey) return;
		setSavingKey("delete-group");
		try {
			await deleteGroupConversation(conversation.id);
			removeConversationLocally(conversation.id);
			void queryClient.invalidateQueries({
				queryKey: ["conversations"],
			});
			setDeleteConfirmOpen(false);
			handleOpenChange(false);
			toast.success("Group deleted");
			router.replace("/(tabs)/messages" as never);
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to delete group.");
		} finally {
			setSavingKey(null);
		}
	};

	const announceSystemChange = async (text: string) => {
		if (!currentUserId) return;
		try {
			const msg = await sendSystemMessage(
				conversation.id,
				currentUserId,
				text,
			);
			receiveRealtimeMessage(msg, currentUserId);
			onBroadcastMessage?.(msg);
		} catch {
			// System announcement failure should not block the settings update
		}
	};

	const handleSaveGroupTitle = async () => {
		if (savingKey) return;
		setSavingKey("title");
		try {
			const normalized = groupTitle.trim() || null;
			await updateConversationTitle(conversation.id, normalized);
			updateConversationTitleLocally(conversation.id, normalized);
			setGroupTitleDraft(null);
			await announceSystemChange(
				normalized
					? `${actorName} named the group ${normalized}.`
					: `${actorName} cleared the group name.`,
			);
			toast.success("Group name saved");
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to update group title.");
		} finally {
			setSavingKey(null);
		}
	};

	const handleSelectParticipant = (participant: ConversationParticipant) => {
		setEditingParticipant(participant);
		setNicknameInput(participant.nickname ?? "");
	};

	const handleSaveNickname = async (nextValue?: string) => {
		if (!editingParticipant || savingKey) return;
		const targetUserId = editingParticipant.user_id;
		const targetName =
			editingParticipant.profile?.display_name ||
			editingParticipant.profile?.username ||
			"User";
		setSavingKey(targetUserId);
		try {
			const raw = nextValue !== undefined ? nextValue : nicknameInput;
			const normalized = raw.trim() || null;
			await setParticipantNickname(
				conversation.id,
				targetUserId,
				normalized,
			);
			updateParticipantNicknameLocally(
				conversation.id,
				targetUserId,
				normalized,
			);
			setEditingParticipant(null);
			setNicknameInput("");
			await announceSystemChange(
				normalized
					? `${actorName} set ${targetName}'s nickname to ${normalized}.`
					: `${actorName} cleared ${targetName}'s nickname.`,
			);
			toast.success("Nickname updated");
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to update nickname.");
		} finally {
			setSavingKey(null);
		}
	};

	const handleSearchUsers = async (term: string) => {
		setMemberQuery(term);
		const trimmed = term.trim();
		if (!trimmed) {
			setSearchResults([]);
			return;
		}
		setIsSearchingUsers(true);
		try {
			const users = await searchUsers(trimmed);
			const existingIds = new Set(
				conversation.participants.map((p) => p.user_id),
			);
			setSearchResults(users.filter((u) => !existingIds.has(u.id)));
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to search users.");
		} finally {
			setIsSearchingUsers(false);
		}
	};

	const handleAddMember = async (target: Profile) => {
		if (savingKey) return;
		setSavingKey(`add-${target.id}`);
		try {
			const participant = await addGroupMember(
				conversation.id,
				target.id,
			);
			addParticipantLocally(conversation.id, participant);
			setSearchResults((prev) => prev.filter((u) => u.id !== target.id));
			const targetName = target.display_name || target.username || "User";
			await announceSystemChange(
				`${actorName} added ${targetName} to the group.`,
			);
			toast.success(`Added ${targetName}`);
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to add member.");
		} finally {
			setSavingKey(null);
		}
	};

	const handleRemoveMember = async (participant: ConversationParticipant) => {
		if (savingKey) return;
		const targetName =
			participant.profile?.display_name ||
			participant.profile?.username ||
			"User";
		setSavingKey(`remove-${participant.user_id}`);
		try {
			await removeGroupMember(conversation.id, participant.user_id);
			removeParticipantLocally(conversation.id, participant.user_id);
			await announceSystemChange(
				`${actorName} removed ${targetName} from the group.`,
			);
			toast.success(`Removed ${targetName}`);
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to remove member.");
		} finally {
			setSavingKey(null);
		}
	};

	const editingProfileName =
		editingParticipant?.profile?.display_name ||
		editingParticipant?.profile?.username ||
		"User";

	const sheetTitle = editingParticipant
		? "SET NICKNAME"
		: isAddingMember
			? "ADD MEMBERS"
			: isGroup
				? "GROUP SETTINGS"
				: "CHAT SETTINGS";
	const sheetSubtitle = editingParticipant
		? editingProfileName
		: isAddingMember
			? displayTitle
			: isGroup
				? `${activeParticipants.length} members`
				: other?.username
					? `@${other.username}`
					: displayTitle;

	return (
		<>
			<MobileSheet
				open={open}
				onOpenChange={handleOpenChange}
				title={sheetTitle}
				subtitle={sheetSubtitle}
				size="full">
				<KeyboardAvoidingView
					behavior={Platform.OS === "ios" ? "padding" : "height"}
					keyboardVerticalOffset={Platform.OS === "ios" ? 24 : 0}
					className="flex-1">
					{editingParticipant ? (
						<View className="flex-1">
							<Pressable
								accessibilityRole="button"
								onPress={() => {
									setEditingParticipant(null);
									setNicknameInput("");
								}}
								className="mb-4 min-h-11 flex-row items-center gap-2 self-start border-2 border-border bg-surface px-3 py-2 shadow-neo-xs active:bg-secondary">
								<ArrowLeft
									size={15}
									color="#000000"
									strokeWidth={2.5}
								/>
								<Text className="font-bold text-xs text-foreground uppercase">
									BACK TO SETTINGS
								</Text>
							</Pressable>

							<ScrollView
								showsVerticalScrollIndicator={false}
								keyboardShouldPersistTaps="handled"
								contentContainerStyle={{
									paddingTop: 2,
									paddingBottom: 24,
								}}>
								<View className="mb-4 flex-row items-center gap-3.5 border-2 border-border bg-card p-3.5 shadow-neo-sm">
									<View className="size-12 items-center justify-center overflow-hidden border-2 border-border bg-secondary">
										{editingParticipant.profile?.avatar_url?.startsWith(
											"http",
										) ? (
											<ExpoImage
												source={{
													uri: editingParticipant
														.profile.avatar_url,
												}}
												style={{
													width: "100%",
													height: "100%",
												}}
												contentFit="cover"
											/>
										) : (
											<Text className="font-bold text-xs text-foreground">
												{editingProfileName
													.slice(0, 2)
													.toUpperCase()}
											</Text>
										)}
									</View>
									<View className="min-w-0 flex-1">
										<Text
											numberOfLines={1}
											className="font-display text-base text-foreground uppercase">
											{editingProfileName}
										</Text>
										<Text className="mt-0.5 font-mono text-2xs text-muted-foreground">
											{editingParticipant.nickname
												? `Current nickname: ${editingParticipant.nickname}`
												: "No nickname set"}
										</Text>
									</View>
								</View>

								<Text className="mb-1.5 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
									NICKNAME
								</Text>
								<TextInput
									value={nicknameInput}
									onChangeText={setNicknameInput}
									placeholder={`Enter nickname for ${editingProfileName}`}
									placeholderTextColor="rgba(0, 0, 0, 0.45)"
									maxLength={50}
									autoFocus
									className="mb-5 h-12 border-2 border-border bg-surface px-3.5 font-mono text-sm text-foreground"
								/>

								<View className="flex-row gap-2.5">
									{editingParticipant.nickname ? (
										<NeoButton
											variant="outline"
											size="md"
											className="h-12 bg-surface"
											textClassName="text-destructive"
											loading={
												savingKey ===
												editingParticipant.user_id
											}
											onPress={() =>
												void handleSaveNickname("")
											}>
											CLEAR
										</NeoButton>
									) : null}
									<NeoButton
										variant="outline"
										size="md"
										className="h-12 flex-1 bg-surface"
										onPress={() => {
											setEditingParticipant(null);
											setNicknameInput("");
										}}>
										CANCEL
									</NeoButton>
									<NeoButton
										variant="primary"
										size="md"
										className="h-12 flex-1"
										loading={
											savingKey ===
											editingParticipant.user_id
										}
										onPress={() =>
											void handleSaveNickname()
										}>
										SAVE
									</NeoButton>
								</View>
							</ScrollView>
						</View>
					) : isAddingMember ? (
						<View className="flex-1 pb-4">
							<Pressable
								accessibilityRole="button"
								onPress={() => {
									setIsAddingMember(false);
									setMemberQuery("");
									setSearchResults([]);
								}}
								className="mb-4 min-h-11 flex-row items-center gap-2 self-start border-2 border-border bg-surface px-3 py-2 shadow-neo-xs active:bg-secondary">
								<ArrowLeft
									size={15}
									color="#000000"
									strokeWidth={2.5}
								/>
								<Text className="font-bold text-xs text-foreground uppercase">
									BACK TO SETTINGS
								</Text>
							</Pressable>

							<View className="mb-3.5 h-12 flex-row items-center gap-2 border-2 border-border bg-surface px-3 shadow-neo-xs">
								<Search
									size={16}
									color="#000000"
									strokeWidth={2.4}
								/>
								<TextInput
									value={memberQuery}
									onChangeText={(text) =>
										void handleSearchUsers(text)
									}
									placeholder="Search students by name or @handle..."
									placeholderTextColor="rgba(0, 0, 0, 0.45)"
									autoFocus
									autoCapitalize="none"
									autoCorrect={false}
									className="h-full flex-1 font-mono text-xs text-foreground"
								/>
								{memberQuery ? (
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Clear search"
										onPress={() =>
											void handleSearchUsers("")
										}
										hitSlop={10}
										className="size-7 items-center justify-center border border-border bg-card">
										<X
											size={13}
											color="#000000"
											strokeWidth={2.5}
										/>
									</Pressable>
								) : null}
							</View>

							<ScrollView
								showsVerticalScrollIndicator={false}
								keyboardShouldPersistTaps="handled">
								{isSearchingUsers ? (
									<View className="py-8">
										<ActivityIndicator
											size="small"
											color="#000000"
										/>
									</View>
								) : searchResults.length === 0 ? (
									<View className="border-2 border-border bg-card px-4 py-6">
										<Text className="text-center font-mono text-xs text-muted-foreground">
											{memberQuery.trim()
												? "No matching students found."
												: "Search by display name or @handle to add members."}
										</Text>
									</View>
								) : (
									<View className="gap-2.5 pb-6">
										{searchResults.map((user) => {
											const name =
												user.display_name ||
												user.username ||
												"User";
											const isAdding =
												savingKey === `add-${user.id}`;
											return (
												<View
													key={user.id}
													className="flex-row items-center justify-between gap-3 border-2 border-border bg-surface px-3 py-2.5 shadow-neo-xs">
													<View className="min-w-0 flex-1 flex-row items-center gap-3">
														<View className="size-10 items-center justify-center overflow-hidden border-2 border-border bg-secondary">
															{user.avatar_url?.startsWith(
																"http",
															) ? (
																<ExpoImage
																	source={{
																		uri: user.avatar_url,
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
																		.slice(
																			0,
																			2,
																		)
																		.toUpperCase()}
																</Text>
															)}
														</View>
														<View className="min-w-0 flex-1">
															<Text
																numberOfLines={
																	1
																}
																className="font-display text-sm text-foreground uppercase">
																{name}
															</Text>
															<Text
																numberOfLines={
																	1
																}
																className="font-mono text-2xs text-muted-foreground">
																@{user.username}
															</Text>
														</View>
													</View>
													<NeoButton
														variant="primary"
														size="sm"
														className="h-10 px-4"
														loading={isAdding}
														onPress={() =>
															void handleAddMember(
																user,
															)
														}>
														ADD
													</NeoButton>
												</View>
											);
										})}
									</View>
								)}
							</ScrollView>
						</View>
					) : (
						<ScrollView
							showsVerticalScrollIndicator={false}
							keyboardShouldPersistTaps="handled"
							contentContainerStyle={{ paddingBottom: 28 }}>
							{isGroup ? (
								<View className="mb-5 border-2 border-border bg-card p-4 shadow-neo-xs">
									<View className="flex-row items-center gap-4">
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Change group photo"
											disabled={savingKey === "avatar"}
											onPress={() =>
												void handlePickGroupPhoto()
											}
											className="relative size-16 items-center justify-center overflow-hidden border-2 border-border bg-neo-green shadow-neo-xs active:opacity-80">
											{savingKey === "avatar" ? (
												<ActivityIndicator
													size="small"
													color="#000000"
												/>
											) : conversation.avatar_url?.startsWith(
													"http",
											  ) ? (
												<ExpoImage
													source={{
														uri: conversation.avatar_url,
													}}
													style={{
														width: "100%",
														height: "100%",
													}}
													contentFit="cover"
												/>
											) : (
												<Users
													size={26}
													color="#000000"
													strokeWidth={2.4}
												/>
											)}
											<View className="absolute right-0 bottom-0 border-t-2 border-l-2 border-border bg-surface p-1">
												<Camera
													size={11}
													color="#000000"
													strokeWidth={2.6}
												/>
											</View>
										</Pressable>

										<View className="min-w-0 flex-1">
											<Text
												numberOfLines={1}
												className="font-display text-lg text-foreground uppercase">
												{displayTitle}
											</Text>
											<Text className="mt-0.5 font-mono text-2xs text-muted-foreground">
												Tap photo to update group image
											</Text>
										</View>
									</View>

									<View className="mt-4 border-t-2 border-border pt-3.5">
										<Text className="mb-1.5 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
											GROUP NAME
										</Text>
										<View className="flex-row items-center gap-2">
											<TextInput
												value={groupTitle}
												onChangeText={
													setGroupTitleDraft
												}
												placeholder="Enter group name..."
												placeholderTextColor="rgba(0, 0, 0, 0.45)"
												maxLength={80}
												className="h-11 flex-1 border-2 border-border bg-surface px-3 font-mono text-xs text-foreground"
											/>
											<NeoButton
												variant="primary"
												size="md"
												className="h-11 px-4"
												disabled={!isTitleDirty}
												loading={savingKey === "title"}
												onPress={() =>
													void handleSaveGroupTitle()
												}
												startContent={
													<Check
														size={15}
														color="#faf9f5"
														strokeWidth={2.6}
													/>
												}>
												SAVE
											</NeoButton>
										</View>
									</View>
								</View>
							) : other ? (
								<View className="mb-5 flex-row items-center justify-between gap-3 border-2 border-border bg-card p-4 shadow-neo-xs">
									<View className="min-w-0 flex-1 flex-row items-center gap-3.5">
										<View className="size-13 items-center justify-center overflow-hidden border-2 border-border bg-secondary">
											{other.avatar_url?.startsWith(
												"http",
											) ? (
												<ExpoImage
													source={{
														uri: other.avatar_url,
													}}
													style={{
														width: "100%",
														height: "100%",
													}}
													contentFit="cover"
												/>
											) : (
												<Text className="font-bold text-sm text-foreground">
													{displayTitle
														.slice(0, 2)
														.toUpperCase()}
												</Text>
											)}
										</View>
										<View className="min-w-0 flex-1">
											<Text
												numberOfLines={1}
												className="font-display text-base text-foreground uppercase">
												{displayTitle}
											</Text>
											{other.username ? (
												<Text
													numberOfLines={1}
													className="mt-0.5 font-mono text-2xs text-muted-foreground">
													@{other.username}
												</Text>
											) : null}
										</View>
									</View>

									{other.username ? (
										<Pressable
											accessibilityRole="button"
											accessibilityLabel={`View ${displayTitle}'s profile`}
											onPress={() => {
												handleOpenChange(false);
												router.push(
													`/u/${other.username}` as never,
												);
											}}
											className="min-h-10 flex-row items-center gap-1 border-2 border-border bg-surface px-3 py-2 shadow-neo-xs active:bg-secondary">
											<Text className="font-bold text-2xs text-foreground uppercase">
												PROFILE
											</Text>
											<ArrowUpRight
												size={13}
												color="#000000"
												strokeWidth={2.5}
											/>
										</Pressable>
									) : null}
								</View>
							) : null}

							<View className="mb-5">
								<View className="mb-2.5 flex-row items-center justify-between">
									<View className="flex-row items-center gap-1.5">
										{isGroup ? (
											<Users
												size={14}
												color="#000000"
												strokeWidth={2.5}
											/>
										) : (
											<UserPen
												size={14}
												color="#000000"
												strokeWidth={2.5}
											/>
										)}
										<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
											{isGroup
												? `MEMBERS & NICKNAMES (${activeParticipants.length})`
												: "NICKNAMES"}
										</Text>
									</View>

									{isGroup ? (
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Add members"
											onPress={() =>
												setIsAddingMember(true)
											}
											className="min-h-9 flex-row items-center gap-1.5 border-2 border-border bg-neo-green px-3 py-1.5 shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none">
											<UserPlus
												size={13}
												color="#000000"
												strokeWidth={2.5}
											/>
											<Text className="font-bold text-2xs text-foreground uppercase">
												ADD
											</Text>
										</Pressable>
									) : null}
								</View>

								<View className="border-2 border-border bg-surface shadow-neo-xs">
									{activeParticipants.map(
										(participant, index) => {
											const profileName =
												participant.profile
													?.display_name ||
												participant.profile?.username ||
												"User";
											const hasNickname = Boolean(
												participant.nickname?.trim(),
											);
											const isSelf =
												participant.user_id ===
												currentUserId;
											const isRemoving =
												savingKey ===
												`remove-${participant.user_id}`;

											return (
												<View
													key={participant.user_id}
													className={`flex-row items-center gap-3 px-3.5 py-3 ${
														index <
														activeParticipants.length -
															1
															? "border-b-2 border-border"
															: ""
													}`}>
													<Pressable
														accessibilityRole="button"
														accessibilityLabel={`Set nickname for ${profileName}`}
														onPress={() =>
															handleSelectParticipant(
																participant,
															)
														}
														className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-75">
														<View className="size-10 shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-secondary">
															{participant.profile?.avatar_url?.startsWith(
																"http",
															) ? (
																<ExpoImage
																	source={{
																		uri: participant
																			.profile
																			.avatar_url,
																	}}
																	style={{
																		width: "100%",
																		height: "100%",
																	}}
																	contentFit="cover"
																/>
															) : (
																<Text className="font-bold text-xs text-foreground">
																	{profileName
																		.slice(
																			0,
																			2,
																		)
																		.toUpperCase()}
																</Text>
															)}
														</View>

														<View className="min-w-0 flex-1">
															<Text
																numberOfLines={
																	1
																}
																className="font-display text-sm text-foreground uppercase">
																{hasNickname
																	? participant.nickname
																	: profileName}
																{isSelf
																	? " (YOU)"
																	: ""}
															</Text>
															<Text
																numberOfLines={
																	1
																}
																className="mt-0.5 font-mono text-2xs text-muted-foreground">
																{hasNickname
																	? `${profileName} · Tap to edit`
																	: participant
																				.profile
																				?.username
																		? `@${participant.profile.username} · Set nickname`
																		: "Tap to set nickname"}
															</Text>
														</View>
													</Pressable>

													<View className="flex-row items-center gap-1.5">
														<Pressable
															accessibilityRole="button"
															accessibilityLabel={`Edit nickname for ${profileName}`}
															onPress={() =>
																handleSelectParticipant(
																	participant,
																)
															}
															hitSlop={4}
															className="size-9 items-center justify-center border-2 border-border bg-card active:bg-secondary">
															<UserPen
																size={14}
																color="#000000"
																strokeWidth={
																	2.3
																}
															/>
														</Pressable>

														{isGroup && !isSelf ? (
															<Pressable
																accessibilityRole="button"
																accessibilityLabel={`Remove ${profileName} from group`}
																disabled={
																	isRemoving
																}
																onPress={() =>
																	void handleRemoveMember(
																		participant,
																	)
																}
																hitSlop={4}
																className="size-9 items-center justify-center border-2 border-destructive bg-destructive/10 active:bg-destructive/20">
																{isRemoving ? (
																	<ActivityIndicator
																		size="small"
																		color="#ff2a00"
																	/>
																) : (
																	<UserMinus
																		size={
																			14
																		}
																		color="#ff2a00"
																		strokeWidth={
																			2.4
																		}
																	/>
																)}
															</Pressable>
														) : null}
													</View>
												</View>
											);
										},
									)}
								</View>
							</View>

							<View className="mb-5">
								<View className="mb-2.5 flex-row items-center gap-1.5">
									<Pin
										size={14}
										color="#000000"
										strokeWidth={2.5}
									/>
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										PINNED MESSAGES ({pinnedMessages.length}
										)
									</Text>
								</View>

								{pinnedMessages.length === 0 ? (
									<View className="border-2 border-border bg-card px-4 py-3.5">
										<Text className="font-mono text-xs text-muted-foreground">
											No pinned messages yet. Long-press
											any message in chat to pin it.
										</Text>
									</View>
								) : (
									<View className="border-2 border-border bg-surface shadow-neo-xs">
										{pinnedMessages.map((msg, index) => (
											<View
												key={msg.id}
												className={`flex-row items-center justify-between gap-2.5 px-3.5 py-3 ${
													index <
													pinnedMessages.length - 1
														? "border-b-2 border-border"
														: ""
												}`}>
												<Pressable
													accessibilityRole="button"
													accessibilityLabel="Jump to pinned message"
													className="min-w-0 flex-1 active:opacity-75"
													onPress={() => {
														onJumpToMessage?.(
															msg.id,
														);
														handleOpenChange(false);
													}}>
													<Text
														numberOfLines={2}
														className="font-mono text-xs leading-relaxed text-foreground">
														{msg.content ||
															(msg.media_urls
																.length > 0
																? "Media attachment"
																: "Shared post")}
													</Text>
												</Pressable>
												{onUnpinMessage ? (
													<Pressable
														accessibilityRole="button"
														accessibilityLabel="Unpin message"
														hitSlop={6}
														onPress={() =>
															onUnpinMessage(
																msg.id,
															)
														}
														className="size-9 items-center justify-center border-2 border-border bg-card active:bg-secondary">
														<Trash2
															size={14}
															color="#ff2a00"
															strokeWidth={2.3}
														/>
													</Pressable>
												) : null}
											</View>
										))}
									</View>
								)}
							</View>

							{canDeleteGroup ? (
								<View className="border-t-2 border-border pt-4">
									<Text className="mb-2 font-bold text-2xs tracking-wider text-destructive uppercase">
										DANGER ZONE
									</Text>
									<NeoButton
										variant="destructive"
										size="md"
										className="h-12 w-full"
										loading={savingKey === "delete-group"}
										onPress={() =>
											setDeleteConfirmOpen(true)
										}
										startContent={
											<Trash2
												size={16}
												color="#faf9f5"
												strokeWidth={2.4}
											/>
										}>
										DELETE GROUP PERMANENTLY
									</NeoButton>
								</View>
							) : null}
						</ScrollView>
					)}
				</KeyboardAvoidingView>
			</MobileSheet>

			<MobileAlertSheet
				open={deleteConfirmOpen}
				onOpenChange={setDeleteConfirmOpen}
				type="warning"
				title="DELETE GROUP?"
				description="You are the last member in this group. Deleting it will permanently remove the conversation and all its messages."
				actions={[
					{
						label: "Cancel",
						variant: "outline",
						onPress: () => setDeleteConfirmOpen(false),
					},
					{
						label: "Delete Group",
						variant: "destructive",
						loading: savingKey === "delete-group",
						onPress: () => void handleConfirmDeleteGroup(),
					},
				]}
			/>
		</>
	);
}
