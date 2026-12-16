import { formatFullLegalName } from "@auth/utils/academic";
import * as Haptics from "expo-haptics";
import {
	AlertCircle,
	CheckCircle2,
	CheckSquare,
	Clock,
	Eye,
	GraduationCap,
	RefreshCw,
	Search,
	Shield,
	Square,
	Trash2,
	User,
	XCircle,
} from "lucide-react-native";
import { memo, useMemo, useState } from "react";
import {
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
import { useThemeColors } from "@/theme";

import {
	useAdminBulkDeleteUsers,
	useAdminDeleteUser,
	useApproveVerification,
	useBulkApproveVerifications,
	useBulkRejectVerifications,
	useInfiniteAdminVerifications,
	usePlatformSettings,
	useRejectVerification,
	useRequestUserReverification,
	useUpdateVerificationIntakeMode,
} from "../hooks/useAdmin";
import { useAdminViewMode } from "../hooks/useAdminViewMode";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import type {
	AdminVerificationItem,
	VerificationAccountTypeFilter,
	VerificationFilter,
	VerificationHouseFilter,
	VerificationIntakeMode,
	VerificationSortBy,
} from "../types";
import {
	pruneSelectionIds,
	selectAllIds,
	toggleSelectionId,
} from "../utils/bulk-selection";
import { isProtectedHausmaster } from "../utils/filters";
import {
	DEFAULT_AUTO_REJECT_REASON,
	VERIFICATION_REJECTION_PRESETS,
} from "../utils/verification";
import { AdminBulkBar } from "./AdminBulkBar";
import {
	AdminFilterChipRow,
	type AdminFilterOption,
} from "./AdminFilterChipRow";
import { AdminResponsiveGrid } from "./AdminResponsiveGrid";
import { DocumentInspectorModal } from "./DocumentInspectorModal";

interface AdminVerificationDeskProps {
	adminId: string;
	pendingCount?: number;
}

const ACCOUNT_TYPE_TABS: readonly AdminFilterOption<VerificationAccountTypeFilter>[] =
	[
		{ key: "all", label: "All" },
		{ key: "student", label: "Student" },
		{ key: "instructor", label: "Instructor" },
	];

const HOUSE_OPTIONS: readonly AdminFilterOption<VerificationHouseFilter>[] = [
	{ key: "all", label: "All" },
	{ key: "octagram", label: "Octagram" },
	{ key: "chameleon", label: "Chameleon" },
	{ key: "blue_jays", label: "Blue Jays" },
	{ key: "none", label: "No House" },
];

const SORT_OPTIONS: readonly AdminFilterOption<VerificationSortBy>[] = [
	{ key: "newest", label: "Newest" },
	{ key: "oldest", label: "Oldest" },
];

const INTAKE_MODES: readonly {
	mode: VerificationIntakeMode;
	label: string;
	confirmTitle: string;
	confirmDescription: string;
}[] = [
	{
		mode: "manual",
		label: "MANUAL",
		confirmTitle: "Switch to Manual Review?",
		confirmDescription:
			"New Student and Instructor ID submissions will enter the pending queue and require manual admin approval.",
	},
	{
		mode: "auto_approve",
		label: "AUTO-APPROVE",
		confirmTitle: "Enable Auto-Approve Intake?",
		confirmDescription:
			"New Student ID submissions will be approved automatically. Instructor IDs always wait in manual review.",
	},
	{
		mode: "auto_reject",
		label: "AUTO-REJECT",
		confirmTitle: "Enable Auto-Reject Intake?",
		confirmDescription:
			"All new Student and Instructor ID submissions will be rejected automatically with the reason below.",
	},
];

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

function getErrorMessage(error: unknown, fallback: string): string {
	if (error instanceof Error && error.message.trim()) {
		return error.message.trim();
	}
	return fallback;
}

export const AdminVerificationDesk = memo(function AdminVerificationDesk({
	adminId,
	pendingCount = 0,
}: AdminVerificationDeskProps) {
	const colors = useThemeColors();
	const { isDesktopWeb } = useResponsiveLayout();
	const { viewMode } = useAdminViewMode();
	const [filter, setFilter] = useState<VerificationFilter>("pending");
	const [accountTypeFilter, setAccountTypeFilter] =
		useState<VerificationAccountTypeFilter>("all");
	const [houseFilter, setHouseFilter] =
		useState<VerificationHouseFilter>("all");
	const [sortBy, setSortBy] = useState<VerificationSortBy>("newest");
	const [search, setSearch] = useState("");
	const debouncedSearch = useDebouncedValue(search, 250);
	const [selectedItem, setSelectedItem] =
		useState<AdminVerificationItem | null>(null);
	const [isInspectorOpen, setIsInspectorOpen] = useState(false);

	// Intake mode confirmation sheet state
	const [pendingIntakeMode, setPendingIntakeMode] =
		useState<VerificationIntakeMode | null>(null);
	const [autoRejectReasonInput, setAutoRejectReasonInput] = useState("");
	const [autoRejectReasonError, setAutoRejectReasonError] = useState<
		string | null
	>(null);

	// Bulk selection & sheets state
	const [bulkMode, setBulkMode] = useState(false);
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [bulkApproveOpen, setBulkApproveOpen] = useState(false);
	const [bulkRejectOpen, setBulkRejectOpen] = useState(false);
	const [bulkRejectReason, setBulkRejectReason] = useState("");
	const [bulkRejectError, setBulkRejectError] = useState<string | null>(null);
	const [bulkRejectDeleteAccounts, setBulkRejectDeleteAccounts] =
		useState(false);
	const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

	// Single-item delete account confirmation state
	const [deleteTargetItem, setDeleteTargetItem] =
		useState<AdminVerificationItem | null>(null);
	const [reverifyTargetItem, setReverifyTargetItem] =
		useState<AdminVerificationItem | null>(null);
	const [reverifyReason, setReverifyReason] = useState("");

	const platformSettingsQuery = usePlatformSettings();
	const updateIntakeMutation = useUpdateVerificationIntakeMode();

	const {
		data,
		isLoading,
		refetch,
		isFetching,
		hasNextPage,
		fetchNextPage,
		isFetchingNextPage,
	} = useInfiniteAdminVerifications(
		filter,
		debouncedSearch,
		accountTypeFilter,
		houseFilter,
		sortBy,
	);

	const approveMutation = useApproveVerification();
	const rejectMutation = useRejectVerification();
	const reverifyMutation = useRequestUserReverification();
	const bulkApproveMutation = useBulkApproveVerifications();
	const bulkRejectMutation = useBulkRejectVerifications();
	const deleteUserMutation = useAdminDeleteUser();
	const bulkDeleteUsersMutation = useAdminBulkDeleteUsers();

	const verifications = useMemo(
		() => data?.pages.flat() ?? [],
		[data?.pages],
	);

	const currentIntakeMode: VerificationIntakeMode =
		platformSettingsQuery.data?.verification_intake_mode ?? "manual";

	const isBulkSupportedTab = filter === "pending" || filter === "rejected";

	const selectableItems = useMemo(
		() =>
			verifications.filter((item) =>
				filter === "pending"
					? item.status === "pending"
					: filter === "rejected"
						? item.status === "rejected"
						: false,
			),
		[verifications, filter],
	);

	const selectableIds = useMemo(
		() => selectableItems.map((item) => item.id),
		[selectableItems],
	);

	const effectiveSelectedIds = useMemo(
		() =>
			isLoading
				? selectedIds
				: pruneSelectionIds(selectedIds, selectableIds),
		[isLoading, selectedIds, selectableIds],
	);

	const selectedIdSet = useMemo(
		() => new Set(effectiveSelectedIds),
		[effectiveSelectedIds],
	);

	const selectedItems = useMemo(
		() => selectableItems.filter((item) => selectedIdSet.has(item.id)),
		[selectableItems, selectedIdSet],
	);

	const isBulkBusy =
		bulkApproveMutation.isPending ||
		bulkRejectMutation.isPending ||
		bulkDeleteUsersMutation.isPending;

	const handleFilterChange = (next: VerificationFilter) => {
		triggerHaptic();
		setFilter(next);
		setSelectedIds([]);
		if (next !== "pending" && next !== "rejected") {
			setBulkMode(false);
		}
	};

	const handleAccountTypeFilterChange = (
		next: VerificationAccountTypeFilter,
	) => {
		triggerHaptic();
		setAccountTypeFilter(next);
		setSelectedIds([]);
	};

	const handleHouseFilterChange = (next: VerificationHouseFilter) => {
		triggerHaptic();
		setHouseFilter(next);
		setSelectedIds([]);
	};

	const handleSortByChange = (next: VerificationSortBy) => {
		triggerHaptic();
		setSortBy(next);
		setSelectedIds([]);
	};

	const handleResetFilters = () => {
		triggerHaptic();
		setSearch("");
		setAccountTypeFilter("all");
		setHouseFilter("all");
		setSortBy("newest");
		setSelectedIds([]);
	};

	const handleToggleBulkMode = () => {
		if (!isBulkSupportedTab) return;
		triggerHaptic();
		setBulkMode((prev) => {
			if (prev) {
				setSelectedIds([]);
			}
			return !prev;
		});
	};

	const handleToggleSelectItem = (item: AdminVerificationItem) => {
		triggerHaptic();
		setSelectedIds((prev) =>
			toggleSelectionId(pruneSelectionIds(prev, selectableIds), item.id),
		);
	};

	const handleSelectAll = () => {
		triggerHaptic();
		setSelectedIds(selectAllIds(selectableIds));
	};

	const handleClearSelection = () => {
		triggerHaptic();
		setSelectedIds([]);
	};

	const handleRequestIntakeSwitch = (mode: VerificationIntakeMode) => {
		if (mode === currentIntakeMode || updateIntakeMutation.isPending) {
			return;
		}
		triggerHaptic();
		setAutoRejectReasonError(null);
		if (mode === "auto_reject") {
			setAutoRejectReasonInput(
				platformSettingsQuery.data?.auto_reject_reason ||
					DEFAULT_AUTO_REJECT_REASON,
			);
		}
		setPendingIntakeMode(mode);
	};

	const handleConfirmIntakeSwitch = async () => {
		if (!pendingIntakeMode) return;
		const trimmedReason = autoRejectReasonInput.trim();
		if (pendingIntakeMode === "auto_reject" && !trimmedReason) {
			setAutoRejectReasonError(
				"Please provide an auto-reject reason to show applicants.",
			);
			return;
		}

		triggerHaptic();
		try {
			await updateIntakeMutation.mutateAsync({
				mode: pendingIntakeMode,
				autoRejectReason:
					pendingIntakeMode === "auto_reject"
						? trimmedReason
						: undefined,
			});
			const label =
				INTAKE_MODES.find((m) => m.mode === pendingIntakeMode)?.label ??
				pendingIntakeMode;
			toast.success(
				`New account intake switched to ${label}.`,
				"Intake mode updated",
			);
			setPendingIntakeMode(null);
			setAutoRejectReasonError(null);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to update intake mode."),
				"Update failed",
			);
		}
	};

	const handleOpenInspector = (item: AdminVerificationItem) => {
		setSelectedItem(item);
		setIsInspectorOpen(true);
	};

	const handleApprove = async (verificationId: string) => {
		triggerHaptic();
		try {
			await approveMutation.mutateAsync({
				verificationId,
				adminId,
			});
			toast.success(
				"ID verification approved and notification sent.",
				"Verification approved",
			);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to approve verification."),
				"Approval failed",
			);
			throw error;
		}
	};

	const handleReject = async (
		verificationId: string,
		reason: string,
		options?: { deleteAccount?: boolean },
	) => {
		triggerHaptic();
		try {
			await rejectMutation.mutateAsync({
				verificationId,
				adminId,
				reason,
			});
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to reject verification."),
				"Rejection failed",
			);
			throw error;
		}

		if (options?.deleteAccount) {
			const target =
				verifications.find((item) => item.id === verificationId) ??
				selectedItem;
			if (target?.user_id) {
				try {
					await deleteUserMutation.mutateAsync({
						targetUserId: target.user_id,
						onlyUnverified: true,
					});
					toast.success(
						"Verification rejected and user account permanently deleted.",
						"Rejected & deleted",
					);
				} catch (error) {
					toast.error(
						`Verification rejected, but failed to delete account: ${getErrorMessage(
							error,
							"Unknown error.",
						)}`,
						"Account delete failed",
					);
				}
				return;
			}
		}

		toast.success(
			"Verification rejected and applicant notified.",
			"Verification rejected",
		);
	};

	const handleConfirmBulkApprove = async () => {
		if (effectiveSelectedIds.length === 0) return;
		triggerHaptic();
		try {
			const result = await bulkApproveMutation.mutateAsync({
				verificationIds: effectiveSelectedIds,
				adminId,
			});
			toast.success(
				`Approved ${result.approvedCount} verification${
					result.approvedCount === 1 ? "" : "s"
				}.`,
				"Bulk approve complete",
			);
			setBulkApproveOpen(false);
			setSelectedIds([]);
			setBulkMode(false);
		} catch (error) {
			toast.error(
				getErrorMessage(
					error,
					"Failed to approve selected verifications.",
				),
				"Bulk approve failed",
			);
		}
	};

	const handleOpenBulkReject = () => {
		if (effectiveSelectedIds.length === 0) return;
		triggerHaptic();
		setBulkRejectReason("");
		setBulkRejectError(null);
		setBulkRejectDeleteAccounts(false);
		setBulkRejectOpen(true);
	};

	const handleConfirmBulkReject = async () => {
		if (selectedItems.length === 0) return;
		const trimmed = bulkRejectReason.trim();
		if (!trimmed) {
			setBulkRejectError(
				"Please select a preset or enter a rejection reason.",
			);
			return;
		}

		triggerHaptic();
		setBulkRejectError(null);
		try {
			const result = await bulkRejectMutation.mutateAsync({
				verificationIds: selectedItems.map((item) => item.id),
				userIds: selectedItems.map((item) => item.user_id),
				adminId,
				reason: trimmed,
				deleteAccounts: bulkRejectDeleteAccounts,
			});

			const deletedCount = result.deletedResult?.deletedIds.length ?? 0;
			const skippedCount = result.deletedResult?.skippedIds.length ?? 0;
			const failedCount = result.deletedResult?.failed.length ?? 0;
			const r2WarningCount =
				result.deletedResult?.r2Warnings?.length ?? 0;
			const summaryParts = [
				`Rejected ${result.rejectedCount} verification${
					result.rejectedCount === 1 ? "" : "s"
				}`,
			];
			if (bulkRejectDeleteAccounts) {
				summaryParts.push(
					`deleted ${deletedCount} account${
						deletedCount === 1 ? "" : "s"
					}`,
				);
				if (skippedCount > 0) {
					summaryParts.push(`skipped ${skippedCount}`);
				}
				if (failedCount > 0) {
					summaryParts.push(`${failedCount} failed`);
				}
				if (r2WarningCount > 0) {
					summaryParts.push(
						`${r2WarningCount} storage warning${
							r2WarningCount === 1 ? "" : "s"
						}`,
					);
				}
			}

			if (
				bulkRejectDeleteAccounts &&
				deletedCount === 0 &&
				failedCount > 0
			) {
				toast.error(
					`${summaryParts.join(", ")}.`,
					"Account deletion failed",
				);
			} else if (bulkRejectDeleteAccounts && failedCount > 0) {
				toast.error(
					`${summaryParts.join(", ")}.`,
					"Bulk reject completed with errors",
				);
			} else {
				toast.success(
					`${summaryParts.join(", ")}.`,
					"Bulk reject complete",
				);
			}
			setBulkRejectOpen(false);
			setBulkRejectReason("");
			setBulkRejectDeleteAccounts(false);
			setSelectedIds([]);
			setBulkMode(false);
		} catch (error) {
			toast.error(
				getErrorMessage(
					error,
					"Failed to reject selected verifications.",
				),
				"Bulk reject failed",
			);
		}
	};

	const handleConfirmBulkDeleteAccounts = async () => {
		if (selectedItems.length === 0) return;
		triggerHaptic();
		try {
			const result = await bulkDeleteUsersMutation.mutateAsync({
				targetUserIds: selectedItems.map((item) => item.user_id),
				onlyUnverified: true,
			});

			const deletedCount = result.deletedIds.length;
			const skippedCount = result.skippedIds.length;
			const failedCount = result.failed.length;
			const r2WarningCount = result.r2Warnings?.length ?? 0;

			const parts = [
				`Deleted ${deletedCount} rejected account${
					deletedCount === 1 ? "" : "s"
				}`,
			];
			if (skippedCount > 0) {
				parts.push(`skipped ${skippedCount}`);
			}
			if (failedCount > 0) {
				parts.push(`${failedCount} failed`);
			}
			if (r2WarningCount > 0) {
				parts.push(
					`${r2WarningCount} storage warning${
						r2WarningCount === 1 ? "" : "s"
					}`,
				);
			}

			if (deletedCount === 0 && failedCount > 0) {
				toast.error(`${parts.join(", ")}.`, "Account purge failed");
			} else if (failedCount > 0) {
				toast.error(
					`${parts.join(", ")}.`,
					"Account purge completed with errors",
				);
			} else {
				toast.success(`${parts.join(", ")}.`, "Account purge complete");
			}
			setBulkDeleteOpen(false);
			setSelectedIds([]);
			setBulkMode(false);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to delete selected accounts."),
				"Bulk delete failed",
			);
		}
	};

	const handleConfirmSingleDeleteAccount = async () => {
		if (!deleteTargetItem) return;
		triggerHaptic();
		try {
			await deleteUserMutation.mutateAsync({
				targetUserId: deleteTargetItem.user_id,
				onlyUnverified: true,
			});
			toast.success(
				`Permanently deleted account for ${
					deleteTargetItem.profile?.username || "rejected applicant"
				}.`,
				"Account deleted",
			);
			setDeleteTargetItem(null);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to delete user account."),
				"Delete failed",
			);
		}
	};

	const pendingIntakeMeta = pendingIntakeMode
		? INTAKE_MODES.find((m) => m.mode === pendingIntakeMode)
		: null;

	const intakeTintClass =
		currentIntakeMode === "auto_approve"
			? "bg-neo-green/20"
			: currentIntakeMode === "auto_reject"
				? "bg-destructive/15"
				: "bg-card";

	const isUnfilteredPendingEmpty =
		filter === "pending" &&
		accountTypeFilter === "all" &&
		houseFilter === "all" &&
		!search.trim();

	const hasActiveFilters = Boolean(
		search.trim() ||
		accountTypeFilter !== "all" ||
		houseFilter !== "all" ||
		sortBy !== "newest",
	);

	return (
		<View className="gap-4">
			{/* New Account Intake Mode Card */}
			<View className="bg-card shadow-neo-sm">
				<View
					className={`overflow-hidden border-2 border-border ${
						isDesktopWeb
							? "flex-row items-center justify-between gap-6 px-4 py-3.5"
							: "gap-2.5 p-3.5"
					} ${intakeTintClass}`}>
					<View
						className={
							isDesktopWeb ? "min-w-0 flex-1 gap-1" : "gap-2"
						}>
						<View
							className={`flex-row items-center gap-2 ${
								isDesktopWeb ? "" : "justify-between"
							}`}>
							<View className="flex-row items-center gap-1.5">
								<Shield
									size={15}
									color={
										currentIntakeMode === "auto_reject"
											? colors.destructive
											: colors.foreground
									}
									strokeWidth={2.5}
								/>
								<Text className="font-display text-xs tracking-wider text-foreground uppercase">
									NEW ACCOUNT INTAKE MODE
								</Text>
							</View>
							{!isDesktopWeb ? (
								<NeoBadge
									size="sm"
									variant={
										currentIntakeMode === "auto_reject"
											? "outline"
											: "primary"
									}
									textClassName={
										currentIntakeMode === "auto_reject"
											? "text-destructive"
											: undefined
									}>
									{INTAKE_MODES.find(
										(m) => m.mode === currentIntakeMode,
									)?.label ?? "MANUAL"}
								</NeoBadge>
							) : null}
						</View>

						<Text className="font-mono text-2xs leading-4 text-muted-foreground">
							{currentIntakeMode === "auto_approve"
								? "Student IDs are auto-approved on submission. Instructor IDs always wait in manual review."
								: currentIntakeMode === "auto_reject"
									? `Incoming Student and Instructor IDs are auto-rejected: "${
											platformSettingsQuery.data
												?.auto_reject_reason ||
											DEFAULT_AUTO_REJECT_REASON
										}"`
									: "Incoming Student and Instructor IDs wait in the pending queue for manual admin review."}
						</Text>
					</View>

					<View
						className={
							isDesktopWeb
								? "shrink-0 flex-row items-center gap-1 border-2 border-border bg-background p-1"
								: "flex-row gap-1.5"
						}>
						{INTAKE_MODES.map((option) => {
							const isActive = currentIntakeMode === option.mode;
							const activeBgClass =
								option.mode === "auto_approve"
									? "bg-neo-green"
									: option.mode === "auto_reject"
										? "bg-destructive"
										: "bg-primary";
							const activeTextClass =
								option.mode === "auto_approve"
									? "text-neo-ink"
									: option.mode === "auto_reject"
										? "text-destructive-solid-foreground"
										: "text-primary-foreground";

							return (
								<Pressable
									key={option.mode}
									disabled={
										platformSettingsQuery.isLoading ||
										updateIntakeMutation.isPending
									}
									onPress={() =>
										handleRequestIntakeSwitch(option.mode)
									}
									accessibilityRole="button"
									accessibilityState={{ selected: isActive }}
									className={
										isDesktopWeb
											? `items-center justify-center px-3.5 py-1.5 ${
													isActive
														? activeBgClass
														: "bg-transparent hover:bg-secondary/70 active:bg-secondary"
												}`
											: `flex-1 items-center justify-center border-2 border-border px-2 py-2 ${
													isActive
														? activeBgClass
														: "bg-card active:bg-secondary"
												}`
									}>
									<Text
										numberOfLines={1}
										className={`font-bold text-3xs tracking-wider uppercase ${
											isActive
												? activeTextClass
												: isDesktopWeb
													? "text-muted-foreground hover:text-foreground"
													: "text-foreground"
										}`}>
										{option.label}
									</Text>
								</Pressable>
							);
						})}
					</View>
				</View>
			</View>

			<View className="gap-2.5">
				<View
					className={
						isDesktopWeb
							? "flex-row items-center justify-between gap-3"
							: "gap-3"
					}>
					<View className={isDesktopWeb ? "w-80 shrink-0" : ""}>
						<NeoInput
							value={search}
							onChangeText={setSearch}
							placeholder="Search by name, username, email, ID..."
							startContent={
								<Search
									size={15}
									color={colors.foreground}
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
							{(
								[
									{
										key: "pending",
										label: "Pending",
										count: pendingCount,
									},
									{ key: "approved", label: "Verified" },
									{ key: "rejected", label: "Rejected" },
									{ key: "none", label: "None" },
									{ key: "all", label: "All" },
								] as const
							).map((tab) => {
								const isActive = filter === tab.key;
								return (
									<NeoButton
										key={tab.key}
										size="sm"
										variant={
											isActive ? "primary" : "outline"
										}
										onPress={() =>
											handleFilterChange(tab.key)
										}
										endContent={
											"count" in tab && tab.count > 0 ? (
												<View
													className={`rounded-none px-1.5 py-0.5 ${
														isActive
															? "bg-surface/30"
															: "bg-primary/10"
													}`}>
													<Text
														className={`font-mono text-3xs tabular-nums ${
															isActive
																? "text-primary-foreground"
																: "text-foreground"
														}`}>
														{tab.count}
													</Text>
												</View>
											) : undefined
										}>
										{tab.label}
									</NeoButton>
								);
							})}
						</ScrollView>

						<View className="flex-row items-center gap-1.5">
							<NeoButton
								size="sm"
								variant={bulkMode ? "primary" : "outline"}
								disabled={!isBulkSupportedTab}
								onPress={handleToggleBulkMode}
								accessibilityLabel={
									bulkMode
										? "Exit bulk mode"
										: "Enable bulk mode"
								}
								accessibilityState={{ selected: bulkMode }}
								startContent={
									<CheckSquare
										size={14}
										color={
											bulkMode
												? colors.primaryForeground
												: colors.foreground
										}
										strokeWidth={2.5}
									/>
								}>
								Bulk
							</NeoButton>

							<NeoButton
								size="sm"
								variant="outline"
								className="size-9 px-0"
								accessibilityLabel="Refresh verifications"
								onPress={() => {
									triggerHaptic();
									void refetch();
								}}>
								<RefreshCw
									size={14}
									color={
										isFetching
											? colors.destructive
											: colors.foreground
									}
									className={isFetching ? "animate-spin" : ""}
								/>
							</NeoButton>
						</View>
					</View>
				</View>

				<View className="bg-card shadow-neo">
					<View className="overflow-hidden border-2 border-border bg-card">
						<AdminFilterChipRow
							label="Type"
							options={ACCOUNT_TYPE_TABS}
							value={accountTypeFilter}
							onSelect={handleAccountTypeFilterChange}
							isFirst
						/>
						<AdminFilterChipRow
							label="House"
							options={HOUSE_OPTIONS}
							value={houseFilter}
							onSelect={handleHouseFilterChange}
						/>
						<AdminFilterChipRow
							label="Sort"
							options={SORT_OPTIONS}
							value={sortBy}
							onSelect={handleSortByChange}
						/>
					</View>
				</View>

				{hasActiveFilters ? (
					<View className="flex-row items-center justify-between border-2 border-border bg-surface px-3 py-2">
						<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase">
							{verifications.length} MATCHING RECORD
							{verifications.length === 1 ? "" : "S"}
						</Text>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Reset verification filters"
							onPress={handleResetFilters}
							className="border border-border bg-card px-2.5 py-1 active:bg-secondary">
							<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
								RESET FILTERS
							</Text>
						</Pressable>
					</View>
				) : null}
			</View>

			{/* Bulk Action Bar (pending & rejected tabs only) */}
			{bulkMode && isBulkSupportedTab ? (
				<AdminBulkBar
					title={
						filter === "pending"
							? "BULK VERIFICATION MODE"
							: "BULK ACCOUNT PURGE MODE"
					}
					summaryText={`${effectiveSelectedIds.length} / ${selectableIds.length} SELECTED`}
					selectedCount={effectiveSelectedIds.length}
					selectableCount={selectableIds.length}
					isBusy={isBulkBusy}
					onSelectAll={handleSelectAll}
					onClear={handleClearSelection}
					actions={
						filter === "pending" ? (
							<>
								<NeoButton
									size="sm"
									variant="primary"
									disabled={
										effectiveSelectedIds.length === 0 ||
										isBulkBusy
									}
									onPress={() => {
										triggerHaptic();
										setBulkApproveOpen(true);
									}}>
									{`APPROVE (${effectiveSelectedIds.length})`}
								</NeoButton>
								<NeoButton
									size="sm"
									variant="destructive"
									disabled={
										effectiveSelectedIds.length === 0 ||
										isBulkBusy
									}
									textClassName="font-bold"
									onPress={handleOpenBulkReject}>
									{`REJECT (${effectiveSelectedIds.length})`}
								</NeoButton>
							</>
						) : (
							<NeoButton
								size="sm"
								variant="destructive"
								disabled={
									effectiveSelectedIds.length === 0 ||
									isBulkBusy
								}
								textClassName="font-bold"
								onPress={() => {
									triggerHaptic();
									setBulkDeleteOpen(true);
								}}>
								{`DELETE ACCOUNTS (${effectiveSelectedIds.length})`}
							</NeoButton>
						)
					}
				/>
			) : null}

			{isLoading ? (
				<View className="gap-3">
					{[1, 2, 3].map((i) => (
						<View
							key={i}
							className="h-28 animate-pulse rounded-none border-2 border-border bg-card p-4 shadow-neo-sm"
						/>
					))}
				</View>
			) : verifications.length === 0 ? (
				<NeoCard className="items-center justify-center border-solid border-border bg-card py-12 text-center">
					<CheckCircle2
						size={36}
						color={colors.foreground}
						strokeWidth={2.5}
					/>
					<Text className="mt-3 font-display text-base tracking-tight text-foreground uppercase">
						{isUnfilteredPendingEmpty
							? "Queue All Clear"
							: "No Records Found"}
					</Text>
					<Text className="mt-1 text-center font-mono text-xs text-muted-foreground">
						{isUnfilteredPendingEmpty
							? "There are currently no pending ID submissions to review."
							: "No submissions match your current search or filter criteria."}
					</Text>
				</NeoCard>
			) : (
				<View className="gap-3">
					<AdminResponsiveGrid>
						{verifications.map((item, idx) => {
							const isPending = item.status === "pending";
							const isApproved = item.status === "approved";
							const isRejected = item.status === "rejected";
							const isNone = item.status === "none";
							const isSelectableInBulk =
								bulkMode &&
								isBulkSupportedTab &&
								((filter === "pending" && isPending) ||
									(filter === "rejected" && isRejected));
							const isSelected =
								isSelectableInBulk &&
								selectedIdSet.has(item.id);
							const legalName = formatFullLegalName(
								item.profile?.first_name,
								item.profile?.last_name,
							);
							const isInstructorRequest =
								item.requested_account_type === "instructor";
							const applicantName =
								item.profile?.username || "applicant";
							const applicantEmail =
								item.profile?.email || item.user_id;

							if (viewMode === "list") {
								return (
									<View
										key={item.id}
										className={`gap-2.5 px-4 py-3 ${
											isSelected
												? "bg-neo-yellow/25"
												: "bg-card"
										} ${
											idx < verifications.length - 1
												? "border-b-2 border-border"
												: ""
										} ${
											isDesktopWeb
												? "flex-row items-center justify-between gap-4"
												: ""
										}`}>
										<View className="min-w-0 flex-1 flex-row items-center gap-3">
											{isSelectableInBulk ? (
												<Pressable
													onPress={() =>
														handleToggleSelectItem(
															item,
														)
													}
													hitSlop={8}
													accessibilityRole="checkbox"
													accessibilityState={{
														checked: isSelected,
													}}
													className="items-center justify-center active:opacity-75">
													{isSelected ? (
														<CheckSquare
															size={18}
															color={
																colors.foreground
															}
															strokeWidth={2.5}
														/>
													) : (
														<Square
															size={18}
															color={
																colors.foreground
															}
															strokeWidth={2.5}
														/>
													)}
												</Pressable>
											) : null}

											<View className="min-w-0 flex-1">
												<View className="flex-row flex-wrap items-center gap-1.5">
													{isApproved && (
														<NeoBadge
															variant="primary"
															size="sm">
															APPROVED
														</NeoBadge>
													)}
													{isRejected && (
														<NeoBadge
															variant="outline"
															size="sm"
															textClassName="text-destructive">
															REJECTED
														</NeoBadge>
													)}
													{isPending && (
														<NeoBadge
															variant="default"
															size="sm"
															className="border-2 border-border bg-surface"
															textClassName="text-foreground">
															PENDING
														</NeoBadge>
													)}
													{isNone && (
														<NeoBadge
															variant="outline"
															size="sm"
															className="border-2 border-border bg-card">
															NO ID
														</NeoBadge>
													)}
													<NeoBadge
														variant={
															isInstructorRequest
																? "warning"
																: "outline"
														}
														size="sm">
														{isInstructorRequest
															? "INSTRUCTOR"
															: "STUDENT"}
													</NeoBadge>
													<Text
														numberOfLines={1}
														className="font-bold text-sm text-foreground">
														{legalName ||
															`@${applicantName}`}
													</Text>
												</View>
												<Text
													numberOfLines={1}
													className="mt-0.5 font-mono text-xs text-muted-foreground">
													@{applicantName} ·{" "}
													{applicantEmail} ·{" "}
													{new Date(
														item.created_at,
													).toLocaleDateString(
														"en-US",
														{
															month: "short",
															day: "numeric",
														},
													)}
												</Text>
												{isRejected &&
												item.rejection_reason ? (
													<Text
														numberOfLines={1}
														className="mt-0.5 font-mono text-2xs text-destructive">
														Reason:{" "}
														{item.rejection_reason}
													</Text>
												) : null}
											</View>
										</View>

										<View className="flex-row flex-wrap items-center gap-1.5">
											{!isNone ? (
												<NeoButton
													size="sm"
													variant="outline"
													startContent={
														<Eye
															size={12}
															color={
																colors.foreground
															}
															strokeWidth={2.5}
														/>
													}
													onPress={() =>
														handleOpenInspector(
															item,
														)
													}>
													View ID
												</NeoButton>
											) : null}
											{isPending ? (
												<>
													<NeoButton
														size="sm"
														variant="primary"
														loading={
															approveMutation.isPending
														}
														onPress={() =>
															void handleApprove(
																item.id,
															)
														}>
														Approve
													</NeoButton>
													<NeoButton
														size="sm"
														variant="destructive"
														textClassName="font-bold"
														onPress={() =>
															handleOpenInspector(
																item,
															)
														}>
														Reject
													</NeoButton>
												</>
											) : null}
											{isApproved &&
											item.profile?.role !== "admin" &&
											!isProtectedHausmaster({
												email: item.profile?.email,
											}) ? (
												<NeoButton
													size="sm"
													variant="outline"
													onPress={() => {
														triggerHaptic();
														setReverifyReason("");
														setReverifyTargetItem(
															item,
														);
													}}>
													Reverify
												</NeoButton>
											) : null}
											{(isNone ||
												(filter === "rejected" &&
													isRejected)) &&
											item.profile?.role !== "admin" &&
											!isProtectedHausmaster({
												email: item.profile?.email,
											}) ? (
												<NeoButton
													size="sm"
													variant="destructive"
													disabled={
														deleteUserMutation.isPending
													}
													textClassName="font-bold"
													onPress={() => {
														triggerHaptic();
														setDeleteTargetItem(
															item,
														);
													}}>
													Delete
												</NeoButton>
											) : null}
										</View>
									</View>
								);
							}

							const headerBgClass = isSelected
								? "bg-neo-yellow/35"
								: isPending
									? "bg-neo-yellow/20"
									: isApproved
										? "bg-neo-green/15"
										: isNone
											? "bg-secondary/50"
											: "bg-destructive/10";

							return (
								<View
									key={item.id}
									className={`min-w-0 justify-between overflow-hidden border-2 border-border bg-card ${
										isSelected
											? "shadow-neo"
											: isPending
												? "shadow-neo-sm"
												: "shadow-neo-xs"
									}`}>
									<View>
										{/* Top Status Strip */}
										<Pressable
											disabled={!isSelectableInBulk}
											onPress={() =>
												handleToggleSelectItem(item)
											}
											accessibilityRole={
												isSelectableInBulk
													? "checkbox"
													: undefined
											}
											accessibilityState={
												isSelectableInBulk
													? { checked: isSelected }
													: undefined
											}
											className={`flex-row items-center justify-between gap-2 border-b-2 border-border px-3.5 py-2 ${headerBgClass} ${
												isSelectableInBulk
													? "cursor-pointer"
													: ""
											}`}>
											<View className="flex-1 flex-row flex-wrap items-center gap-1.5">
												{isSelectableInBulk ? (
													<View className="items-center justify-center">
														{isSelected ? (
															<CheckSquare
																size={18}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.5
																}
															/>
														) : (
															<Square
																size={18}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.5
																}
															/>
														)}
													</View>
												) : null}

												{isApproved && (
													<NeoBadge
														variant="primary"
														size="sm"
														startContent={
															<CheckCircle2
																size={10}
																color={
																	colors.primaryForeground
																}
																strokeWidth={
																	2.5
																}
															/>
														}>
														APPROVED
													</NeoBadge>
												)}
												{isRejected && (
													<NeoBadge
														variant="outline"
														size="sm"
														startContent={
															<XCircle
																size={10}
																color={
																	colors.destructive
																}
																strokeWidth={
																	2.5
																}
															/>
														}
														textClassName="text-destructive">
														REJECTED
													</NeoBadge>
												)}
												{isPending && (
													<NeoBadge
														variant="default"
														size="sm"
														className="border-2 border-border bg-surface"
														textClassName="text-foreground"
														startContent={
															<Clock
																size={10}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.5
																}
															/>
														}>
														PENDING
													</NeoBadge>
												)}
												{isNone && (
													<NeoBadge
														variant="outline"
														size="sm"
														className="border-2 border-border bg-card">
														NO ID
													</NeoBadge>
												)}

												<NeoBadge
													variant={
														isInstructorRequest
															? "warning"
															: "outline"
													}
													size="sm"
													className={
														isInstructorRequest
															? "border-2 border-border"
															: "border-2 border-border bg-surface"
													}
													startContent={
														isInstructorRequest ? (
															<GraduationCap
																size={10}
																color={
																	colors.inkOnAccent
																}
																strokeWidth={
																	2.5
																}
															/>
														) : (
															<User
																size={10}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.5
																}
															/>
														)
													}>
													{isInstructorRequest
														? "INSTRUCTOR"
														: "STUDENT"}
												</NeoBadge>
											</View>

											<Text
												numberOfLines={1}
												className="font-mono text-2xs text-muted-foreground tabular-nums">
												{new Date(
													item.created_at,
												).toLocaleDateString("en-US", {
													month: "short",
													day: "numeric",
												})}{" "}
												·{" "}
												{new Date(
													item.created_at,
												).toLocaleTimeString("en-US", {
													hour: "numeric",
													minute: "2-digit",
												})}
											</Text>
										</Pressable>

										{/* Applicant Identity Body */}
										<View className="px-4 py-3.5">
											{legalName ? (
												<>
													<Text
														numberOfLines={1}
														className="font-bold text-base tracking-tight text-foreground">
														{legalName}
													</Text>
													<Text
														numberOfLines={1}
														className="mt-0.5 font-mono text-xs text-foreground">
														@{applicantName}
													</Text>
												</>
											) : (
												<Text
													numberOfLines={1}
													className="font-bold text-base tracking-tight text-foreground">
													@{applicantName}
												</Text>
											)}
											<Text
												numberOfLines={1}
												className="mt-0.5 font-mono text-xs text-muted-foreground">
												{applicantEmail}
											</Text>

											{isRejected &&
											item.rejection_reason ? (
												<View className="mt-3 border border-destructive/40 bg-destructive/10 px-3 py-2">
													<Text className="font-bold text-3xs tracking-wider text-destructive uppercase">
														REJECTION REASON
													</Text>
													<Text
														numberOfLines={2}
														className="mt-0.5 font-mono text-2xs leading-relaxed text-destructive">
														{item.rejection_reason}
													</Text>
												</View>
											) : null}
										</View>
									</View>

									{/* Docked Action Footer */}
									<View className="flex-row items-center gap-2 border-t-2 border-border bg-surface px-3.5 py-2.5">
										{isNone ? (
											<>
												<View className="flex-1">
													<Text className="font-mono text-2xs text-muted-foreground uppercase">
														NO ID DOCUMENT SUBMITTED
													</Text>
												</View>
												{item.profile?.role !==
													"admin" &&
												!isProtectedHausmaster({
													email: item.profile?.email,
												}) ? (
													<NeoButton
														size="sm"
														variant="destructive"
														disabled={
															deleteUserMutation.isPending
														}
														startContent={
															<Trash2
																size={13}
																color={
																	colors.destructiveForeground
																}
																strokeWidth={
																	2.5
																}
															/>
														}
														textClassName="font-bold"
														onPress={() => {
															triggerHaptic();
															setDeleteTargetItem(
																item,
															);
														}}>
														Delete
													</NeoButton>
												) : null}
											</>
										) : (
											<NeoButton
												size="sm"
												variant="outline"
												className="flex-1"
												startContent={
													<Eye
														size={13}
														color={
															colors.foreground
														}
														strokeWidth={2.5}
													/>
												}
												onPress={() =>
													handleOpenInspector(item)
												}>
												View ID
											</NeoButton>
										)}
										{isPending && (
											<>
												<NeoButton
													size="sm"
													variant="primary"
													className="flex-1"
													loading={
														approveMutation.isPending
													}
													startContent={
														!approveMutation.isPending ? (
															<CheckCircle2
																size={13}
																color={
																	colors.primaryForeground
																}
																strokeWidth={
																	2.5
																}
															/>
														) : undefined
													}
													onPress={() =>
														void handleApprove(
															item.id,
														)
													}>
													Approve
												</NeoButton>
												<NeoButton
													size="sm"
													variant="destructive"
													className="flex-1"
													startContent={
														<AlertCircle
															size={13}
															color={
																colors.destructiveForeground
															}
															strokeWidth={2.5}
														/>
													}
													textClassName="font-bold"
													onPress={() =>
														handleOpenInspector(
															item,
														)
													}>
													Reject
												</NeoButton>
											</>
										)}
										{isApproved &&
										item.profile?.role !== "admin" &&
										!isProtectedHausmaster({
											email: item.profile?.email,
										}) ? (
											<NeoButton
												size="sm"
												variant="outline"
												className="flex-1"
												startContent={
													<RefreshCw
														size={13}
														color={
															colors.foreground
														}
														strokeWidth={2.5}
													/>
												}
												onPress={() => {
													triggerHaptic();
													setReverifyReason("");
													setReverifyTargetItem(item);
												}}>
												Reverify
											</NeoButton>
										) : null}
										{filter === "rejected" &&
											isRejected && (
												<NeoButton
													size="sm"
													variant="destructive"
													className="flex-1"
													disabled={
														deleteUserMutation.isPending
													}
													startContent={
														<Trash2
															size={13}
															color={
																colors.destructiveForeground
															}
															strokeWidth={2.5}
														/>
													}
													textClassName="font-bold"
													onPress={() => {
														triggerHaptic();
														setDeleteTargetItem(
															item,
														);
													}}>
													Delete Account
												</NeoButton>
											)}
									</View>
								</View>
							);
						})}
					</AdminResponsiveGrid>

					{hasNextPage ? (
						<NeoButton
							size="md"
							variant="outline"
							className="w-full"
							loading={isFetchingNextPage}
							disabled={isFetchingNextPage}
							onPress={() => {
								triggerHaptic();
								void fetchNextPage();
							}}>
							LOAD MORE
						</NeoButton>
					) : null}
				</View>
			)}

			<DocumentInspectorModal
				item={selectedItem}
				open={isInspectorOpen}
				onClose={() => setIsInspectorOpen(false)}
				onApprove={handleApprove}
				onReject={handleReject}
				isProcessing={
					approveMutation.isPending ||
					rejectMutation.isPending ||
					deleteUserMutation.isPending
				}
			/>

			{/* Intake Mode Switch Confirmation */}
			<MobileAlertSheet
				open={Boolean(pendingIntakeMode)}
				onOpenChange={(nextOpen) => {
					if (!nextOpen && !updateIntakeMutation.isPending) {
						setPendingIntakeMode(null);
						setAutoRejectReasonError(null);
					}
				}}
				type={
					pendingIntakeMode === "auto_reject"
						? "error"
						: pendingIntakeMode === "auto_approve"
							? "warning"
							: "info"
				}
				title={pendingIntakeMeta?.confirmTitle ?? "Switch Intake Mode?"}
				description={pendingIntakeMeta?.confirmDescription}
				actions={[
					{
						label: `Confirm ${pendingIntakeMeta?.label ?? ""}`.trim(),
						variant:
							pendingIntakeMode === "auto_reject"
								? "destructive"
								: "primary",
						loading: updateIntakeMutation.isPending,
						onPress: () => void handleConfirmIntakeSwitch(),
					},
					{
						label: "Cancel",
						variant: "outline",
						onPress: () => {
							if (!updateIntakeMutation.isPending) {
								setPendingIntakeMode(null);
								setAutoRejectReasonError(null);
							}
						},
					},
				]}>
				{pendingIntakeMode === "auto_reject" ? (
					<View className="gap-1.5">
						<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
							Auto-Reject Reason
						</Text>
						<TextInput
							value={autoRejectReasonInput}
							onChangeText={(text) => {
								setAutoRejectReasonInput(text);
								if (autoRejectReasonError) {
									setAutoRejectReasonError(null);
								}
							}}
							placeholder="Explain why new verifications are paused..."
							placeholderTextColor={colors.placeholder}
							multiline
							numberOfLines={3}
							textAlignVertical="top"
							className="min-h-20 rounded-none border-2 border-border bg-card p-3 font-mono text-xs text-foreground"
						/>
						{autoRejectReasonError ? (
							<Text className="font-mono text-xs text-destructive">
								{autoRejectReasonError}
							</Text>
						) : null}
					</View>
				) : null}
			</MobileAlertSheet>

			{/* Bulk Approve Confirmation */}
			<MobileAlertSheet
				open={bulkApproveOpen}
				onOpenChange={(nextOpen) => {
					if (!nextOpen && !bulkApproveMutation.isPending) {
						setBulkApproveOpen(false);
					}
				}}
				type="success"
				title={`Approve ${effectiveSelectedIds.length} Submission${
					effectiveSelectedIds.length === 1 ? "" : "s"
				}?`}
				description="Each selected applicant will be granted verified access and notified by email."
				actions={[
					{
						label: `Approve (${effectiveSelectedIds.length})`,
						variant: "primary",
						loading: bulkApproveMutation.isPending,
						onPress: () => void handleConfirmBulkApprove(),
					},
					{
						label: "Cancel",
						variant: "outline",
						onPress: () => {
							if (!bulkApproveMutation.isPending) {
								setBulkApproveOpen(false);
							}
						},
					},
				]}
			/>

			{/* Bulk Reject Sheet */}
			<MobileSheet
				open={bulkRejectOpen}
				onOpenChange={(nextOpen) => {
					if (!nextOpen && !bulkRejectMutation.isPending) {
						setBulkRejectOpen(false);
						setBulkRejectError(null);
						setBulkRejectDeleteAccounts(false);
					}
				}}
				title={`REJECT ${effectiveSelectedIds.length} SUBMISSION${
					effectiveSelectedIds.length === 1 ? "" : "S"
				}`}
				subtitle="Select a preset or write custom feedback sent to each applicant.">
				<MobileSheet.Body
					showsVerticalScrollIndicator={false}
					keyboardShouldPersistTaps="handled"
					className="max-h-115">
					<View className="gap-3 pb-4">
						<View className="gap-1.5">
							{VERIFICATION_REJECTION_PRESETS.map((preset) => (
								<Pressable
									key={preset}
									onPress={() => {
										triggerHaptic();
										setBulkRejectReason(preset);
										if (bulkRejectError) {
											setBulkRejectError(null);
										}
									}}
									className="rounded-none border-2 border-border bg-card p-2.5 active:translate-x-px active:translate-y-px">
									<Text className="font-mono text-2xs text-foreground">
										{preset}
									</Text>
								</Pressable>
							))}
						</View>

						<TextInput
							value={bulkRejectReason}
							onChangeText={(text) => {
								setBulkRejectReason(text);
								if (bulkRejectError) {
									setBulkRejectError(null);
								}
							}}
							placeholder="Explain why these documents were rejected..."
							placeholderTextColor={colors.placeholder}
							multiline
							numberOfLines={3}
							textAlignVertical="top"
							className="min-h-20 rounded-none border-2 border-border bg-card p-3 font-mono text-xs text-foreground"
						/>

						{bulkRejectError ? (
							<Text className="font-mono text-xs text-destructive">
								{bulkRejectError}
							</Text>
						) : null}

						<Pressable
							onPress={() => {
								triggerHaptic();
								setBulkRejectDeleteAccounts((prev) => !prev);
							}}
							accessibilityRole="checkbox"
							accessibilityState={{
								checked: bulkRejectDeleteAccounts,
							}}
							className={`flex-row items-start gap-2.5 rounded-none border-2 p-3 ${
								bulkRejectDeleteAccounts
									? "border-destructive bg-destructive/15"
									: "border-border bg-card"
							}`}>
							<View className="mt-0.5">
								{bulkRejectDeleteAccounts ? (
									<CheckSquare
										size={16}
										color={colors.destructive}
										strokeWidth={2.5}
									/>
								) : (
									<Square
										size={16}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
								)}
							</View>
							<View className="flex-1">
								<Text
									className={`font-bold text-xs ${
										bulkRejectDeleteAccounts
											? "text-destructive"
											: "text-foreground"
									}`}>
									Also permanently delete user accounts
								</Text>
								{bulkRejectDeleteAccounts ? (
									<Text className="mt-1 font-mono text-2xs leading-relaxed text-destructive">
										WARNING: Sends rejection emails first,
										then permanently deletes each unverified
										user account, profile, and stored ID
										photo. Cannot be undone.
									</Text>
								) : null}
							</View>
						</Pressable>

						<View className="mt-1 flex-row gap-2">
							<NeoButton
								size="md"
								variant="outline"
								className="flex-1"
								disabled={bulkRejectMutation.isPending}
								onPress={() => {
									setBulkRejectOpen(false);
									setBulkRejectError(null);
									setBulkRejectDeleteAccounts(false);
								}}>
								Cancel
							</NeoButton>
							<NeoButton
								size="md"
								variant="destructive"
								className="flex-1"
								loading={bulkRejectMutation.isPending}
								textClassName="font-bold"
								onPress={() => void handleConfirmBulkReject()}>
								{bulkRejectDeleteAccounts
									? `Reject & Delete (${effectiveSelectedIds.length})`
									: `Reject (${effectiveSelectedIds.length})`}
							</NeoButton>
						</View>
					</View>
				</MobileSheet.Body>
			</MobileSheet>

			{/* Bulk Delete Rejected Accounts Confirmation */}
			<MobileAlertSheet
				open={bulkDeleteOpen}
				onOpenChange={(nextOpen) => {
					if (!nextOpen && !bulkDeleteUsersMutation.isPending) {
						setBulkDeleteOpen(false);
					}
				}}
				type="error"
				title={`Delete ${effectiveSelectedIds.length} Rejected Account${
					effectiveSelectedIds.length === 1 ? "" : "s"
				}?`}
				description="Permanently deletes auth accounts, profiles, and uploaded ID photos for the selected unverified users. Verified or staff accounts are safely skipped. This cannot be undone."
				actions={[
					{
						label: `Delete Accounts (${effectiveSelectedIds.length})`,
						variant: "destructive",
						loading: bulkDeleteUsersMutation.isPending,
						onPress: () => void handleConfirmBulkDeleteAccounts(),
					},
					{
						label: "Cancel",
						variant: "outline",
						onPress: () => {
							if (!bulkDeleteUsersMutation.isPending) {
								setBulkDeleteOpen(false);
							}
						},
					},
				]}
			/>

			{/* Single-Item Delete Account Confirmation */}
			<MobileAlertSheet
				open={Boolean(deleteTargetItem)}
				onOpenChange={(nextOpen) => {
					if (!nextOpen && !deleteUserMutation.isPending) {
						setDeleteTargetItem(null);
					}
				}}
				type="error"
				title="Delete Rejected Account?"
				description={`Permanently delete ${
					deleteTargetItem?.profile?.username || "this user"
				} (${
					deleteTargetItem?.profile?.email ||
					deleteTargetItem?.user_id ||
					""
				}) and their stored ID photo? This cannot be undone.`}
				actions={[
					{
						label: "Delete Permanently",
						variant: "destructive",
						loading: deleteUserMutation.isPending,
						onPress: () => void handleConfirmSingleDeleteAccount(),
					},
					{
						label: "Cancel",
						variant: "outline",
						onPress: () => {
							if (!deleteUserMutation.isPending) {
								setDeleteTargetItem(null);
							}
						},
					},
				]}
			/>

			<MobileSheet
				open={Boolean(reverifyTargetItem)}
				onOpenChange={(next) => {
					if (!next && !reverifyMutation.isPending) {
						setReverifyTargetItem(null);
						setReverifyReason("");
					}
				}}
				size="half"
				title={`REVERIFY @${(reverifyTargetItem?.profile?.username || "user").toUpperCase()}`}>
				<MobileSheet.Body contentContainerStyle={{ paddingBottom: 20 }}>
					<View className="gap-4">
						<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
							Require @
							{reverifyTargetItem?.profile?.username ||
								"this user"}{" "}
							to submit a fresh GCT ID. They will be moved back to
							verification-required until reviewed.
						</Text>
						<TextInput
							value={reverifyReason}
							onChangeText={setReverifyReason}
							placeholder="Optional reason shown to user..."
							placeholderTextColor={colors.placeholder}
							multiline
							maxLength={300}
							className="min-h-20 border-2 border-border bg-surface p-3 font-mono text-xs text-foreground"
						/>
						<View className="flex-row gap-2.5">
							<NeoButton
								variant="outline"
								className="flex-1"
								disabled={reverifyMutation.isPending}
								onPress={() => {
									setReverifyTargetItem(null);
									setReverifyReason("");
								}}>
								CANCEL
							</NeoButton>
							<NeoButton
								variant="destructive"
								className="flex-1"
								loading={reverifyMutation.isPending}
								disabled={reverifyMutation.isPending}
								onPress={async () => {
									if (!reverifyTargetItem) return;
									try {
										await reverifyMutation.mutateAsync({
											targetUserId:
												reverifyTargetItem.user_id,
											reason: reverifyReason,
										});
										toast.success(
											`Reverification requested for @${reverifyTargetItem.profile?.username || "user"}.`,
											"REVERIFY SENT",
										);
										setReverifyTargetItem(null);
										setReverifyReason("");
									} catch {
										toast.error(
											"Failed to request reverification.",
										);
									}
								}}>
								REQUIRE REVERIFY
							</NeoButton>
						</View>
					</View>
				</MobileSheet.Body>
			</MobileSheet>
		</View>
	);
});
