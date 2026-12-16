import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import {
	AlertTriangle,
	Briefcase,
	Check,
	Lock,
	RefreshCw,
	Shield,
	ShieldCheck,
	UserCheck,
	UserMinus,
	Users,
	XCircle,
} from "lucide-react-native";
import { memo, useMemo, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	TextInput,
	View,
} from "react-native";

import { MobileSheet, NeoButton, NeoCard } from "@/components/ui";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import {
	useAssignReportTarget,
	useBulkDismissReports,
	useModerationReports,
	useResolveReport,
	useStaffModerators,
} from "@/features/moderation/hooks/useModeration";
import type {
	GroupedModerationReport,
	ModerationActionType,
	ModerationQueueFilters,
	ModerationReport,
	ReportStatus,
	StaffModerator,
} from "@/features/moderation/types";
import {
	computeQueueMetrics,
	filterModerationReports,
	groupModerationReports,
	sortReportGroups,
} from "@/features/moderation/utils/queue";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

import { useCreateModerationCase } from "../hooks/useAdminCases";
import { useAdminViewMode } from "../hooks/useAdminViewMode";
import {
	pruneSelectionIds,
	selectAllIds,
	toggleSelectionId,
} from "../utils/bulk-selection";
import { AdminBulkBar } from "./AdminBulkBar";
import { AdminResponsiveGrid } from "./AdminResponsiveGrid";
import { BulkActionPreviewSheet } from "./BulkActionPreviewSheet";
import { GroupedReportCard } from "./GroupedReportCard";
import {
	type ModerationDecisionPayload,
	ModerationDecisionSheet,
} from "./ModerationDecisionSheet";
import { ModerationFilterBar } from "./ModerationFilterBar";
import { ModerationQueueMetrics } from "./ModerationQueueMetrics";
import { ReportContextSheet } from "./ReportContextSheet";

const DEFAULT_FILTERS: ModerationQueueFilters = {
	status: "open",
	search: "",
	reason: "all",
	targetType: "all",
	assignee: "all",
	sortBy: "newest",
};

const ACTION_TOAST_COPY: Record<
	ModerationActionType,
	{ title: string; message: string }
> = {
	dismiss: {
		title: "Report dismissed",
		message: "Matching open reports were closed with no enforcement.",
	},
	warn: {
		title: "Warning issued",
		message:
			"Author notified with an official warning and reports resolved.",
	},
	restrict_1h: {
		title: "Author restricted (1h)",
		message: "Posting and commenting locked for 1 hour; reports resolved.",
	},
	restrict_6h: {
		title: "Author restricted (6h)",
		message: "Posting and commenting locked for 6 hours; reports resolved.",
	},
	restrict_24h: {
		title: "Author restricted (1d)",
		message:
			"Posting and commenting locked for 24 hours; reports resolved.",
	},
	restrict_3d: {
		title: "Author restricted (3d)",
		message: "Posting and commenting locked for 3 days; reports resolved.",
	},
	restrict_7d: {
		title: "Author restricted (1w)",
		message: "Posting and commenting locked for 7 days; reports resolved.",
	},
	remove_content: {
		title: "Content purged",
		message: "Reported content deleted and matching open reports resolved.",
	},
};

const ROLE_LABELS: Record<StaffModerator["role"], string> = {
	admin: "ADMIN",
	mod: "MOD",
	house_mod: "HOUSE MOD",
};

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

function scopeReportsForRole(
	reports: ModerationReport[] | undefined,
	userRole: string | null | undefined,
	userGuild: string | null | undefined,
): ModerationReport[] {
	const list = reports ?? [];
	if (userRole === "house_mod") {
		if (!userGuild) return [];
		return list.filter((report) => report.guild === userGuild);
	}
	return list;
}

export const AdminReportsQueue = memo(function AdminReportsQueue() {
	const colors = useThemeColors();
	const profile = useAuthStore((state) => state.profile);
	const currentUserId = profile?.id ?? null;
	const userRole = profile?.role;
	const userGuild = profile?.guild;

	const isHouseMod = userRole === "house_mod";
	const canAssignOthers = userRole === "admin" || userRole === "mod";
	const { viewMode } = useAdminViewMode();

	const [filters, setFilters] =
		useState<ModerationQueueFilters>(DEFAULT_FILTERS);
	const [bulkMode, setBulkMode] = useState(false);
	const [selectedGroupKeys, setSelectedGroupKeys] = useState<string[]>([]);
	const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
	const [bulkNote, setBulkNote] = useState("");

	const [inspectGroup, setInspectGroup] =
		useState<GroupedModerationReport | null>(null);
	const [decisionGroup, setDecisionGroup] =
		useState<GroupedModerationReport | null>(null);
	const [assignGroup, setAssignGroup] =
		useState<GroupedModerationReport | null>(null);
	const [busyGroupKey, setBusyGroupKey] = useState<string | null>(null);

	const statusFilter: ReportStatus | "all" = filters.status ?? "open";

	const reportsQuery = useModerationReports(statusFilter);
	const openReportsQuery = useModerationReports("open");
	const staffQuery = useStaffModerators(
		assignGroup?.guild ?? null,
		Boolean(assignGroup && canAssignOthers),
	);

	const resolveMutation = useResolveReport();
	const assignMutation = useAssignReportTarget();
	const bulkDismissMutation = useBulkDismissReports();
	const createCaseMutation = useCreateModerationCase();

	const [bulkPreviewMode, setBulkPreviewMode] = useState<
		"claim" | "open_cases" | null
	>(null);
	const [isBulkActionBusy, setIsBulkActionBusy] = useState(false);

	const scopedReports = useMemo(
		() => scopeReportsForRole(reportsQuery.data, userRole, userGuild),
		[reportsQuery.data, userRole, userGuild],
	);

	const scopedOpenReports = useMemo(
		() => scopeReportsForRole(openReportsQuery.data, userRole, userGuild),
		[openReportsQuery.data, userRole, userGuild],
	);

	const metrics = useMemo(
		() => computeQueueMetrics(scopedOpenReports),
		[scopedOpenReports],
	);

	const sortedGroups = useMemo(() => {
		const filtered = filterModerationReports(scopedReports, {
			...filters,
			currentUserId: currentUserId ?? undefined,
		});
		const grouped = groupModerationReports(filtered);
		return sortReportGroups(grouped, filters.sortBy ?? "newest");
	}, [scopedReports, filters, currentUserId]);

	const openSelectableGroups = useMemo(
		() => sortedGroups.filter((group) => group.status === "open"),
		[sortedGroups],
	);

	const openSelectableKeys = useMemo(
		() => openSelectableGroups.map((group) => group.key),
		[openSelectableGroups],
	);

	const effectiveSelectedKeys = useMemo(
		() =>
			reportsQuery.isLoading
				? selectedGroupKeys
				: pruneSelectionIds(selectedGroupKeys, openSelectableKeys),
		[reportsQuery.isLoading, selectedGroupKeys, openSelectableKeys],
	);

	const selectedKeySet = useMemo(
		() => new Set(effectiveSelectedKeys),
		[effectiveSelectedKeys],
	);

	const selectedGroups = useMemo(
		() =>
			openSelectableGroups.filter((group) =>
				selectedKeySet.has(group.key),
			),
		[openSelectableGroups, selectedKeySet],
	);

	const selectedReportIds = useMemo(
		() =>
			selectedGroups.flatMap((group) =>
				group.reports
					.filter((report) => report.status === "open")
					.map((report) => report.id),
			),
		[selectedGroups],
	);

	const hasActiveTriageFilters = Boolean(
		filters.search?.trim() ||
		(filters.reason && filters.reason !== "all") ||
		(filters.targetType && filters.targetType !== "all") ||
		(filters.assignee && filters.assignee !== "all"),
	);

	const handleFiltersChange = (next: ModerationQueueFilters) => {
		setFilters(next);
		if ((next.status ?? "open") !== "open") {
			setSelectedGroupKeys([]);
			setBulkMode(false);
		}
	};

	const handleToggleBulkMode = () => {
		triggerHaptic();
		if (bulkMode) {
			setBulkMode(false);
			setSelectedGroupKeys([]);
			return;
		}
		if (statusFilter !== "open") {
			setFilters((prev) => ({ ...prev, status: "open" }));
		}
		setSelectedGroupKeys([]);
		setBulkMode(true);
	};

	const handleRefresh = () => {
		triggerHaptic();
		void reportsQuery.refetch();
		if (statusFilter !== "open") {
			void openReportsQuery.refetch();
		}
	};

	const handleToggleSelectGroup = (group: GroupedModerationReport) => {
		if (group.status !== "open") return;
		setSelectedGroupKeys((prev) =>
			toggleSelectionId(
				pruneSelectionIds(prev, openSelectableKeys),
				group.key,
			),
		);
	};

	const handleSelectAllOpen = () => {
		triggerHaptic();
		setSelectedGroupKeys(selectAllIds(openSelectableKeys));
	};

	const handleClearSelection = () => {
		triggerHaptic();
		setSelectedGroupKeys([]);
	};

	const handleClaimToggle = async (group: GroupedModerationReport) => {
		if (!currentUserId) {
			toast.error("Sign in to claim reports.", "Authentication required");
			return;
		}

		const isClaimedByMe = group.assigned_to === currentUserId;
		const nextAssigneeId = isClaimedByMe ? null : currentUserId;

		setBusyGroupKey(group.key);
		try {
			await assignMutation.mutateAsync({
				targetType: group.target_type,
				targetId: group.target_id,
				assigneeId: nextAssigneeId,
			});
			toast.success(
				isClaimedByMe
					? "Returned report group to the unassigned queue."
					: "Claimed report group for review.",
				isClaimedByMe ? "Report unclaimed" : "Report claimed",
			);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to update report assignment."),
				"Assignment failed",
			);
		} finally {
			setBusyGroupKey(null);
		}
	};

	const handleAssignStaff = async (member: StaffModerator | null) => {
		if (!assignGroup) return;
		triggerHaptic();
		setBusyGroupKey(assignGroup.key);
		try {
			await assignMutation.mutateAsync({
				targetType: assignGroup.target_type,
				targetId: assignGroup.target_id,
				assigneeId: member ? member.id : null,
			});
			toast.success(
				member
					? `Assigned report group to @${member.username || "moderator"}.`
					: "Cleared assignee on report group.",
				member ? "Moderator assigned" : "Report unassigned",
			);
			setAssignGroup(null);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to assign moderator."),
				"Assignment failed",
			);
		} finally {
			setBusyGroupKey(null);
		}
	};

	const handleSubmitDecision = async (payload: ModerationDecisionPayload) => {
		if (!decisionGroup) return;
		const leadReportId = decisionGroup.reports[0]?.id;
		if (!leadReportId) {
			toast.error(
				"No report record was found in this group.",
				"Action failed",
			);
			return;
		}

		setBusyGroupKey(decisionGroup.key);
		try {
			await resolveMutation.mutateAsync({
				reportId: leadReportId,
				action: payload.action,
				moderatorNote: payload.moderatorNote,
				publicExplanation: payload.publicExplanation,
				applyToGroup: true,
				alsoRemoveContent: payload.alsoRemoveContent,
			});
			const copy = ACTION_TOAST_COPY[payload.action];
			if (payload.alsoRemoveContent) {
				toast.success(
					`Reported content deleted and ${copy.message.charAt(0).toLowerCase()}${copy.message.slice(1)}`,
					`${copy.title} + purged`,
				);
			} else {
				toast.success(copy.message, copy.title);
			}
			setDecisionGroup(null);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to apply moderation decision."),
				"Moderation action failed",
			);
			throw error;
		} finally {
			setBusyGroupKey(null);
		}
	};

	const handleConfirmBulkDismiss = async () => {
		if (selectedReportIds.length === 0) return;
		triggerHaptic();
		try {
			const result = await bulkDismissMutation.mutateAsync({
				reportIds: selectedReportIds,
				moderatorNote: bulkNote.trim() || undefined,
			});
			toast.success(
				`Dismissed ${result.dismissedCount} open report${
					result.dismissedCount === 1 ? "" : "s"
				}.`,
				"Bulk dismiss complete",
			);
			setBulkConfirmOpen(false);
			setBulkNote("");
			setSelectedGroupKeys([]);
			setBulkMode(false);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to dismiss selected reports."),
				"Bulk dismiss failed",
			);
		}
	};

	const handleOpenCaseForGroup = async (group: GroupedModerationReport) => {
		if (createCaseMutation.isPending) return;
		triggerHaptic();
		try {
			const subjectHandle = group.target_author?.username
				? `@${group.target_author.username}`
				: group.target_type;
			const priority =
				group.count >= 3 || group.primary_reason === "harassment"
					? "high"
					: "medium";
			const created = await createCaseMutation.mutateAsync({
				subjectUserId: group.target_author?.id ?? null,
				targetType: group.target_type,
				targetId: group.target_id,
				guild: group.guild ?? null,
				title: `${group.primary_reason.toUpperCase()}: ${subjectHandle}`,
				priority,
				assignedTo: currentUserId ?? null,
				reportIds: group.reports.map((r) => r.id),
			});
			toast.success(
				created.alreadyExisted
					? "Linked to existing active case in the Cases desk."
					: "Moderation case opened in the Cases desk.",
				created.alreadyExisted ? "CASE UPDATED" : "CASE CREATED",
			);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to open moderation case."),
			);
		}
	};

	const handleConfirmBulkAction = async () => {
		if (!bulkPreviewMode || selectedGroups.length === 0) return;
		setIsBulkActionBusy(true);
		try {
			if (bulkPreviewMode === "claim") {
				if (!currentUserId) return;
				await Promise.all(
					selectedGroups.map((group) =>
						assignMutation.mutateAsync({
							targetType: group.target_type,
							targetId: group.target_id,
							assigneeId: currentUserId,
						}),
					),
				);
				toast.success(
					`Claimed ${selectedGroups.length} report group(s).`,
					"BULK ASSIGNED",
				);
			} else if (bulkPreviewMode === "open_cases") {
				await Promise.all(
					selectedGroups.map((group) =>
						createCaseMutation.mutateAsync({
							subjectUserId: group.target_author?.id ?? null,
							targetType: group.target_type,
							targetId: group.target_id,
							guild: group.guild ?? null,
							title: `${group.primary_reason.toUpperCase()}: ${
								group.target_author?.username
									? `@${group.target_author.username}`
									: group.target_type
							}`,
							priority:
								group.count >= 3 ||
								group.primary_reason === "harassment"
									? "high"
									: "medium",
							assignedTo: currentUserId ?? null,
							reportIds: group.reports.map((r) => r.id),
						}),
					),
				);
				toast.success(
					`Opened ${selectedGroups.length} case(s) in Cases desk.`,
					"CASES CREATED",
				);
			}
			setBulkPreviewMode(null);
			setSelectedGroupKeys([]);
			setBulkMode(false);
		} catch (error) {
			toast.error(getErrorMessage(error, "Bulk report triage failed."));
		} finally {
			setIsBulkActionBusy(false);
		}
	};

	const isRefreshing =
		reportsQuery.isFetching ||
		(statusFilter !== "open" && openReportsQuery.isFetching);

	return (
		<View className="gap-4">
			{/* Guild Scoping Notification for House Mods */}
			{isHouseMod && userGuild ? (
				<View className="bg-card shadow-neo-xs">
					<View className="flex-row items-center gap-2 overflow-hidden border-2 border-border bg-neo-yellow/20 p-3">
						<Shield
							size={16}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
						<Text className="flex-1 font-bold text-xs text-foreground uppercase">
							SCOPED TO HOUSE {userGuild.toUpperCase()} DISPATCHES
							&amp; POSTS
						</Text>
					</View>
				</View>
			) : null}

			{/* Queue Telemetry */}
			<ModerationQueueMetrics
				metrics={metrics}
				isHouseScoped={isHouseMod}
			/>

			{/* Search, Status Tabs, Bulk Mode & Filter/Sort Chips */}
			<ModerationFilterBar
				filters={filters}
				onChange={handleFiltersChange}
				onRefresh={handleRefresh}
				isRefreshing={isRefreshing}
				bulkMode={bulkMode}
				onToggleBulkMode={handleToggleBulkMode}
			/>

			{/* Bulk Triage Bar (only on open reports) */}
			{bulkMode && statusFilter === "open" ? (
				<AdminBulkBar
					title="BULK TRIAGE MODE"
					summaryText={`${selectedGroups.length} TARGET${
						selectedGroups.length === 1 ? "" : "S"
					} · ${selectedReportIds.length} REPORT${
						selectedReportIds.length === 1 ? "" : "S"
					}`}
					selectedCount={selectedGroups.length}
					selectableCount={openSelectableGroups.length}
					isBusy={bulkDismissMutation.isPending || isBulkActionBusy}
					onSelectAll={handleSelectAllOpen}
					onClear={handleClearSelection}
					actions={
						<>
							<NeoButton
								size="sm"
								variant="outline"
								disabled={
									selectedGroups.length === 0 ||
									bulkDismissMutation.isPending ||
									isBulkActionBusy
								}
								startContent={
									<UserCheck
										size={13}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
								}
								onPress={() => {
									triggerHaptic();
									setBulkPreviewMode("claim");
								}}>
								CLAIM ({selectedGroups.length})
							</NeoButton>
							<NeoButton
								size="sm"
								variant="outline"
								disabled={
									selectedGroups.length === 0 ||
									bulkDismissMutation.isPending ||
									isBulkActionBusy
								}
								startContent={
									<Briefcase
										size={13}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
								}
								onPress={() => {
									triggerHaptic();
									setBulkPreviewMode("open_cases");
								}}>
								OPEN CASES
							</NeoButton>
							<NeoButton
								size="sm"
								variant="primary"
								disabled={
									selectedReportIds.length === 0 ||
									bulkDismissMutation.isPending ||
									isBulkActionBusy
								}
								startContent={
									<XCircle
										size={14}
										color={colors.primaryForeground}
										strokeWidth={2.4}
									/>
								}
								onPress={() => {
									triggerHaptic();
									setBulkConfirmOpen(true);
								}}>
								DISMISS ({selectedReportIds.length})
							</NeoButton>
						</>
					}
				/>
			) : null}

			{/* Queue List Content */}
			{reportsQuery.isLoading ? (
				<View className="items-center justify-center py-12">
					<ActivityIndicator size="large" color={colors.foreground} />
					<Text className="mt-3 font-mono text-xs text-muted-foreground uppercase">
						Scanning incident reports...
					</Text>
				</View>
			) : reportsQuery.isError ? (
				<View className="bg-card shadow-neo">
					<View className="items-center gap-3 overflow-hidden border-2 border-destructive bg-card p-6">
						<AlertTriangle
							size={30}
							color={colors.destructive}
							strokeWidth={2.4}
						/>
						<Text className="font-display text-base text-foreground uppercase">
							QUEUE LOAD FAILED
						</Text>
						<Text className="text-center font-mono text-xs text-muted-foreground">
							{getErrorMessage(
								reportsQuery.error,
								"Could not load moderation reports.",
							)}
						</Text>
						<NeoButton
							size="sm"
							variant="outline"
							startContent={
								<RefreshCw
									size={13}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
							}
							onPress={handleRefresh}>
							RETRY
						</NeoButton>
					</View>
				</View>
			) : sortedGroups.length === 0 ? (
				<NeoCard
					variant="default"
					className="items-center justify-center p-8 text-center shadow-neo">
					<ShieldCheck
						size={36}
						color={colors.foreground}
						strokeWidth={2.2}
					/>
					<Text className="mt-2 font-display text-base text-foreground uppercase">
						{hasActiveTriageFilters
							? "NO MATCHING REPORTS"
							: "ZERO INCIDENTS"}
					</Text>
					<Text className="mt-1 max-w-xs text-center font-mono text-xs text-muted-foreground">
						{hasActiveTriageFilters
							? "No grouped reports match your current search or triage filters."
							: `No ${
									statusFilter === "all" ? "" : statusFilter
								} moderation reports found. The network is currently compliant, for now.`}
					</Text>
					{hasActiveTriageFilters ? (
						<View className="mt-4">
							<NeoButton
								size="sm"
								variant="outline"
								onPress={() => {
									triggerHaptic();
									setFilters({
										...DEFAULT_FILTERS,
										status: statusFilter,
									});
								}}>
								RESET FILTERS
							</NeoButton>
						</View>
					) : null}
				</NeoCard>
			) : (
				<AdminResponsiveGrid>
					{sortedGroups.map((group, idx) => {
						const isGroupBusy =
							busyGroupKey === group.key &&
							(assignMutation.isPending ||
								resolveMutation.isPending);
						return (
							<GroupedReportCard
								key={group.key}
								group={group}
								currentUserId={currentUserId}
								canAssignOthers={canAssignOthers}
								isBusy={isGroupBusy}
								bulkMode={bulkMode && statusFilter === "open"}
								isSelected={selectedKeySet.has(group.key)}
								compact={viewMode === "list"}
								isLast={idx === sortedGroups.length - 1}
								onToggleSelect={handleToggleSelectGroup}
								onInspectContext={(target) =>
									setInspectGroup(target)
								}
								onOpenDecision={(target) =>
									setDecisionGroup(target)
								}
								onClaimToggle={(target) => {
									void handleClaimToggle(target);
								}}
								onAssignOther={
									canAssignOthers
										? (target) => setAssignGroup(target)
										: undefined
								}
								onOpenCase={(target) => {
									void handleOpenCaseForGroup(target);
								}}
							/>
						);
					})}
				</AdminResponsiveGrid>
			)}

			{/* Report Context Inspector Sheet */}
			<ReportContextSheet
				group={inspectGroup}
				open={Boolean(inspectGroup)}
				onOpenChange={(open) => {
					if (!open) setInspectGroup(null);
				}}
				onTakeAction={(group) => {
					setInspectGroup(null);
					setDecisionGroup(group);
				}}
			/>

			{/* Graduated Moderation Decision Sheet */}
			<ModerationDecisionSheet
				group={decisionGroup}
				open={Boolean(decisionGroup)}
				onOpenChange={(open) => {
					if (!open && !resolveMutation.isPending) {
						setDecisionGroup(null);
					}
				}}
				isSubmitting={resolveMutation.isPending}
				onSubmit={handleSubmitDecision}
			/>

			{/* Admin Staff Assignment Sheet */}
			<MobileSheet
				open={Boolean(assignGroup)}
				onOpenChange={(open) => {
					if (!open && !assignMutation.isPending) {
						setAssignGroup(null);
					}
				}}
				size="half"
				title="ASSIGN MODERATOR"
				subtitle={
					assignGroup
						? `${assignGroup.target_type.toUpperCase()} · ${assignGroup.count} REPORT${
								assignGroup.count === 1 ? "" : "S"
							}`
						: undefined
				}>
				<MobileSheet.Body contentContainerStyle={{ paddingBottom: 16 }}>
					<View className="gap-3 pt-1">
						{/* Unassign Option */}
						<View className="bg-card shadow-neo-xs">
							<Pressable
								disabled={
									assignMutation.isPending ||
									!assignGroup?.assigned_to
								}
								onPress={() => void handleAssignStaff(null)}
								accessibilityRole="button"
								accessibilityLabel="Unassign report group"
								className={`flex-row items-center justify-between gap-2 overflow-hidden border-2 border-border bg-secondary p-3 ${
									assignMutation.isPending ||
									!assignGroup?.assigned_to
										? "opacity-50"
										: "active:bg-card"
								}`}>
								<View className="flex-row items-center gap-2">
									<UserMinus
										size={15}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
									<View>
										<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
											UNASSIGN
										</Text>
										<Text className="font-mono text-2xs text-muted-foreground">
											Return to unassigned queue
										</Text>
									</View>
								</View>
								{!assignGroup?.assigned_to ? (
									<View className="border border-border bg-card px-1.5 py-0.5">
										<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
											CURRENT
										</Text>
									</View>
								) : null}
							</Pressable>
						</View>

						{/* Staff Roster */}
						<View className="gap-2">
							<View className="flex-row items-center gap-1.5">
								<Users
									size={13}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
								<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
									ELIGIBLE STAFF
								</Text>
							</View>

							{staffQuery.isLoading ? (
								<View className="items-center justify-center py-8">
									<ActivityIndicator
										size="small"
										color={colors.foreground}
									/>
									<Text className="mt-2 font-mono text-xs text-muted-foreground uppercase">
										Loading staff roster...
									</Text>
								</View>
							) : staffQuery.isError ? (
								<View className="items-center gap-2 border-2 border-destructive bg-card p-4">
									<Text className="text-center font-mono text-xs text-destructive">
										{getErrorMessage(
											staffQuery.error,
											"Failed to load moderators.",
										)}
									</Text>
									<NeoButton
										size="sm"
										variant="outline"
										onPress={() =>
											void staffQuery.refetch()
										}>
										RETRY
									</NeoButton>
								</View>
							) : (staffQuery.data ?? []).length === 0 ? (
								<View className="border-2 border-border bg-secondary p-4">
									<Text className="font-mono text-xs text-muted-foreground">
										No eligible staff moderators found for
										this report.
									</Text>
								</View>
							) : (
								<View className="gap-2">
									{(staffQuery.data ?? []).map((member) => {
										const isCurrent =
											assignGroup?.assigned_to ===
											member.id;
										const isSelf =
											currentUserId === member.id;
										return (
											<View
												key={member.id}
												className="bg-card shadow-neo-xs">
												<Pressable
													disabled={
														assignMutation.isPending
													}
													onPress={() =>
														void handleAssignStaff(
															member,
														)
													}
													accessibilityRole="button"
													accessibilityLabel={`Assign to ${
														member.username ||
														"moderator"
													}`}
													accessibilityState={{
														selected: isCurrent,
													}}
													className={`flex-row items-center justify-between gap-2 overflow-hidden border-2 border-border p-3 ${
														isCurrent
															? "bg-neo-green/20"
															: "bg-card active:bg-secondary"
													} ${
														assignMutation.isPending
															? "opacity-60"
															: ""
													}`}>
													<View className="min-w-0 flex-1 gap-1">
														<View className="flex-row flex-wrap items-center gap-1.5">
															<Text
																numberOfLines={
																	1
																}
																className="font-bold text-xs text-foreground">
																@
																{member.username ||
																	"moderator"}
																{isSelf
																	? " (YOU)"
																	: ""}
															</Text>
															<View className="border border-border bg-secondary px-1.5 py-0.5">
																<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
																	{
																		ROLE_LABELS[
																			member
																				.role
																		]
																	}
																</Text>
															</View>
															{member.guild ? (
																<GuildBadge
																	guildId={
																		member.guild
																	}
																	size="sm"
																/>
															) : null}
														</View>
														{member.display_name &&
														member.display_name !==
															member.username ? (
															<Text
																numberOfLines={
																	1
																}
																className="font-mono text-2xs text-muted-foreground">
																{
																	member.display_name
																}
															</Text>
														) : null}
													</View>

													{isCurrent ? (
														<View className="size-6 items-center justify-center border-2 border-border bg-primary">
															<Check
																size={13}
																color={
																	colors.primaryForeground
																}
																strokeWidth={3}
															/>
														</View>
													) : null}
												</Pressable>
											</View>
										);
									})}
								</View>
							)}
						</View>
					</View>
				</MobileSheet.Body>
			</MobileSheet>

			{/* Bulk Dismiss Confirmation Sheet */}
			<MobileSheet
				open={bulkConfirmOpen}
				onOpenChange={(open) => {
					if (!open && !bulkDismissMutation.isPending) {
						setBulkConfirmOpen(false);
					}
				}}
				size="full"
				title="BULK DISMISS REPORTS"
				subtitle={`${selectedGroups.length} TARGET${
					selectedGroups.length === 1 ? "" : "S"
				} · ${selectedReportIds.length} OPEN REPORT${
					selectedReportIds.length === 1 ? "" : "S"
				}`}>
				<MobileSheet.Body
					keyboardShouldPersistTaps="handled"
					contentContainerStyle={{ paddingBottom: 16 }}>
					<View className="gap-4 pt-1">
						<View className="bg-card shadow-neo-xs">
							<View className="gap-1.5 overflow-hidden border-2 border-border bg-secondary p-3">
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
									CONFIRM BULK DISMISSAL
								</Text>
								<Text className="font-mono text-xs leading-relaxed text-foreground">
									This will dismiss {selectedReportIds.length}{" "}
									open report
									{selectedReportIds.length === 1
										? ""
										: "s"}{" "}
									across {selectedGroups.length} target
									{selectedGroups.length === 1 ? "" : "s"},
									log each decision in the moderation audit
									trail, and notify reporters.
								</Text>
							</View>
						</View>

						{/* Internal Audit Note — Staff Only */}
						<View className="bg-card shadow-neo-sm">
							<View className="overflow-hidden border-2 border-border bg-card p-3">
								<View className="mb-2 flex-row items-center justify-between gap-2">
									<View className="flex-1 flex-row items-center gap-1.5">
										<Lock
											size={14}
											color={colors.foreground}
											strokeWidth={2.5}
										/>
										<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
											INTERNAL MOD NOTE — STAFF ONLY
										</Text>
									</View>
									<View className="border border-border bg-neo-yellow px-1.5 py-0.5">
										<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
											PRIVATE
										</Text>
									</View>
								</View>

								<TextInput
									value={bulkNote}
									onChangeText={setBulkNote}
									placeholder="Add internal audit context for this bulk dismissal (optional)..."
									placeholderTextColor={colors.placeholder}
									multiline
									maxLength={1000}
									editable={!bulkDismissMutation.isPending}
									accessibilityLabel="Internal moderator note, staff only"
									style={{
										minHeight: 84,
										textAlignVertical: "top",
									}}
									className="border-2 border-border bg-surface p-3 font-mono text-xs leading-relaxed text-foreground"
								/>

								<Text className="mt-1.5 font-mono text-2xs text-muted-foreground">
									Never sent to reporters or reported authors.
									Visible only to moderation staff.
								</Text>
							</View>
						</View>
					</View>
				</MobileSheet.Body>

				<MobileSheet.Footer className="pt-3 pb-2">
					<View className="flex-row gap-2">
						<NeoButton
							variant="outline"
							disabled={bulkDismissMutation.isPending}
							onPress={() => setBulkConfirmOpen(false)}>
							CANCEL
						</NeoButton>
						<NeoButton
							variant="primary"
							className="flex-1"
							loading={bulkDismissMutation.isPending}
							disabled={
								bulkDismissMutation.isPending ||
								selectedReportIds.length === 0
							}
							startContent={
								<XCircle
									size={15}
									color={colors.primaryForeground}
									strokeWidth={2.5}
								/>
							}
							onPress={() => void handleConfirmBulkDismiss()}>
							DISMISS {selectedReportIds.length} REPORT
							{selectedReportIds.length === 1 ? "" : "S"}
						</NeoButton>
					</View>
				</MobileSheet.Footer>
			</MobileSheet>

			<BulkActionPreviewSheet
				open={Boolean(bulkPreviewMode)}
				onOpenChange={(next) => {
					if (!next && !isBulkActionBusy) setBulkPreviewMode(null);
				}}
				title="PREVIEW BULK REPORT TRIAGE"
				actionLabel={
					bulkPreviewMode === "claim"
						? "CLAIM REPORTS"
						: "ESCALATE TO CASES"
				}
				description={
					bulkPreviewMode === "claim"
						? "Assign all selected open report groups to yourself and log each assignment in the audit trail."
						: "Create unified moderation cases in the Cases desk for each selected report group."
				}
				items={selectedGroups.map((group) => ({
					id: group.key,
					title: `${group.target_type.toUpperCase()} · ${
						group.target_author?.username
							? `@${group.target_author.username}`
							: "Unknown author"
					}`,
					subtitle:
						group.target_snippet?.trim() ||
						`${group.count} open report(s)`,
					badge: group.primary_reason.toUpperCase(),
				}))}
				confirmLabel={
					bulkPreviewMode === "claim"
						? `CLAIM ${selectedGroups.length}`
						: `OPEN ${selectedGroups.length} CASE${selectedGroups.length === 1 ? "" : "S"}`
				}
				isBusy={isBulkActionBusy}
				onConfirm={() => void handleConfirmBulkAction()}
			/>
		</View>
	);
});
