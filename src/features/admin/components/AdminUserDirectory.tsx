import { UserRoleBadge } from "@auth/components/UserRoleBadge";
import { useAuthStore } from "@auth/store";
import type { AccountType, UserRole } from "@auth/types";
import { formatFullLegalName } from "@auth/utils/academic";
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
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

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
	useUpdateUserAccountType,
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
		desc: "Standard member access",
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

const ACCOUNT_TYPE_OPTIONS: readonly {
	value: AccountType;
	label: string;
	desc: string;
}[] = [
	{
		value: "student",
		label: "Student",
		desc: "Standard GCT student account",
	},
	{
		value: "instructor",
		label: "Instructor",
		desc: "GCT faculty badge & profile accent",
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
	const updateAccountTypeMutation = useUpdateUserAccountType();
	const deleteUserMutation = useAdminDeleteUser();
	const restrictUserMutation = useRestrictUser();
	const liftRestrictionMutation = useLiftUserRestriction();

	const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(
		null,
	);
	const [newRole, setNewRole] = useState<UserRole>("user");
	const [newAccountType, setNewAccountType] =
		useState<AccountType>("student");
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
		setNewAccountType(
			u.account_type === "instructor" ? "instructor" : "student",
		);
		setRoleError(null);
		setIsConfirmOpen(true);
	};

	const isSavingAccess =
		updateRoleMutation.isPending || updateAccountTypeMutation.isPending;

	const handleCloseRoleSheet = () => {
		if (isSavingAccess) return;
		setIsConfirmOpen(false);
		setSelectedUser(null);
		setRoleError(null);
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

	const selectedVerifStatus = selectedUser?.verification?.status || "none";
	const isSelectedPending = selectedVerifStatus === "pending";
	const isSelectedUnapproved =
		selectedVerifStatus === "pending" || selectedVerifStatus === "rejected";
	const isSelectedSelf = Boolean(
		selectedUser && currentUserId && selectedUser.id === currentUserId,
	);
	const selectedCurrentAccountType: AccountType =
		selectedUser?.account_type === "instructor" ? "instructor" : "student";
	const hasRoleChange = Boolean(
		selectedUser &&
		!isSelectedSelf &&
		!isSelectedPending &&
		newRole !== selectedUser.role,
	);
	const hasAccountTypeChange = Boolean(
		selectedUser &&
		!isSelectedUnapproved &&
		newAccountType !== selectedCurrentAccountType,
	);
	const hasAccessChanges = hasRoleChange || hasAccountTypeChange;

	const isHouseModWithoutGuild =
		hasRoleChange && newRole === "house_mod" && !selectedUser?.guild;

	const handleConfirmRoleChange = async () => {
		if (!selectedUser) return;

		if (hasRoleChange && newRole === "house_mod" && !selectedUser.guild) {
			setRoleError(
				"User must be aligned with a House before being assigned as House Mod.",
			);
			return;
		}

		if (hasAccountTypeChange && isSelectedUnapproved) {
			setRoleError(
				"Unapproved applicants must be verified before switching account type.",
			);
			return;
		}

		if (!hasAccessChanges) {
			setIsConfirmOpen(false);
			setSelectedUser(null);
			return;
		}

		setRoleError(null);
		try {
			if (hasAccountTypeChange) {
				await updateAccountTypeMutation.mutateAsync({
					userId: selectedUser.id,
					accountType: newAccountType,
				});
				setSelectedUser((prev) =>
					prev ? { ...prev, account_type: newAccountType } : null,
				);
			}
			if (hasRoleChange) {
				await updateRoleMutation.mutateAsync({
					userId: selectedUser.id,
					role: newRole,
				});
			}
			toast.success(
				`Updated access settings for @${selectedUser.username || "user"}.`,
			);
			setIsConfirmOpen(false);
			setSelectedUser(null);
		} catch (err: unknown) {
			setRoleError(
				getErrorMessage(
					err,
					"Failed to update user access settings. Please try again.",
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
							<User size={10} color="#000000" strokeWidth={2.5} />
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
							placeholder="Search users by name, username, or email..."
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
							accessibilityLabel="Refresh users list"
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
						No Users Found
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
							const legalName = formatFullLegalName(
								u.first_name,
								u.last_name,
							);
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
												<View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1">
													<View className="max-w-full shrink flex-row items-center gap-1.5">
														<Text
															numberOfLines={1}
															className="shrink font-bold text-sm text-foreground">
															@
															{u.username ||
																"user"}
														</Text>
														{isCallingAdmin ? (
															<View className="border border-border bg-neo-green px-1.5 py-0.5">
																<Text className="font-bold text-3xs leading-none tracking-wider text-foreground uppercase">
																	YOU
																</Text>
															</View>
														) : null}
													</View>
													<View className="flex-row flex-wrap items-center gap-1">
														{renderRoleBadge(
															u.role,
														)}
														{u.account_type ===
														"instructor" ? (
															<UserRoleBadge
																accountType="instructor"
																size="sm"
															/>
														) : null}
													</View>
												</View>
												{legalName ? (
													<Text
														numberOfLines={1}
														className="mt-0.5 font-bold text-xs text-foreground">
														{legalName}
													</Text>
												) : null}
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
														onPress={() =>
															handleOpenRoleDialog(
																u,
															)
														}>
														Access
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
				<MobileSheet.Body
					keyboardShouldPersistTaps="handled"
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
												setRestrictDuration(opt.value)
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
									placeholder="Explain why this user's posting privileges are being restricted..."
									placeholderTextColor="rgba(0, 0, 0, 0.45)"
									multiline
									maxLength={500}
									editable={!restrictUserMutation.isPending}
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
					<MobileSheet
						open={isConfirmOpen}
						onOpenChange={(open) => {
							if (!open) handleCloseRoleSheet();
						}}
						size="full"
						title="ROLE & ACCESS"
						subtitle={
							selectedUser
								? `@${selectedUser.username || "user"}`
								: undefined
						}>
						<MobileSheet.Body
							showsVerticalScrollIndicator={false}
							contentContainerStyle={{ paddingBottom: 16 }}>
							<View className="gap-4 pt-1">
								{/* Account Type Switcher (Student / Instructor) */}
								<View className="gap-2">
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										ACCOUNT TYPE
									</Text>
									<View className="flex-row gap-2">
										{ACCOUNT_TYPE_OPTIONS.map((opt) => {
											const isSelected =
												newAccountType === opt.value;
											const activeCardClass =
												opt.value === "instructor"
													? "border-border bg-neo-yellow shadow-neo-xs"
													: "border-primary bg-primary/10 shadow-neo-xs";
											return (
												<Pressable
													key={opt.value}
													accessibilityRole="button"
													accessibilityLabel={`Set account type ${opt.label}`}
													accessibilityState={{
														selected: isSelected,
														disabled:
															isSelectedUnapproved ||
															isSavingAccess,
													}}
													disabled={
														isSelectedUnapproved ||
														isSavingAccess
													}
													onPress={() => {
														if (
															isSelectedUnapproved
														) {
															return;
														}
														setNewAccountType(
															opt.value,
														);
														setRoleError(null);
													}}
													className={`flex-1 border-2 p-3 ${
														isSelected
															? activeCardClass
															: "border-border bg-card"
													} ${
														isSelectedUnapproved
															? "opacity-50"
															: ""
													}`}>
													<View className="flex-row items-center justify-between gap-1.5">
														<View className="flex-row items-center gap-1.5">
															{opt.value ===
															"instructor" ? (
																<GraduationCap
																	size={14}
																	color="#000000"
																	strokeWidth={
																		2.5
																	}
																/>
															) : (
																<User
																	size={14}
																	color="#000000"
																	strokeWidth={
																		2.5
																	}
																/>
															)}
															<Text className="font-bold text-sm text-foreground">
																{opt.label}
															</Text>
														</View>
														{isSelected ? (
															<CheckCircle2
																size={14}
																color="#000000"
																strokeWidth={
																	2.5
																}
															/>
														) : null}
													</View>
													<Text className="mt-1 font-mono text-2xs text-muted-foreground">
														{opt.desc}
													</Text>
												</Pressable>
											);
										})}
									</View>
									{isSelectedUnapproved ? (
										<Text className="font-mono text-2xs leading-relaxed text-muted-foreground">
											Unapproved applicants (pending or
											rejected) must be verified first
											before switching between Student and
											Instructor.
										</Text>
									) : null}
								</View>

								{/* Staff Role Selector */}
								<View className="gap-2">
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										STAFF ROLE
									</Text>
									{ROLE_OPTIONS.map((opt) => {
										const isSelected = newRole === opt.role;
										const isRoleDisabled =
											isSelectedSelf ||
											isSelectedPending ||
											isSavingAccess;
										return (
											<Pressable
												key={opt.role}
												accessibilityRole="button"
												accessibilityLabel={`Select role ${opt.label}`}
												accessibilityState={{
													selected: isSelected,
													disabled: isRoleDisabled,
												}}
												disabled={isRoleDisabled}
												onPress={() => {
													setNewRole(opt.role);
													if (
														opt.role ===
															"house_mod" &&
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
												} ${
													isSelectedSelf ||
													isSelectedPending
														? "opacity-50"
														: ""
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

									{isSelectedSelf ? (
										<Text className="font-mono text-2xs text-muted-foreground">
											You cannot change your own staff
											role.
										</Text>
									) : isSelectedPending ? (
										<Text className="font-mono text-2xs text-muted-foreground">
											Pending applicants must be verified
											first before changing staff role.
										</Text>
									) : null}
								</View>

								{(isHouseModWithoutGuild || roleError) && (
									<View className="flex-row items-center gap-2 border-2 border-destructive bg-destructive/10 p-2.5">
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
						</MobileSheet.Body>

						<MobileSheet.Footer className="pt-3 pb-2">
							<View className="flex-row gap-2">
								<NeoButton
									variant="outline"
									disabled={isSavingAccess}
									onPress={handleCloseRoleSheet}>
									CANCEL
								</NeoButton>
								<NeoButton
									variant={
										isHouseModWithoutGuild
											? "outline"
											: "primary"
									}
									className="flex-1"
									loading={isSavingAccess}
									disabled={
										!hasAccessChanges ||
										isSavingAccess ||
										isHouseModWithoutGuild
									}
									onPress={() =>
										void handleConfirmRoleChange()
									}>
									{isSavingAccess
										? "UPDATING..."
										: "SAVE CHANGES"}
								</NeoButton>
							</View>
						</MobileSheet.Footer>
					</MobileSheet>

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
