import { useAuthStore } from "@auth/store";
import {
	Briefcase,
	Clock,
	FileText,
	Flag,
	MessageSquarePlus,
	Scale,
	Search,
	Shield,
	ShieldAlert,
	UserCheck,
	X,
} from "lucide-react-native";
import { memo, useMemo, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	Text,
	TextInput,
	View,
} from "react-native";

import {
	MobileSheet,
	NeoBadge,
	type NeoBadgeVariant,
	NeoButton,
	NeoCard,
	NeoInput,
} from "@/components/ui";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import { useStaffModerators } from "@/features/moderation/hooks/useModeration";
import { formatRelativeTime } from "@/lib/date";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

import type {
	ModerationCase,
	ModerationCasePriority,
	ModerationCaseStatus,
} from "../cases-api";
import {
	useAddModerationCaseNote,
	useBulkUpdateModerationCases,
	useModerationCaseDetail,
	useModerationCases,
	useUpdateModerationCase,
} from "../hooks/useAdminCases";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import {
	pruneSelectionIds,
	selectAllIds,
	toggleSelectionId,
} from "../utils/bulk-selection";
import { AdminBulkBar } from "./AdminBulkBar";
import {
	AdminFilterChipRow,
	type AdminFilterOption,
} from "./AdminFilterChipRow";
import { BulkActionPreviewSheet } from "./BulkActionPreviewSheet";
import { UserSafetyTimelineModal } from "./UserSafetyTimelineModal";

const STATUS_OPTIONS: readonly AdminFilterOption<
	ModerationCaseStatus | "all"
>[] = [
	{ key: "open", label: "Open" },
	{ key: "in_review", label: "In Review" },
	{ key: "resolved", label: "Resolved" },
	{ key: "dismissed", label: "Dismissed" },
	{ key: "all", label: "All" },
];

const PRIORITY_OPTIONS: readonly AdminFilterOption<
	ModerationCasePriority | "all"
>[] = [
	{ key: "all", label: "All" },
	{ key: "urgent", label: "Urgent" },
	{ key: "high", label: "High" },
	{ key: "medium", label: "Medium" },
	{ key: "low", label: "Low" },
];

const ASSIGNEE_OPTIONS: readonly AdminFilterOption<
	"all" | "unassigned" | "mine"
>[] = [
	{ key: "all", label: "Everyone" },
	{ key: "unassigned", label: "Unassigned" },
	{ key: "mine", label: "Assigned To Me" },
];

const PRIORITY_BADGE: Record<
	ModerationCasePriority,
	{ label: string; variant: NeoBadgeVariant }
> = {
	urgent: { label: "URGENT", variant: "destructive" },
	high: { label: "HIGH", variant: "warning" },
	medium: { label: "MEDIUM", variant: "outline" },
	low: { label: "LOW", variant: "outline" },
};

const STATUS_BADGE: Record<
	ModerationCaseStatus,
	{ label: string; variant: NeoBadgeVariant }
> = {
	open: { label: "OPEN", variant: "destructive" },
	in_review: { label: "IN REVIEW", variant: "warning" },
	resolved: { label: "RESOLVED", variant: "green" },
	dismissed: { label: "DISMISSED", variant: "outline" },
};

function formatCaseAge(createdAt: string): string {
	const ms = Math.max(0, Date.now() - new Date(createdAt).getTime());
	const hours = Math.floor(ms / (1000 * 60 * 60));
	if (hours < 24) return `${hours}h old`;
	const days = Math.floor(hours / 24);
	return `${days}d old`;
}

type BulkCaseAction =
	| { type: "claim" }
	| { type: "status"; status: ModerationCaseStatus; label: string }
	| { type: "priority"; priority: ModerationCasePriority; label: string };

export const AdminCasesDesk = memo(function AdminCasesDesk() {
	const colors = useThemeColors();
	const user = useAuthStore((s) => s.user);
	const profile = useAuthStore((s) => s.profile);
	const currentUserId = user?.id;
	const isHouseMod = profile?.role === "house_mod";

	const [statusFilter, setStatusFilter] = useState<
		ModerationCaseStatus | "all"
	>("open");
	const [priorityFilter, setPriorityFilter] = useState<
		ModerationCasePriority | "all"
	>("all");
	const [assigneeFilter, setAssigneeFilter] = useState<
		"all" | "unassigned" | "mine"
	>("all");
	const [search, setSearch] = useState("");
	const debouncedSearch = useDebouncedValue(search.trim(), 250);

	const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
	const [noteDraft, setNoteDraft] = useState("");
	const [timelineUser, setTimelineUser] = useState<{
		id: string;
		username?: string | null;
	} | null>(null);

	const [selectedCaseIds, setSelectedCaseIds] = useState<string[]>([]);
	const [bulkPreviewAction, setBulkPreviewAction] =
		useState<BulkCaseAction | null>(null);

	const {
		data: cases = [],
		isLoading,
		refetch,
	} = useModerationCases({
		status: statusFilter,
		priority: priorityFilter,
		assignee: assigneeFilter,
		currentUserId,
		search: debouncedSearch,
	});

	const { data: caseDetail, isLoading: isDetailLoading } =
		useModerationCaseDetail(activeCaseId);
	const { data: staffMembers = [] } = useStaffModerators();

	const updateCaseMutation = useUpdateModerationCase();
	const bulkUpdateMutation = useBulkUpdateModerationCases();
	const addNoteMutation = useAddModerationCaseNote();

	const visibleIds = useMemo(() => cases.map((c) => c.id), [cases]);
	const validSelectedIds = useMemo(
		() => pruneSelectionIds(selectedCaseIds, visibleIds),
		[selectedCaseIds, visibleIds],
	);
	const selectedCases = useMemo(() => {
		const idSet = new Set(validSelectedIds);
		return cases.filter((c) => idSet.has(c.id));
	}, [cases, validSelectedIds]);

	const handleQuickClaim = async (item: ModerationCase) => {
		if (!currentUserId) return;
		try {
			await updateCaseMutation.mutateAsync({
				caseId: item.id,
				assignedTo: currentUserId,
				status: item.status === "open" ? "in_review" : item.status,
				guild: item.guild ?? null,
				subjectUserId: item.subject_user_id,
			});
			toast.success("Case claimed.", "CASE ASSIGNED");
		} catch {
			toast.error("Failed to claim case.");
		}
	};

	const handleSubmitNote = async () => {
		if (!activeCaseId || !noteDraft.trim() || addNoteMutation.isPending) {
			return;
		}
		try {
			await addNoteMutation.mutateAsync({
				caseId: activeCaseId,
				body: noteDraft,
				guild: caseDetail?.moderationCase.guild ?? null,
				subjectUserId: caseDetail?.moderationCase.subject_user_id,
			});
			setNoteDraft("");
			toast.success("Internal note added.", "SAVED");
		} catch {
			toast.error("Failed to add note.");
		}
	};

	const handleConfirmBulk = async () => {
		if (!bulkPreviewAction || validSelectedIds.length === 0) return;
		try {
			if (bulkPreviewAction.type === "claim") {
				if (!currentUserId) return;
				await bulkUpdateMutation.mutateAsync({
					caseIds: validSelectedIds,
					assignedTo: currentUserId,
					status: "in_review",
				});
			} else if (bulkPreviewAction.type === "status") {
				await bulkUpdateMutation.mutateAsync({
					caseIds: validSelectedIds,
					status: bulkPreviewAction.status,
				});
			} else {
				await bulkUpdateMutation.mutateAsync({
					caseIds: validSelectedIds,
					priority: bulkPreviewAction.priority,
				});
			}
			setBulkPreviewAction(null);
			setSelectedCaseIds([]);
			toast.success("Bulk case update applied.", "UPDATED");
		} catch {
			toast.error("Failed to apply bulk case update.");
		}
	};

	return (
		<View className="gap-4">
			{isHouseMod && profile?.guild ? (
				<View className="flex-row items-center gap-2 border-2 border-border bg-neo-yellow/20 p-3">
					<Shield
						size={16}
						color={colors.foreground}
						strokeWidth={2.4}
					/>
					<Text className="flex-1 font-bold text-xs text-foreground uppercase">
						SCOPED TO HOUSE{" "}
						{profile.guild.replace(/_/g, " ").toUpperCase()} CASES
					</Text>
				</View>
			) : null}

			<View className="flex-row items-center gap-2">
				<View className="flex-1">
					<NeoInput
						value={search}
						onChangeText={setSearch}
						placeholder="Search cases by title, subject, or assignee..."
						returnKeyType="search"
						autoCapitalize="none"
						autoCorrect={false}
						startContent={
							<Search
								size={15}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						}
						endContent={
							search.length > 0 ? (
								<Pressable
									onPress={() => setSearch("")}
									hitSlop={8}>
									<X
										size={15}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
								</Pressable>
							) : undefined
						}
					/>
				</View>
				<NeoButton
					size="sm"
					variant="outline"
					onPress={() => void refetch()}>
					REFRESH
				</NeoButton>
			</View>

			<View className="border-2 border-border bg-card shadow-neo">
				<AdminFilterChipRow
					label="Status"
					options={STATUS_OPTIONS}
					value={statusFilter}
					onSelect={setStatusFilter}
					isFirst
				/>
				<AdminFilterChipRow
					label="Priority"
					options={PRIORITY_OPTIONS}
					value={priorityFilter}
					onSelect={setPriorityFilter}
				/>
				<AdminFilterChipRow
					label="Assignee"
					options={ASSIGNEE_OPTIONS}
					value={assigneeFilter}
					onSelect={setAssigneeFilter}
				/>
			</View>

			{cases.length > 0 ? (
				<AdminBulkBar
					title="CASE BULK TRIAGE"
					summaryText={`${validSelectedIds.length} / ${cases.length} SELECTED`}
					selectedCount={validSelectedIds.length}
					selectableCount={cases.length}
					isBusy={bulkUpdateMutation.isPending}
					onSelectAll={() =>
						setSelectedCaseIds(selectAllIds(visibleIds))
					}
					onClear={() => setSelectedCaseIds([])}
					actions={
						<>
							<NeoButton
								size="sm"
								variant="outline"
								disabled={
									validSelectedIds.length === 0 ||
									bulkUpdateMutation.isPending
								}
								onPress={() =>
									setBulkPreviewAction({ type: "claim" })
								}>
								CLAIM
							</NeoButton>
							<NeoButton
								size="sm"
								variant="outline"
								disabled={
									validSelectedIds.length === 0 ||
									bulkUpdateMutation.isPending
								}
								onPress={() =>
									setBulkPreviewAction({
										type: "priority",
										priority: "urgent",
										label: "MARK URGENT",
									})
								}>
								URGENT
							</NeoButton>
							<NeoButton
								size="sm"
								variant="primary"
								disabled={
									validSelectedIds.length === 0 ||
									bulkUpdateMutation.isPending
								}
								onPress={() =>
									setBulkPreviewAction({
										type: "status",
										status: "resolved",
										label: "RESOLVE CASES",
									})
								}>
								RESOLVE
							</NeoButton>
						</>
					}
				/>
			) : null}

			{isLoading ? (
				<View className="items-center py-12">
					<ActivityIndicator size="large" color={colors.foreground} />
					<Text className="mt-2 font-mono text-xs text-muted-foreground uppercase">
						LOADING UNIFIED CASES...
					</Text>
				</View>
			) : cases.length === 0 ? (
				<NeoCard
					variant="default"
					className="items-center justify-center p-8 shadow-neo">
					<Briefcase
						size={32}
						color={colors.foreground}
						strokeWidth={2.2}
					/>
					<Text className="mt-2 font-display text-base text-foreground uppercase">
						NO MODERATION CASES
					</Text>
					<Text className="mt-1 max-w-sm text-center font-mono text-xs text-muted-foreground">
						Open a case from any grouped report to coordinate
						investigation, internal notes, priority, and resolution
						in one dossier.
					</Text>
				</NeoCard>
			) : (
				<View className="gap-3">
					{cases.map((item) => {
						const pBadge = PRIORITY_BADGE[item.priority];
						const sBadge = STATUS_BADGE[item.status];
						const isSelected = validSelectedIds.includes(item.id);
						const isAssignedToMe =
							Boolean(currentUserId) &&
							item.assigned_to === currentUserId;

						return (
							<NeoCard
								key={item.id}
								variant="default"
								className={`gap-3 p-4 shadow-neo ${
									isSelected ? "border-destructive" : ""
								}`}>
								<View className="flex-row items-start justify-between gap-2">
									<View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-1.5">
										<Pressable
											accessibilityRole="checkbox"
											accessibilityState={{
												checked: isSelected,
											}}
											onPress={() =>
												setSelectedCaseIds((prev) =>
													toggleSelectionId(
														prev,
														item.id,
													),
												)
											}
											className={`mr-1 size-6 items-center justify-center border-2 border-border ${
												isSelected
													? "bg-neo-green"
													: "bg-surface"
											}`}>
											{isSelected ? (
												<Text className="font-bold text-2xs text-neo-ink">
													✓
												</Text>
											) : null}
										</Pressable>
										<NeoBadge
											size="sm"
											variant={pBadge.variant}>
											{pBadge.label}
										</NeoBadge>
										<NeoBadge
											size="sm"
											variant={sBadge.variant}>
											{sBadge.label}
										</NeoBadge>
										{item.guild ? (
											<GuildBadge
												guildId={item.guild}
												size="sm"
											/>
										) : null}
									</View>

									<View className="flex-row items-center gap-1">
										<Clock
											size={12}
											color={colors.mutedForeground}
											strokeWidth={2.2}
										/>
										<Text className="font-mono text-2xs text-muted-foreground uppercase">
											{formatCaseAge(item.created_at)}
										</Text>
									</View>
								</View>

								<Pressable
									accessibilityRole="button"
									onPress={() => setActiveCaseId(item.id)}
									className="gap-1.5 active:opacity-80">
									<Text className="font-display text-lg leading-tight text-foreground uppercase">
										{item.title}
									</Text>
									<View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
										{item.subject_user?.username ? (
											<Text className="font-mono text-xs text-foreground">
												Subject: @
												{item.subject_user.username}
											</Text>
										) : null}
										<Text className="font-mono text-xs text-muted-foreground">
											Assignee:{" "}
											{item.assignee?.username
												? `@${item.assignee.username}`
												: "Unassigned"}
										</Text>
										<Text className="font-mono text-xs text-muted-foreground tabular-nums">
											{item.report_ids.length} report(s)
										</Text>
									</View>
								</Pressable>

								<View className="flex-row flex-wrap items-center gap-2 border-t border-border/30 pt-2.5">
									<NeoButton
										size="sm"
										variant="primary"
										onPress={() =>
											setActiveCaseId(item.id)
										}>
										OPEN DOSSIER
									</NeoButton>
									{!isAssignedToMe ? (
										<NeoButton
											size="sm"
											variant="outline"
											disabled={
												updateCaseMutation.isPending
											}
											onPress={() =>
												void handleQuickClaim(item)
											}>
											CLAIM CASE
										</NeoButton>
									) : null}
									{item.subject_user_id ? (
										<NeoButton
											size="sm"
											variant="outline"
											startContent={
												<ShieldAlert
													size={12}
													color={colors.foreground}
													strokeWidth={2.4}
												/>
											}
											onPress={() =>
												setTimelineUser({
													id: item.subject_user_id!,
													username:
														item.subject_user
															?.username,
												})
											}>
											TIMELINE
										</NeoButton>
									) : null}
								</View>
							</NeoCard>
						);
					})}
				</View>
			)}

			{/* Unified Case Dossier Modal */}
			<MobileSheet
				open={Boolean(activeCaseId)}
				onOpenChange={(next) => {
					if (!next) {
						setActiveCaseId(null);
						setNoteDraft("");
					}
				}}
				size="full"
				title={
					caseDetail?.moderationCase.title ||
					"MODERATION CASE // DOSSIER"
				}>
				<MobileSheet.Body contentContainerStyle={{ paddingBottom: 28 }}>
					{isDetailLoading || !caseDetail ? (
						<View className="items-center py-12">
							<ActivityIndicator
								size="small"
								color={colors.foreground}
							/>
						</View>
					) : (
						<View className="gap-4">
							{/* Case Controls */}
							<View className="gap-3 border-2 border-border bg-surface p-3.5 shadow-neo-xs">
								<View className="flex-row flex-wrap items-center justify-between gap-2">
									<View className="flex-row items-center gap-2">
										<NeoBadge
											size="sm"
											variant={
												PRIORITY_BADGE[
													caseDetail.moderationCase
														.priority
												].variant
											}>
											{
												PRIORITY_BADGE[
													caseDetail.moderationCase
														.priority
												].label
											}
										</NeoBadge>
										<NeoBadge
											size="sm"
											variant={
												STATUS_BADGE[
													caseDetail.moderationCase
														.status
												].variant
											}>
											{
												STATUS_BADGE[
													caseDetail.moderationCase
														.status
												].label
											}
										</NeoBadge>
									</View>
									<Text className="font-mono text-2xs text-muted-foreground">
										Opened{" "}
										{formatRelativeTime(
											caseDetail.moderationCase
												.created_at,
										)}
									</Text>
								</View>

								{caseDetail.moderationCase.subject_user_id ? (
									<View className="flex-row items-center justify-between gap-2 border-t border-border/30 pt-2.5">
										<Text className="font-mono text-xs text-foreground">
											Subject: @
											{caseDetail.moderationCase
												.subject_user?.username ||
												caseDetail.moderationCase
													.subject_user_id}
										</Text>
										<NeoButton
											size="sm"
											variant="outline"
											startContent={
												<ShieldAlert
													size={12}
													color={colors.foreground}
													strokeWidth={2.4}
												/>
											}
											onPress={() =>
												setTimelineUser({
													id: caseDetail
														.moderationCase
														.subject_user_id!,
													username:
														caseDetail
															.moderationCase
															.subject_user
															?.username,
												})
											}>
											SAFETY TIMELINE
										</NeoButton>
									</View>
								) : null}

								{/* Status Row */}
								<View>
									<Text className="mb-1.5 font-bold text-3xs tracking-wider text-muted-foreground uppercase">
										CASE STATUS
									</Text>
									<View className="flex-row flex-wrap gap-1.5">
										{(
											[
												"open",
												"in_review",
												"resolved",
												"dismissed",
											] as const
										).map((st) => (
											<Pressable
												key={st}
												disabled={
													updateCaseMutation.isPending
												}
												onPress={() =>
													void updateCaseMutation.mutateAsync(
														{
															caseId: caseDetail
																.moderationCase
																.id,
															status: st,
															guild: caseDetail
																.moderationCase
																.guild,
															subjectUserId:
																caseDetail
																	.moderationCase
																	.subject_user_id,
														},
													)
												}
												className={`border border-border px-2.5 py-1.5 ${
													caseDetail.moderationCase
														.status === st
														? "bg-primary"
														: "bg-card"
												}`}>
												<Text
													className={`font-bold text-3xs uppercase ${
														caseDetail
															.moderationCase
															.status === st
															? "text-primary-foreground"
															: "text-foreground"
													}`}>
													{st.replace(/_/g, " ")}
												</Text>
											</Pressable>
										))}
									</View>
								</View>

								{/* Priority Row */}
								<View>
									<Text className="mb-1.5 font-bold text-3xs tracking-wider text-muted-foreground uppercase">
										PRIORITY
									</Text>
									<View className="flex-row flex-wrap gap-1.5">
										{(
											[
												"low",
												"medium",
												"high",
												"urgent",
											] as const
										).map((pr) => (
											<Pressable
												key={pr}
												disabled={
													updateCaseMutation.isPending
												}
												onPress={() =>
													void updateCaseMutation.mutateAsync(
														{
															caseId: caseDetail
																.moderationCase
																.id,
															priority: pr,
															guild: caseDetail
																.moderationCase
																.guild,
															subjectUserId:
																caseDetail
																	.moderationCase
																	.subject_user_id,
														},
													)
												}
												className={`border border-border px-2.5 py-1.5 ${
													caseDetail.moderationCase
														.priority === pr
														? "bg-neo-yellow"
														: "bg-card"
												}`}>
												<Text
													className={`font-bold text-3xs uppercase ${
														caseDetail
															.moderationCase
															.priority === pr
															? "text-neo-ink"
															: "text-foreground"
													}`}>
													{pr}
												</Text>
											</Pressable>
										))}
									</View>
								</View>

								{/* Assignee Row */}
								<View>
									<Text className="mb-1.5 font-bold text-3xs tracking-wider text-muted-foreground uppercase">
										ASSIGNEE
									</Text>
									<View className="flex-row flex-wrap gap-1.5">
										<Pressable
											onPress={() =>
												void updateCaseMutation.mutateAsync(
													{
														caseId: caseDetail
															.moderationCase.id,
														assignedTo: null,
														guild: caseDetail
															.moderationCase
															.guild,
													},
												)
											}
											className={`border border-border px-2.5 py-1.5 ${
												!caseDetail.moderationCase
													.assigned_to
													? "bg-primary"
													: "bg-card"
											}`}>
											<Text
												className={`font-bold text-3xs uppercase ${
													!caseDetail.moderationCase
														.assigned_to
														? "text-primary-foreground"
														: "text-foreground"
												}`}>
												UNASSIGNED
											</Text>
										</Pressable>
										{staffMembers.map((staff) => {
											const isCurrent =
												caseDetail.moderationCase
													.assigned_to === staff.id;
											return (
												<Pressable
													key={staff.id}
													onPress={() =>
														void updateCaseMutation.mutateAsync(
															{
																caseId: caseDetail
																	.moderationCase
																	.id,
																assignedTo:
																	staff.id,
																guild: caseDetail
																	.moderationCase
																	.guild,
															},
														)
													}
													className={`flex-row items-center gap-1 border border-border px-2.5 py-1.5 ${
														isCurrent
															? "bg-neo-green"
															: "bg-card"
													}`}>
													<UserCheck
														size={11}
														color={
															isCurrent
																? colors.inkOnAccent
																: colors.foreground
														}
														strokeWidth={2.4}
													/>
													<Text
														className={`font-bold text-3xs uppercase ${
															isCurrent
																? "text-neo-ink"
																: "text-foreground"
														}`}>
														@
														{staff.username ||
															"staff"}
													</Text>
												</Pressable>
											);
										})}
									</View>
								</View>
							</View>

							{/* Internal Notes */}
							<View className="border-2 border-border bg-card p-3.5">
								<View className="mb-2 flex-row items-center gap-1.5">
									<MessageSquarePlus
										size={14}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										INTERNAL STAFF NOTES (
										{caseDetail.notes.length})
									</Text>
								</View>

								{caseDetail.notes.length > 0 ? (
									<View className="mb-3 gap-2">
										{caseDetail.notes.map((note) => (
											<View
												key={note.id}
												className="border border-border/50 bg-surface p-2.5">
												<View className="flex-row items-center justify-between gap-2">
													<Text className="font-bold text-2xs text-foreground">
														@
														{note.author
															?.username ||
															"staff"}
													</Text>
													<Text className="font-mono text-3xs text-muted-foreground">
														{formatRelativeTime(
															note.created_at,
														)}
													</Text>
												</View>
												<Text className="mt-1 font-mono text-xs leading-relaxed text-foreground">
													{note.body}
												</Text>
											</View>
										))}
									</View>
								) : (
									<Text className="mb-3 font-mono text-xs text-muted-foreground">
										No internal notes yet.
									</Text>
								)}

								<View className="gap-2">
									<TextInput
										value={noteDraft}
										onChangeText={setNoteDraft}
										placeholder="Add an internal investigation note..."
										placeholderTextColor={
											colors.mutedForeground
										}
										multiline
										className="min-h-16 border-2 border-border bg-surface p-2.5 font-mono text-xs text-foreground"
									/>
									<NeoButton
										size="sm"
										variant="primary"
										loading={addNoteMutation.isPending}
										disabled={
											!noteDraft.trim() ||
											addNoteMutation.isPending
										}
										onPress={() => void handleSubmitNote()}>
										ADD NOTE
									</NeoButton>
								</View>
							</View>

							{/* Linked Reports */}
							<View className="border-2 border-border bg-card p-3.5">
								<View className="mb-2 flex-row items-center gap-1.5">
									<Flag
										size={14}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										LINKED REPORTS (
										{caseDetail.reports.length})
									</Text>
								</View>
								{caseDetail.reports.length === 0 ? (
									<Text className="font-mono text-xs text-muted-foreground">
										No linked reports attached to this case.
									</Text>
								) : (
									<View className="gap-2">
										{caseDetail.reports.map((rep) => (
											<View
												key={rep.id}
												className="border border-border/40 bg-surface p-2.5">
												<View className="flex-row items-center justify-between gap-2">
													<Text className="font-bold text-2xs text-foreground uppercase">
														{rep.reason} ·{" "}
														{rep.target_type}
													</Text>
													<NeoBadge
														size="sm"
														variant="outline">
														{rep.status.toUpperCase()}
													</NeoBadge>
												</View>
												{rep.details ? (
													<Text className="mt-1 font-mono text-xs text-muted-foreground">
														{rep.details}
													</Text>
												) : null}
											</View>
										))}
									</View>
								)}
							</View>

							{/* Subject Recent Posts */}
							{caseDetail.subjectRecentPosts.length > 0 ? (
								<View className="border-2 border-border bg-card p-3.5">
									<View className="mb-2 flex-row items-center gap-1.5">
										<FileText
											size={14}
											color={colors.foreground}
											strokeWidth={2.4}
										/>
										<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
											RECENT SUBJECT POSTS (
											{
												caseDetail.subjectRecentPosts
													.length
											}
											)
										</Text>
									</View>
									<View className="gap-2">
										{caseDetail.subjectRecentPosts.map(
											(p) => (
												<View
													key={p.id}
													className="border border-border/40 bg-surface p-2.5">
													<Text
														numberOfLines={1}
														className="font-bold text-xs text-foreground">
														{p.title}
													</Text>
													{p.content ? (
														<Text
															numberOfLines={2}
															className="mt-0.5 font-mono text-2xs text-muted-foreground">
															{p.content}
														</Text>
													) : null}
												</View>
											),
										)}
									</View>
								</View>
							) : null}

							{/* Moderation Actions & Appeals */}
							<View className="border-2 border-border bg-card p-3.5">
								<View className="mb-2 flex-row items-center gap-1.5">
									<Scale
										size={14}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										HISTORY ({caseDetail.actions.length}{" "}
										ACTIONS · {caseDetail.appeals.length}{" "}
										APPEALS)
									</Text>
								</View>
								{caseDetail.actions.length === 0 &&
								caseDetail.appeals.length === 0 ? (
									<Text className="font-mono text-xs text-muted-foreground">
										No prior actions or appeals recorded.
									</Text>
								) : (
									<View className="gap-2">
										{caseDetail.actions
											.slice(0, 6)
											.map((act) => (
												<View
													key={act.id}
													className="border border-border/40 bg-surface p-2.5">
													<Text className="font-bold text-2xs text-foreground uppercase">
														{act.action.replace(
															/_/g,
															" ",
														)}
													</Text>
													<Text className="mt-0.5 font-mono text-2xs text-muted-foreground">
														{act.moderator_note ||
															act.public_explanation ||
															formatRelativeTime(
																act.created_at,
															)}
													</Text>
												</View>
											))}
										{caseDetail.appeals
											.slice(0, 4)
											.map((app) => (
												<View
													key={app.id}
													className="border border-border/40 bg-neo-yellow/15 p-2.5">
													<Text className="font-bold text-2xs text-foreground uppercase">
														APPEAL ({app.status})
													</Text>
													<Text className="mt-0.5 font-mono text-2xs text-muted-foreground">
														{app.reason}
													</Text>
												</View>
											))}
									</View>
								)}
							</View>
						</View>
					)}
				</MobileSheet.Body>
			</MobileSheet>

			<BulkActionPreviewSheet
				open={Boolean(bulkPreviewAction)}
				onOpenChange={(next) => {
					if (!next) setBulkPreviewAction(null);
				}}
				title="CONFIRM BULK CASE ACTION"
				actionLabel={
					bulkPreviewAction?.type === "claim"
						? "CLAIM SELECTED"
						: bulkPreviewAction?.label || "UPDATE"
				}
				description="Review the affected moderation cases below before applying this bulk update. All changes are logged to the audit trail."
				items={selectedCases.map((c) => ({
					id: c.id,
					title: c.title,
					subtitle: c.subject_user?.username
						? `@${c.subject_user.username}`
						: `${c.report_ids.length} linked report(s)`,
					badge: c.priority.toUpperCase(),
				}))}
				confirmLabel="APPLY UPDATE"
				isBusy={bulkUpdateMutation.isPending}
				onConfirm={() => void handleConfirmBulk()}
			/>

			<UserSafetyTimelineModal
				open={Boolean(timelineUser)}
				onOpenChange={(next) => {
					if (!next) setTimelineUser(null);
				}}
				userId={timelineUser?.id ?? null}
				username={timelineUser?.username}
			/>
		</View>
	);
});
