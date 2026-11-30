import { useAuthStore } from "@auth/store";
import type { UserRole } from "@auth/types";
import { Image as ExpoImage } from "expo-image";
import {
	AlertTriangle,
	Award,
	CheckCircle2,
	Clock,
	GraduationCap,
	Lock,
	Pencil,
	RefreshCw,
	Search,
	Shield,
	ShieldCheck,
	Trash2,
	Unlock,
	User,
	XCircle,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import {
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";

import {
	MobileAlertSheet,
	MobileSheet,
	NeoBadge,
	NeoButton,
	NeoCard,
	NeoInput,
} from "@/components/ui";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";

import {
	useAdminDeleteUser,
	useInfiniteAdminUsers,
	useLiftUserRestriction,
	useRestrictUser,
	useUpdateUserRole,
} from "../hooks/useAdmin";
import type { AdminUserItem, AdminUserStatusFilter } from "../types";
import {
	canRestrictTarget,
	formatRestrictionRemaining,
	isProfileRestricted,
} from "../utils/filters";
import { AdminEditUserModal } from "./AdminEditUserModal";
import { AdminResponsiveGrid } from "./AdminResponsiveGrid";

export interface AdminUserDirectoryProps {
	initialStatusFilter?: AdminUserStatusFilter;
}

const ROLE_TABS = [
	{ key: "all", label: "All Roles" },
	{ key: "admin", label: "Admins" },
	{ key: "mod", label: "Mods" },
	{ key: "house_mod", label: "House Mods" },
	{ key: "user", label: "Users" },
] as const;

const STATUS_TABS: readonly {
	key: AdminUserStatusFilter;
	label: string;
}[] = [
	{ key: "all", label: "All" },
	{ key: "restricted", label: "Restricted" },
];

const RESTRICTION_DURATIONS: readonly {
	value: "24h" | "7d";
	label: string;
	desc: string;
}[] = [
	{
		value: "24h",
		label: "24 Hours",
		desc: "Short cooldown for minor infractions",
	},
	{
		value: "7d",
		label: "7 Days",
		desc: "Extended suspension for repeated violations",
	},
];

const ROLE_OPTIONS: { role: UserRole; label: string; desc: string }[] = [
	{
		role: "user",
		label: "User",
		desc: "Standard student access",
	},
	{
		role: "house_mod",
		label: "House Mod",
		desc: "Moderate own house & post house dispatches",
	},
	{
		role: "mod",
		label: "Mod",
		desc: "Campus-wide moderation & global dispatches",
	},
	{
		role: "admin",
		label: "Admin",
		desc: "Full administrator privileges & verification desk",
	},
];

function getErrorMessage(err: unknown, fallback: string): string {
	if (err instanceof Error && err.message.trim()) {
		return err.message.trim();
	}
	return fallback;
}

export function AdminUserDirectory({
	initialStatusFilter = "all",
}: AdminUserDirectoryProps) {
	const { isDesktopWeb } = useResponsiveLayout();
	const currentUserId = useAuthStore((state) => state.user?.id);
	const currentProfile = useAuthStore((state) => state.profile);
	const isAdmin = currentProfile?.role === "admin";

	const [search, setSearch] = useState("");
	const [roleFilter, setRoleFilter] = useState("all");
	const [statusFilter, setStatusFilter] =
		useState<AdminUserStatusFilter>(initialStatusFilter);
	const [nowMs, setNowMs] = useState(() => Date.now());
	const now = useMemo(() => new Date(nowMs), [nowMs]);

	const caller = useMemo(
		() => ({
			id: currentUserId ?? "",
			role: currentProfile?.role ?? null,
			guild: currentProfile?.guild ?? null,
		}),
		[currentUserId, currentProfile?.role, currentProfile?.guild],
	);

	const usersQuery = useInfiniteAdminUsers(search, roleFilter, statusFilter);
	const users = useMemo(
		() => usersQuery.data?.pages.flat() ?? [],
		[usersQuery.data],
	);

	const updateRoleMutation = useUpdateUserRole();
	const deleteUserMutation = useAdminDeleteUser();
	const restrictUserMutation = useRestrictUser();
	const liftRestrictionMutation = useLiftUserRestriction();

	const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(
		null,
	);
	const [newRole, setNewRole] = useState<UserRole>("user");
	const [isConfirmOpen, setIsConfirmOpen] = useState(false);
	const [roleError, setRoleError] = useState<string | null>(null);

	const [editingUser, setEditingUser] = useState<AdminUserItem | null>(null);
	const [isEditModalOpen, setIsEditModalOpen] = useState(false);

	const [userToDelete, setUserToDelete] = useState<AdminUserItem | null>(
		null,
	);
	const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);

	const [restrictTarget, setRestrictTarget] = useState<AdminUserItem | null>(
		null,
	);
	const [restrictDuration, setRestrictDuration] = useState<"24h" | "7d">(
		"24h",
	);
	const [restrictReason, setRestrictReason] = useState("");
	const [restrictError, setRestrictError] = useState<string | null>(null);

	const [liftTarget, setLiftTarget] = useState<AdminUserItem | null>(null);
	const [liftError, setLiftError] = useState<string | null>(null);

	const handleRefresh = () => {
		setNowMs(Date.now());
		void usersQuery.refetch();
	};

	const handleOpenRoleDialog = (u: AdminUserItem) => {
		setSelectedUser(u);
		setNewRole(u.role);
		setRoleError(null);
		setIsConfirmOpen(true);
	};

	const handleOpenEditModal = (u: AdminUserItem) => {
		setEditingUser(u);
		setIsEditModalOpen(true);
	};

	const handleOpenDeleteModal = (u: AdminUserItem) => {
		setUserToDelete(u);
		setDeleteError(null);
		setIsDeleteConfirmOpen(true);
	};

	const handleOpenRestrictSheet = (u: AdminUserItem) => {
		setRestrictTarget(u);
		setRestrictDuration("24h");
		setRestrictReason("");
		setRestrictError(null);
	};

	const handleCloseRestrictSheet = () => {
		if (restrictUserMutation.isPending) return;
		setRestrictTarget(null);
		setRestrictReason("");
		setRestrictError(null);
	};

	const handleOpenLiftSheet = (u: AdminUserItem) => {
		setLiftTarget(u);
		setLiftError(null);
	};

	const handleConfirmDelete = async () => {
		if (!userToDelete) return;
		try {
			await deleteUserMutation.mutateAsync(userToDelete.id);
			setIsDeleteConfirmOpen(false);
			setUserToDelete(null);
			setDeleteError(null);
		} catch (err: unknown) {
			setDeleteError(
				getErrorMessage(err, "Failed to delete user account."),
			);
		}
	};

	const handleConfirmRestrict = async () => {
		if (!restrictTarget) return;
		const trimmedReason = restrictReason.trim();
		if (!trimmedReason) {
			setRestrictError("A restriction reason is required.");
			return;
		}
		setRestrictError(null);
		try {
			await restrictUserMutation.mutateAsync({
				targetUserId: restrictTarget.id,
				duration: restrictDuration,
				reason: trimmedReason,
				guild: restrictTarget.guild ?? null,
			});
			setNowMs(Date.now());
			toast.success(
				`Restricted @${restrictTarget.username || "student"} for ${
					restrictDuration === "24h" ? "24 hours" : "7 days"
				}.`,
			);
			setRestrictTarget(null);
			setRestrictReason("");
			setRestrictError(null);
		} catch (err: unknown) {
			setRestrictError(
				getErrorMessage(err, "Failed to restrict user account."),
			);
		}
	};

	const handleConfirmLiftRestriction = async () => {
		if (!liftTarget) return;
		setLiftError(null);
		try {
			await liftRestrictionMutation.mutateAsync({
				targetUserId: liftTarget.id,
				guild: liftTarget.guild ?? null,
			});
			setNowMs(Date.now());
			toast.success(
				`Lifted restriction for @${liftTarget.username || "student"}.`,
			);
			setLiftTarget(null);
			setLiftError(null);
		} catch (err: unknown) {
			setLiftError(
				getErrorMessage(err, "Failed to lift user restriction."),
			);
		}
	};

	const isHouseModWithoutGuild =
		newRole === "house_mod" && !selectedUser?.guild;

	const handleConfirmRoleChange = async () => {
		if (!selectedUser) return;

		if (newRole === "house_mod" && !selectedUser.guild) {
			setRoleError(
				"User must be aligned with a House before being assigned as House Mod.",
			);
			return;
		}

		if (newRole === selectedUser.role) {
			setIsConfirmOpen(false);
			setSelectedUser(null);
			return;
		}

		try {
			await updateRoleMutation.mutateAsync({
				userId: selectedUser.id,
				role: newRole,
			});
			setIsConfirmOpen(false);
			setSelectedUser(null);
		} catch (err: unknown) {
			setRoleError(
				getErrorMessage(
					err,
					"Failed to update user role. Please try again.",
				),
			);
		}
	};

	const renderRoleBadge = (role: UserRole) => {
		switch (role) {
			case "admin":
				return (
					<NeoBadge
						variant="primary"
						size="sm"
						startContent={
							<ShieldCheck
								size={10}
								color="#ffffff"
								strokeWidth={2.5}
							/>
						}>
						ADMIN
					</NeoBadge>
				);
			case "mod":
				return (
					<NeoBadge
						variant="primary"
						size="sm"
						className="border-2 border-border bg-[#8b5cf6]"
						startContent={
							<Shield
								size={10}
								color="#ffffff"
								strokeWidth={2.5}
							/>
						}>
						MOD
					</NeoBadge>
				);
			case "house_mod":
				return (
					<NeoBadge
						variant="warning"
						size="sm"
						className="border-2"
						startContent={
							<Award
								size={10}
								color="#000000"
								strokeWidth={2.5}
							/>
						}>
						HOUSE MOD
					</NeoBadge>
				);
			case "user":
			default:
				return (
					<NeoBadge
						variant="default"
						size="sm"
						startContent={
							<GraduationCap
								size={10}
								color="#000000"
								strokeWidth={2.5}
							/>
						}>
						USER
					</NeoBadge>
				);
		}
	};

	return (
		<View className="gap-4">
			<View className="gap-2.5">
				<View
					className={
						isDesktopWeb
							? "flex-row items-center justify-between gap-3"
							: "gap-2.5"
					}>
					<View className={isDesktopWeb ? "w-80 shrink-0" : ""}>
						<NeoInput
							value={search}
							onChangeText={setSearch}
							placeholder="Search students by username or email..."
							startContent={
								<Search
									size={15}
									color="#000000"
									strokeWidth={2.5}
								/>
							}
						/>
					</View>

					<View className="flex-1 flex-row items-center justify-between gap-2">
						<ScrollView
							horizontal
							showsHorizontalScrollIndicator={false}
							contentContainerStyle={{ gap: 6 }}
							className="flex-1">
							{ROLE_TABS.map((tab) => {
								const isActive = roleFilter === tab.key;
								return (
									<NeoButton
										key={tab.key}
										size="sm"
										variant={
											isActive ? "primary" : "outline"
										}
										onPress={() => setRoleFilter(tab.key)}>
										{tab.label}
									</NeoButton>
								);
							})}
						</ScrollView>

						<NeoButton
							size="sm"
							variant="outline"
							className="size-9 px-0"
							accessibilityLabel="Refresh students list"
							onPress={handleRefresh}>
							<RefreshCw
								size={14}
								color={
									usersQuery.isFetching
										? "#ff2a00"
										: "#000000"
								}
								className={
									usersQuery.isFetching ? "animate-spin" : ""
								}
							/>
						</NeoButton>
					</View>
				</View>

				<View className="flex-row items-center gap-2">
					<Text className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
						Status:
					</Text>
					{STATUS_TABS.map((tab) => {
						const isActive = statusFilter === tab.key;
						return (
							<NeoButton
								key={tab.key}
								size="sm"
								variant={isActive ? "primary" : "outline"}
								onPress={() => setStatusFilter(tab.key)}>
								{tab.label}
							</NeoButton>
						);
					})}
				</View>
			</View>

			{usersQuery.isLoading ? (
				<View className="gap-3">
					{[1, 2, 3].map((i) => (
						<View
							key={i}
							className="h-28 animate-pulse rounded-none border-2 border-border bg-card p-4 shadow-neo-sm"
						/>
					))}
				</View>
			) : users.length === 0 ? (
				<NeoCard className="items-center justify-center border-dashed border-border bg-card py-12 text-center">
					<User size={32} color="#000000" strokeWidth={2.5} />
					<Text className="mt-3 font-display text-base tracking-tight text-foreground uppercase">
						No Students Found
					</Text>
					<Text className="mt-1 text-center font-mono text-xs text-muted-foreground">
						{statusFilter === "restricted"
							? "No users currently match this restricted filter."
							: "Try adjusting your search criteria or role filters."}
					</Text>
				</NeoCard>
			) : (
				<View className="gap-3">
					<AdminResponsiveGrid>
						{users.map((u) => {
							const verifStatus =
								u.verification?.status || "none";
							const isCallingAdmin = Boolean(
								currentUserId && u.id === currentUserId,
							);
							const isHausmaster = u.username === "hausmaster";
							const restricted = isProfileRestricted(
								u.restricted_until,
								now,
							);
							const restrictionRemaining = restricted
								? formatRestrictionRemaining(
										u.restricted_until,
										now,
									)
								: "";
							const canRestrict = canRestrictTarget(caller, {
								id: u.id,
								username: u.username,
								role: u.role,
								guild: u.guild,
							});

							return (
								<View
									key={u.id}
									className="min-w-0 justify-between overflow-hidden border-2 border-border bg-card shadow-neo-sm">
									<View>
										{/* Identity Header */}
										<View className="flex-row items-center gap-3 p-4">
											<View className="size-11 shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-primary">
												{u.avatar_url &&
												u.avatar_url.startsWith(
													"http",
												) ? (
													<ExpoImage
														source={{
															uri: u.avatar_url,
														}}
														style={{
															width: "100%",
															height: "100%",
														}}
														contentFit="cover"
													/>
												) : (
													<Text className="font-bold text-xs text-primary-foreground">
														{u.username
															?.slice(0, 2)
															.toUpperCase() ||
															"ST"}
													</Text>
												)}
											</View>

											<View className="min-w-0 flex-1">
												<View className="flex-row items-center justify-between gap-2">
													<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
														<Text
															numberOfLines={1}
															className="min-w-0 shrink font-bold text-sm text-foreground">
															@
															{u.username ||
																"student"}
														</Text>
														{isCallingAdmin ? (
															<View className="border border-border bg-neo-green px-1.5 py-0.5">
																<Text className="font-bold text-3xs leading-none tracking-wider text-foreground uppercase">
																	YOU
																</Text>
															</View>
														) : null}
													</View>
													{renderRoleBadge(u.role)}
												</View>
												<Text
													numberOfLines={1}
													className="mt-0.5 font-mono text-xs text-muted-foreground">
													{u.email}
												</Text>
											</View>
										</View>

										{/* Structured Telemetry Strip */}
										<View className="flex-row border-t-2 border-border bg-surface">
											<View className="flex-1 border-r-2 border-border px-3 py-2">
												<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
													STATUS
												</Text>
												<View className="mt-1 flex-row items-center gap-1">
													{verifStatus ===
													"approved" ? (
														<>
															<CheckCircle2
																size={11}
																color="#008033"
																strokeWidth={
																	2.6
																}
															/>
															<Text className="font-bold text-2xs text-foreground uppercase">
																VERIFIED
															</Text>
														</>
													) : verifStatus ===
													  "rejected" ? (
														<>
															<XCircle
																size={11}
																color="#ff2a00"
																strokeWidth={
																	2.6
																}
															/>
															<Text className="font-bold text-2xs text-destructive uppercase">
																REJECTED
															</Text>
														</>
													) : verifStatus ===
													  "pending" ? (
														<>
															<Clock
																size={11}
																color="#000000"
																strokeWidth={
																	2.6
																}
															/>
															<Text className="font-bold text-2xs text-foreground uppercase">
																PENDING
															</Text>
														</>
													) : (
														<Text className="font-bold text-2xs text-muted-foreground uppercase">
															{isHausmaster
																? "SYSTEM"
																: "NONE"}
														</Text>
													)}
												</View>
											</View>

											<View className="flex-1 border-r-2 border-border px-3 py-2">
												<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
													HOUSE
												</Text>
												<Text
													numberOfLines={1}
													className="mt-1 font-bold text-2xs text-foreground uppercase">
													{u.guild
														? u.guild.replace(
																/_/g,
																" ",
															)
														: "—"}
												</Text>
											</View>

											<View className="w-20 shrink-0 px-3 py-2">
												<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
													KARMA
												</Text>
												<Text className="mt-1 font-bold text-2xs text-foreground tabular-nums">
													{u.karma ?? 0}
												</Text>
											</View>
										</View>

										{/* Restriction Notice Strip */}
										{restricted ? (
											<View className="flex-row items-center gap-1.5 border-t-2 border-border bg-destructive/12 px-3.5 py-1.5">
												<Lock
													size={11}
													color="#ff2a00"
													strokeWidth={2.6}
												/>
												<Text className="font-bold text-2xs tracking-wider text-destructive uppercase">
													{restrictionRemaining
														? `RESTRICTED · ${restrictionRemaining}`
														: "RESTRICTED"}
												</Text>
											</View>
										) : null}
									</View>

									{/* Docked Action Footer */}
									<View className="w-full flex-row flex-wrap items-center gap-1.5 border-t-2 border-border bg-card px-3.5 py-2.5">
										{canRestrict &&
											(restricted ? (
												<NeoButton
													size="sm"
													variant="outline"
													startContent={
														<Unlock
															size={11}
															color="#000000"
															strokeWidth={2.5}
														/>
													}
													onPress={() =>
														handleOpenLiftSheet(u)
													}>
													Lift
												</NeoButton>
											) : (
												<NeoButton
													size="sm"
													variant="outline"
													textClassName="text-destructive"
													startContent={
														<Lock
															size={11}
															color="#ff2a00"
															strokeWidth={2.5}
														/>
													}
													onPress={() =>
														handleOpenRestrictSheet(
															u,
														)
													}>
													Restrict
												</NeoButton>
											))}

										{isAdmin && (
											<>
												{!isHausmaster && (
													<NeoButton
														size="sm"
														variant="outline"
														disabled={
															verifStatus ===
																"pending" ||
															isCallingAdmin
														}
														onPress={() =>
															handleOpenRoleDialog(
																u,
															)
														}>
														Role
													</NeoButton>
												)}

												<NeoButton
													size="sm"
													variant="outline"
													startContent={
														<Pencil
															size={11}
															color="#000000"
															strokeWidth={2.5}
														/>
													}
													onPress={() =>
														handleOpenEditModal(u)
													}>
													Edit
												</NeoButton>

												<NeoButton
													size="sm"
													variant="destructive"
													disabled={
														isCallingAdmin ||
														isHausmaster
													}
													startContent={
														<Trash2
															size={11}
															color={
																isCallingAdmin ||
																isHausmaster
																	? "#767676"
																	: "#ffffff"
															}
															strokeWidth={2.5}
														/>
													}
													textClassName={
														isCallingAdmin ||
														isHausmaster
															? "text-muted-foreground"
															: "font-bold text-primary-foreground"
													}
													onPress={() =>
														handleOpenDeleteModal(u)
													}>
													Delete
												</NeoButton>
											</>
										)}
									</View>
								</View>
							);
						})}
					</AdminResponsiveGrid>

					{usersQuery.hasNextPage ? (
						<NeoButton
							size="md"
							variant="outline"
							className="w-full"
							loading={usersQuery.isFetchingNextPage}
							disabled={usersQuery.isFetchingNextPage}
							onPress={() => void usersQuery.fetchNextPage()}>
							LOAD MORE
						</NeoButton>
					) : null}
				</View>
			)}

			<MobileSheet
				open={Boolean(restrictTarget)}
				onOpenChange={(open) => {
					if (!open) handleCloseRestrictSheet();
				}}
				size="full"
				title="RESTRICT USER"
				subtitle={
					restrictTarget
						? `@${restrictTarget.username || "student"}`
						: undefined
				}>
				<KeyboardAvoidingView
					behavior={Platform.OS === "ios" ? "padding" : undefined}
					className="flex-1">
					<MobileSheet.Body
						keyboardShouldPersistTaps="handled"
						automaticallyAdjustKeyboardInsets
						contentContainerStyle={{ paddingBottom: 16 }}>
						<View className="gap-4 pt-1">
							<View className="gap-2">
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
									RESTRICTION DURATION
								</Text>
								<View className="flex-row gap-2">
									{RESTRICTION_DURATIONS.map((opt) => {
										const isSelected =
											restrictDuration === opt.value;
										return (
											<Pressable
												key={opt.value}
												accessibilityRole="button"
												accessibilityLabel={`Select ${opt.label} restriction`}
												disabled={
													restrictUserMutation.isPending
												}
												onPress={() =>
													setRestrictDuration(
														opt.value,
													)
												}
												className={`flex-1 border-2 p-3 ${
													isSelected
														? "border-destructive bg-destructive/10 shadow-neo-xs"
														: "border-border bg-card"
												}`}>
												<Text className="font-bold text-sm text-foreground">
													{opt.label}
												</Text>
												<Text className="mt-0.5 font-mono text-2xs text-muted-foreground">
													{opt.desc}
												</Text>
											</Pressable>
										);
									})}
								</View>
							</View>

							<View className="bg-card shadow-neo-sm">
								<View className="overflow-hidden border-2 border-border bg-card p-3">
									<Text className="mb-2 font-bold text-xs tracking-wider text-foreground uppercase">
										REASON (REQUIRED)
									</Text>
									<TextInput
										value={restrictReason}
										onChangeText={(text) => {
											setRestrictReason(text);
											if (restrictError) {
												setRestrictError(null);
											}
										}}
										placeholder="Explain why this student's posting privileges are being restricted..."
										placeholderTextColor="rgba(0, 0, 0, 0.45)"
										multiline
										maxLength={500}
										editable={
											!restrictUserMutation.isPending
										}
										accessibilityLabel="Restriction reason"
										style={{
											minHeight: 88,
											textAlignVertical: "top",
										}}
										className="border-2 border-border bg-surface p-3 font-mono text-xs leading-relaxed text-foreground"
									/>
									<Text className="mt-1.5 font-mono text-xs text-muted-foreground">
										Recorded in the moderation audit log and
										shared in the user notification.
									</Text>
								</View>
							</View>

							{restrictError && (
								<View className="flex-row items-center gap-2 border-2 border-destructive bg-destructive/10 p-2.5">
									<AlertTriangle
										size={16}
										color="#ff2a00"
										strokeWidth={2.5}
									/>
									<Text className="flex-1 font-mono text-xs text-destructive">
										{restrictError}
									</Text>
								</View>
							)}
						</View>
					</MobileSheet.Body>

					<MobileSheet.Footer className="pt-3 pb-2">
						<View className="flex-row gap-2">
							<NeoButton
								variant="outline"
								disabled={restrictUserMutation.isPending}
								onPress={handleCloseRestrictSheet}>
								CANCEL
							</NeoButton>
							<NeoButton
								variant="destructive"
								className="flex-1"
								loading={restrictUserMutation.isPending}
								disabled={
									restrictUserMutation.isPending ||
									!restrictReason.trim()
								}
								textClassName="font-bold text-primary-foreground"
								startContent={
									<Lock
										size={14}
										color="#ffffff"
										strokeWidth={2.5}
									/>
								}
								onPress={() => void handleConfirmRestrict()}>
								{restrictDuration === "24h"
									? "RESTRICT 24 HOURS"
									: "RESTRICT 7 DAYS"}
							</NeoButton>
						</View>
					</MobileSheet.Footer>
				</KeyboardAvoidingView>
			</MobileSheet>

			<MobileAlertSheet
				open={Boolean(liftTarget)}
				onOpenChange={(open) => {
					if (!open && !liftRestrictionMutation.isPending) {
						setLiftTarget(null);
						setLiftError(null);
					}
				}}
				title="Lift User Restriction"
				type="info"
				description={`Restore posting privileges for @${liftTarget?.username || "student"}? This action will be recorded in the moderation audit log.`}
				actions={[
					{
						label: liftRestrictionMutation.isPending
							? "Lifting..."
							: "Lift Restriction",
						onPress: handleConfirmLiftRestriction,
						variant: "primary",
						loading: liftRestrictionMutation.isPending,
					},
					{
						label: "Cancel",
						onPress: () => {
							if (liftRestrictionMutation.isPending) return;
							setLiftTarget(null);
							setLiftError(null);
						},
						variant: "outline",
					},
				]}>
				{liftError && (
					<View className="mt-2 flex-row items-center gap-2 border-2 border-destructive bg-destructive/10 p-2.5">
						<AlertTriangle
							size={16}
							color="#ff2a00"
							strokeWidth={2.5}
						/>
						<Text className="flex-1 font-mono text-xs text-destructive">
							{liftError}
						</Text>
					</View>
				)}
			</MobileAlertSheet>

			{isAdmin && (
				<>
					<MobileAlertSheet
						open={isConfirmOpen}
						onOpenChange={(open) => {
							setIsConfirmOpen(open);
							if (!open) {
								setSelectedUser(null);
								setRoleError(null);
							}
						}}
						title="Change User Role"
						type="info"
						description={`Select access level for @${selectedUser?.username || "user"}.`}
						actions={[
							{
								label: updateRoleMutation.isPending
									? "Updating..."
									: "Save Role Change",
								onPress: handleConfirmRoleChange,
								variant: isHouseModWithoutGuild
									? "outline"
									: "primary",
								loading: updateRoleMutation.isPending,
							},
							{
								label: "Cancel",
								onPress: () => {
									setIsConfirmOpen(false);
									setSelectedUser(null);
									setRoleError(null);
								},
								variant: "outline",
							},
						]}>
						<View className="gap-2">
							{ROLE_OPTIONS.map((opt) => {
								const isSelected = newRole === opt.role;
								return (
									<Pressable
										key={opt.role}
										accessibilityRole="button"
										accessibilityLabel={`Select role ${opt.label}`}
										onPress={() => {
											setNewRole(opt.role);
											if (
												opt.role === "house_mod" &&
												!selectedUser?.guild
											) {
												setRoleError(
													"User must be aligned with a House before being assigned as House Mod.",
												);
											} else {
												setRoleError(null);
											}
										}}
										className={`flex-row items-center justify-between border-2 p-3 ${
											isSelected
												? "border-primary bg-primary/10 shadow-neo-xs"
												: "border-border bg-card"
										}`}>
										<View className="flex-1 pr-2">
											<Text className="font-bold text-sm text-foreground">
												{opt.label}
											</Text>
											<Text className="font-mono text-2xs text-muted-foreground">
												{opt.desc}
											</Text>
										</View>
										{isSelected && (
											<CheckCircle2
												size={16}
												color="#000000"
												strokeWidth={2.5}
											/>
										)}
									</Pressable>
								);
							})}

							{(isHouseModWithoutGuild || roleError) && (
								<View className="mt-1 flex-row items-center gap-2 border-2 border-destructive bg-destructive/10 p-2.5">
									<AlertTriangle
										size={16}
										color="#ff2a00"
										strokeWidth={2.5}
									/>
									<Text className="flex-1 font-mono text-xs text-destructive">
										{roleError ||
											"User must be aligned with a House before being assigned as House Mod."}
									</Text>
								</View>
							)}
						</View>
					</MobileAlertSheet>

					<MobileAlertSheet
						open={isDeleteConfirmOpen}
						onOpenChange={(open) => {
							setIsDeleteConfirmOpen(open);
							if (!open) {
								setUserToDelete(null);
								setDeleteError(null);
							}
						}}
						title="Delete User Account"
						type="error"
						description={`Are you sure you want to permanently delete @${userToDelete?.username || "user"}? All associated account credentials and profile records will be removed.`}
						actions={[
							{
								label: deleteUserMutation.isPending
									? "Deleting..."
									: "Permanently Delete",
								onPress: handleConfirmDelete,
								variant: "destructive",
								loading: deleteUserMutation.isPending,
							},
							{
								label: "Cancel",
								onPress: () => {
									setIsDeleteConfirmOpen(false);
									setUserToDelete(null);
									setDeleteError(null);
								},
								variant: "outline",
							},
						]}>
						{deleteError && (
							<View className="mt-2 flex-row items-center gap-2 border-2 border-destructive bg-destructive/10 p-2.5">
								<AlertTriangle
									size={16}
									color="#ff2a00"
									strokeWidth={2.5}
								/>
								<Text className="flex-1 font-mono text-xs text-destructive">
									{deleteError}
								</Text>
							</View>
						)}
					</MobileAlertSheet>

					<AdminEditUserModal
						user={editingUser}
						open={isEditModalOpen}
						onClose={() => {
							setIsEditModalOpen(false);
							setEditingUser(null);
						}}
						onUserUpdated={() => {
							handleRefresh();
						}}
					/>
				</>
			)}
		</View>
	);
}
