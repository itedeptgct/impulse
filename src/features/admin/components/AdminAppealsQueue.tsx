import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import {
	AlertTriangle,
	CheckCircle2,
	Clock,
	Eye,
	Lock,
	MessageSquareQuote,
	RefreshCw,
	Scale,
	Search,
	Shield,
	ShieldCheck,
	X,
	XCircle,
} from "lucide-react-native";
import { memo, useMemo, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";

import {
	NeoBadge,
	type NeoBadgeVariant,
	NeoButton,
	NeoCard,
	NeoInput,
} from "@/components/ui";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import type {
	AdminModerationAppeal,
	ModerationAppealStatus,
	ModerationAuditActionType,
} from "@/features/moderation/types";
import { formatRelativeTime } from "@/lib/date";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

import {
	useInfiniteAdminAppeals,
	useReviewModerationAppeal,
} from "../hooks/useAdmin";
import { useAdminViewMode } from "../hooks/useAdminViewMode";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import type { AdminAppealsSortBy } from "../types";
import {
	pruneSelectionIds,
	selectAllIds,
	toggleSelectionId,
} from "../utils/bulk-selection";
import { AdminAppealDetailModal } from "./AdminAppealDetailModal";
import { AdminBulkBar } from "./AdminBulkBar";
import {
	AdminFilterChipRow,
	type AdminFilterOption,
} from "./AdminFilterChipRow";
import { AdminResponsiveGrid } from "./AdminResponsiveGrid";
import { BulkActionPreviewSheet } from "./BulkActionPreviewSheet";

const STATUS_TABS: readonly AdminFilterOption<
	ModerationAppealStatus | "all"
>[] = [
	{ key: "pending", label: "Pending" },
	{ key: "approved", label: "Approved" },
	{ key: "rejected", label: "Rejected" },
	{ key: "all", label: "All" },
];

const APPEAL_ACTION_OPTIONS: readonly AdminFilterOption<
	ModerationAuditActionType | "all"
>[] = [
	{ key: "all", label: "All" },
	{ key: "warn", label: "Warn" },
	{ key: "restrict_1h", label: "Restrict 1h" },
	{ key: "restrict_6h", label: "Restrict 6h" },
	{ key: "restrict_24h", label: "Restrict 1d" },
	{ key: "restrict_3d", label: "Restrict 3d" },
	{ key: "restrict_7d", label: "Restrict 1w" },
	{ key: "remove_content", label: "Remove" },
];

const APPEAL_SORT_OPTIONS: readonly AdminFilterOption<AdminAppealsSortBy>[] = [
	{ key: "newest", label: "Newest" },
	{ key: "oldest", label: "Oldest" },
];

const ACTION_BADGE_CONFIG: Partial<
	Record<
		ModerationAuditActionType,
		{ label: string; variant: NeoBadgeVariant }
	>
> = {
	warn: { label: "WARNED", variant: "warning" },
	restrict_1h: { label: "RESTRICTED 1H", variant: "destructive" },
	restrict_6h: { label: "RESTRICTED 6H", variant: "destructive" },
	restrict_24h: { label: "RESTRICTED 1D", variant: "destructive" },
	restrict_3d: { label: "RESTRICTED 3D", variant: "destructive" },
	restrict_7d: { label: "RESTRICTED 1W", variant: "destructive" },
	remove_content: { label: "PURGED", variant: "primary" },
	dismiss: { label: "DISMISSED", variant: "outline" },
	lift_restriction: { label: "RESTRICTION LIFTED", variant: "green" },
};

const APPEAL_STATUS_BADGE: Record<
	ModerationAppealStatus,
	{ label: string; variant: NeoBadgeVariant }
> = {
	pending: { label: "PENDING", variant: "accent" },
	approved: { label: "APPROVED", variant: "green" },
	rejected: { label: "REJECTED", variant: "destructive" },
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

interface ReviewTarget {
	appeal: AdminModerationAppeal;
	decision: "approved" | "rejected" | null;
}

export const AdminAppealsQueue = memo(function AdminAppealsQueue() {
	const colors = useThemeColors();
	const { isDesktopWeb } = useResponsiveLayout();
	const { viewMode } = useAdminViewMode();
	const profile = useAuthStore((state) => state.profile);
	const userRole = profile?.role;
	const userGuild = profile?.guild;
	const isHouseMod = userRole === "house_mod";

	const [statusFilter, setStatusFilter] = useState<
		ModerationAppealStatus | "all"
	>("pending");
	const [actionFilter, setActionFilter] = useState<
		ModerationAuditActionType | "all"
	>("all");
	const [sortBy, setSortBy] = useState<AdminAppealsSortBy>("newest");
	const [search, setSearch] = useState("");
	const debouncedSearch = useDebouncedValue(search.trim(), 250);
	const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
	const [bulkMode, setBulkMode] = useState(false);
	const [selectedAppealIds, setSelectedAppealIds] = useState<string[]>([]);
	const [bulkPreviewDecision, setBulkPreviewDecision] = useState<
		"approved" | "rejected" | null
	>(null);
	const [bulkReviewNote, setBulkReviewNote] = useState("");
	const [isBulkReviewing, setIsBulkReviewing] = useState(false);

	const appealsQuery = useInfiniteAdminAppeals({
		status: statusFilter,
		actionFilter,
		sortBy,
		search: debouncedSearch,
	});
	const reviewMutation = useReviewModerationAppeal();

	const pendingAppealsData = useMemo(
		() => appealsQuery.data?.pages.flat() ?? [],
		[appealsQuery.data],
	);

	const pendingAppealIds = useMemo(
		() =>
			pendingAppealsData
				.filter((a) => a.status === "pending")
				.map((a) => a.id),
		[pendingAppealsData],
	);
	const validSelectedIds = useMemo(
		() => pruneSelectionIds(selectedAppealIds, pendingAppealIds),
		[selectedAppealIds, pendingAppealIds],
	);
	const selectedAppeals = useMemo(() => {
		const idSet = new Set(validSelectedIds);
		return pendingAppealsData.filter((a) => idSet.has(a.id));
	}, [pendingAppealsData, validSelectedIds]);

	const handleConfirmBulkDecision = async () => {
		if (!bulkPreviewDecision || selectedAppeals.length === 0) return;
		setIsBulkReviewing(true);
		try {
			await Promise.all(
				selectedAppeals.map((appeal) =>
					reviewMutation.mutateAsync({
						appealId: appeal.id,
						decision: bulkPreviewDecision,
						reviewNote: bulkReviewNote.trim() || undefined,
					}),
				),
			);
			toast.success(
				`${bulkPreviewDecision === "approved" ? "Approved" : "Rejected"} ${selectedAppeals.length} appeal(s).`,
				"BULK REVIEW COMPLETE",
			);
			setBulkPreviewDecision(null);
			setBulkReviewNote("");
			setSelectedAppealIds([]);
			setBulkMode(false);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to process selected appeals."),
			);
		} finally {
			setIsBulkReviewing(false);
		}
	};

	const appeals = useMemo(
		() => appealsQuery.data?.pages.flat() ?? [],
		[appealsQuery.data],
	);

	const isRefreshing =
		appealsQuery.isFetching && !appealsQuery.isFetchingNextPage;
	const hasActiveSearch = search.trim().length > 0;

	const openReviewModal = (
		appeal: AdminModerationAppeal,
		decision: "approved" | "rejected" | null = null,
	) => {
		triggerHaptic();
		setReviewTarget({
			appeal,
			decision,
		});
	};

	const closeReviewModal = () => {
		if (reviewMutation.isPending) return;
		setReviewTarget(null);
	};

	const handleSubmitReview = async (params: {
		appealId: string;
		decision: "approved" | "rejected";
		reviewNote?: string;
	}) => {
		triggerHaptic();
		try {
			const { restrictionLifted } = await reviewMutation.mutateAsync({
				appealId: params.appealId,
				decision: params.decision,
				reviewNote: params.reviewNote,
			});

			if (params.decision === "approved") {
				toast.success(
					restrictionLifted
						? "Appeal approved and user's active restriction has been lifted."
						: "Appeal approved and appellant has been notified.",
					"Appeal approved",
				);
			} else {
				toast.success(
					"Appeal rejected and appellant has been notified.",
					"Appeal rejected",
				);
			}

			setReviewTarget(null);
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to submit appeal decision."),
				"Review failed",
			);
		}
	};

	return (
		<View className="gap-4">
			{/* House-Mod Scoping Banner */}
			{isHouseMod && userGuild ? (
				<View className="bg-card shadow-neo-xs">
					<View className="flex-row items-center gap-2 overflow-hidden border-2 border-border bg-neo-yellow/20 p-3">
						<Shield
							size={16}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
						<Text className="flex-1 font-bold text-xs text-foreground uppercase">
							SCOPED TO HOUSE{" "}
							{userGuild.replace(/_/g, " ").toUpperCase()} APPEALS
						</Text>
					</View>
				</View>
			) : null}

			{/* Search Bar */}
			<NeoInput
				value={search}
				onChangeText={setSearch}
				placeholder="Search appellant username or appeal reason..."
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
							onPress={() => {
								triggerHaptic();
								setSearch("");
							}}
							hitSlop={8}
							accessibilityRole="button"
							accessibilityLabel="Clear appeals search">
							<X
								size={15}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
					) : undefined
				}
			/>

			{/* Status Tabs + Bulk Toggle + Refresh */}
			<View className="flex-row items-center justify-between gap-2">
				<ScrollView
					horizontal
					showsHorizontalScrollIndicator={false}
					contentContainerStyle={{ gap: 6 }}
					className="flex-1">
					{STATUS_TABS.map((tab) => {
						const isActive = statusFilter === tab.key;
						return (
							<NeoButton
								key={tab.key}
								size="sm"
								variant={isActive ? "primary" : "outline"}
								onPress={() => {
									triggerHaptic();
									setStatusFilter(tab.key);
									if (tab.key !== "pending") {
										setBulkMode(false);
										setSelectedAppealIds([]);
									}
								}}>
								{tab.label}
							</NeoButton>
						);
					})}
				</ScrollView>

				{statusFilter === "pending" && pendingAppealIds.length > 0 ? (
					<NeoButton
						size="sm"
						variant={bulkMode ? "primary" : "outline"}
						onPress={() => {
							triggerHaptic();
							setBulkMode((prev) => !prev);
							setSelectedAppealIds([]);
						}}>
						{bulkMode ? "DONE" : "BULK"}
					</NeoButton>
				) : null}

				<NeoButton
					size="sm"
					variant="outline"
					className="size-9 px-0"
					accessibilityLabel="Refresh appeals queue"
					loading={isRefreshing}
					onPress={() => {
						triggerHaptic();
						void appealsQuery.refetch();
					}}
					startContent={
						<RefreshCw
							size={14}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					}
				/>
			</View>

			{bulkMode && statusFilter === "pending" ? (
				<AdminBulkBar
					title="APPEALS BULK TRIAGE"
					summaryText={`${validSelectedIds.length} / ${pendingAppealIds.length} PENDING`}
					selectedCount={validSelectedIds.length}
					selectableCount={pendingAppealIds.length}
					isBusy={isBulkReviewing}
					onSelectAll={() =>
						setSelectedAppealIds(selectAllIds(pendingAppealIds))
					}
					onClear={() => setSelectedAppealIds([])}
					actions={
						<>
							<NeoButton
								size="sm"
								variant="primary"
								disabled={
									validSelectedIds.length === 0 ||
									isBulkReviewing
								}
								onPress={() => {
									setBulkReviewNote("");
									setBulkPreviewDecision("approved");
								}}>
								APPROVE ({validSelectedIds.length})
							</NeoButton>
							<NeoButton
								size="sm"
								variant="destructive"
								disabled={
									validSelectedIds.length === 0 ||
									isBulkReviewing
								}
								onPress={() => {
									setBulkReviewNote("");
									setBulkPreviewDecision("rejected");
								}}>
								REJECT ({validSelectedIds.length})
							</NeoButton>
						</>
					}
				/>
			) : null}

			{/* Action & Sort Filter Matrix */}
			<View className="bg-card shadow-neo">
				<View className="overflow-hidden border-2 border-border bg-card">
					<AdminFilterChipRow
						label="Action"
						options={APPEAL_ACTION_OPTIONS}
						value={actionFilter}
						onSelect={setActionFilter}
						isFirst
					/>
					<AdminFilterChipRow
						label="Sort"
						options={APPEAL_SORT_OPTIONS}
						value={sortBy}
						onSelect={setSortBy}
					/>
				</View>
			</View>

			{/* Queue List Content */}
			{appealsQuery.isLoading ? (
				<View className="items-center justify-center py-12">
					<ActivityIndicator size="large" color={colors.foreground} />
					<Text className="mt-3 font-mono text-xs text-muted-foreground uppercase">
						Loading moderation appeals...
					</Text>
				</View>
			) : appealsQuery.isError ? (
				<View className="bg-card shadow-neo">
					<View className="items-center gap-3 overflow-hidden border-2 border-destructive bg-card p-6">
						<AlertTriangle
							size={30}
							color={colors.destructive}
							strokeWidth={2.4}
						/>
						<Text className="font-display text-base text-foreground uppercase">
							APPEALS LOAD FAILED
						</Text>
						<Text className="text-center font-mono text-xs text-muted-foreground">
							{getErrorMessage(
								appealsQuery.error,
								"Could not load moderation appeals.",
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
							onPress={() => {
								triggerHaptic();
								void appealsQuery.refetch();
							}}>
							RETRY
						</NeoButton>
					</View>
				</View>
			) : appeals.length === 0 ? (
				<NeoCard
					variant="default"
					className="items-center justify-center p-8 text-center shadow-neo">
					<Scale
						size={34}
						color={colors.foreground}
						strokeWidth={2.2}
					/>
					<Text className="mt-2 font-display text-base text-foreground uppercase">
						{hasActiveSearch
							? "NO MATCHING APPEALS"
							: "APPEALS QUEUE CLEAR"}
					</Text>
					<Text className="mt-1 max-w-xs text-center font-mono text-xs text-muted-foreground">
						{hasActiveSearch
							? "No moderation appeals match your current search query."
							: `No ${
									statusFilter === "all" ? "" : statusFilter
								} moderation appeals found.`}
					</Text>
					{hasActiveSearch ? (
						<View className="mt-4">
							<NeoButton
								size="sm"
								variant="outline"
								onPress={() => {
									triggerHaptic();
									setSearch("");
								}}>
								CLEAR SEARCH
							</NeoButton>
						</View>
					) : null}
				</NeoCard>
			) : (
				<View className="gap-3">
					<AdminResponsiveGrid>
						{appeals.map((appeal, idx) => {
							const statusBadge =
								APPEAL_STATUS_BADGE[appeal.status];
							const actionBadge = appeal.action
								? (ACTION_BADGE_CONFIG[
										appeal.action.action
									] ?? {
										label: appeal.action.action
											.replace(/_/g, " ")
											.toUpperCase(),
										variant: "outline" as NeoBadgeVariant,
									})
								: null;
							const isSelected = validSelectedIds.includes(
								appeal.id,
							);
							const canSelectForBulk =
								bulkMode && appeal.status === "pending";
							const guildId =
								appeal.appellant?.guild ??
								appeal.action?.guild ??
								null;
							const appellantHandle =
								appeal.appellant?.username || "member";
							const reviewerHandle =
								appeal.reviewer?.username || "staff";

							if (viewMode === "list") {
								return (
									<View
										key={appeal.id}
										className={`gap-2.5 bg-card px-4 py-3 ${
											idx < appeals.length - 1
												? "border-b-2 border-border"
												: ""
										} ${
											isDesktopWeb
												? "flex-row items-center justify-between gap-4"
												: ""
										}`}>
										<Pressable
											onPress={() =>
												openReviewModal(appeal, null)
											}
											className="min-w-0 flex-1 active:opacity-80">
											<View className="flex-row flex-wrap items-center gap-1.5">
												<Text className="font-bold text-sm text-foreground">
													@{appellantHandle}
												</Text>
												{guildId ? (
													<GuildBadge
														guildId={guildId}
														size="sm"
													/>
												) : null}
												<NeoBadge
													size="sm"
													variant={
														statusBadge.variant
													}>
													{statusBadge.label}
												</NeoBadge>
												{actionBadge ? (
													<NeoBadge
														size="sm"
														variant={
															actionBadge.variant
														}>
														{actionBadge.label}
													</NeoBadge>
												) : null}
												<Text className="font-mono text-2xs text-muted-foreground">
													{formatRelativeTime(
														appeal.created_at,
													)}
												</Text>
											</View>
											<Text
												numberOfLines={1}
												className="mt-1 font-mono text-xs text-muted-foreground">
												{appeal.reason}
											</Text>
										</Pressable>

										<View className="flex-row flex-wrap items-center gap-1.5">
											<NeoButton
												size="sm"
												variant="outline"
												startContent={
													<Eye
														size={13}
														color={
															colors.foreground
														}
														strokeWidth={2.4}
													/>
												}
												onPress={() =>
													openReviewModal(
														appeal,
														null,
													)
												}>
												Inspect
											</NeoButton>
											{appeal.status === "pending" ? (
												<>
													<NeoButton
														size="sm"
														variant="primary"
														disabled={
															reviewMutation.isPending
														}
														onPress={() =>
															openReviewModal(
																appeal,
																"approved",
															)
														}>
														Approve
													</NeoButton>
													<NeoButton
														size="sm"
														variant="destructive"
														disabled={
															reviewMutation.isPending
														}
														onPress={() =>
															openReviewModal(
																appeal,
																"rejected",
															)
														}>
														Reject
													</NeoButton>
												</>
											) : null}
										</View>
									</View>
								);
							}

							return (
								<NeoCard
									key={appeal.id}
									variant="default"
									className="gap-3 p-4 shadow-neo">
									{/* Header: Appellant + Guild + Timestamp + Status */}
									<View className="flex-row items-start justify-between gap-2">
										<View className="min-w-0 flex-1 gap-1.5">
											<View className="flex-row flex-wrap items-center gap-1.5">
												{canSelectForBulk ? (
													<Pressable
														accessibilityRole="checkbox"
														accessibilityState={{
															checked: isSelected,
														}}
														onPress={() =>
															setSelectedAppealIds(
																(prev) =>
																	toggleSelectionId(
																		prev,
																		appeal.id,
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
												) : null}
												<Text
													numberOfLines={1}
													className="font-bold text-sm text-foreground">
													@{appellantHandle}
												</Text>
												{guildId ? (
													<GuildBadge
														guildId={guildId}
														size="sm"
													/>
												) : null}
											</View>
											<View className="flex-row flex-wrap items-center gap-1.5">
												<NeoBadge
													size="sm"
													variant={
														statusBadge.variant
													}>
													{statusBadge.label}
												</NeoBadge>
												{actionBadge ? (
													<NeoBadge
														size="sm"
														variant={
															actionBadge.variant
														}>
														{actionBadge.label}
													</NeoBadge>
												) : null}
											</View>
										</View>

										<View className="flex-row items-center gap-1">
											<Clock
												size={12}
												color={colors.foreground}
												strokeWidth={2.2}
											/>
											<Text className="font-mono text-xs text-muted-foreground">
												{formatRelativeTime(
													appeal.created_at,
												)}
											</Text>
										</View>
									</View>

									{/* Appeal Reason */}
									<View className="border-2 border-border bg-surface p-3">
										<View className="mb-1 flex-row items-center gap-1.5">
											<MessageSquareQuote
												size={13}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text className="font-bold text-3xs tracking-wider text-muted-foreground uppercase">
												APPEAL STATEMENT
											</Text>
										</View>
										<Text className="font-mono text-xs leading-relaxed text-foreground">
											{appeal.reason}
										</Text>
									</View>

									{/* Original Public Explanation */}
									{appeal.action?.public_explanation ? (
										<View className="border-2 border-border bg-secondary p-3">
											<Text className="mb-1 font-bold text-3xs tracking-wider text-muted-foreground uppercase">
												ORIGINAL PUBLIC EXPLANATION
											</Text>
											<Text className="font-mono text-xs leading-relaxed text-foreground">
												{
													appeal.action
														.public_explanation
												}
											</Text>
										</View>
									) : null}

									{/* Internal Moderator Note */}
									{appeal.action?.moderator_note ? (
										<View className="border-2 border-border bg-neo-yellow/20 p-3">
											<View className="mb-1 flex-row items-center gap-1.5">
												<Lock
													size={12}
													color={colors.foreground}
													strokeWidth={2.4}
												/>
												<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
													INTERNAL MOD NOTE
												</Text>
											</View>
											<Text className="font-mono text-xs leading-relaxed text-foreground">
												{appeal.action.moderator_note}
											</Text>
										</View>
									) : null}

									{/* Pending Actions OR Reviewed Info */}
									{appeal.status === "pending" ? (
										<View className="flex-row gap-2 border-t-2 border-border pt-3">
											<NeoButton
												size="sm"
												variant="outline"
												startContent={
													<Eye
														size={14}
														color={
															colors.foreground
														}
														strokeWidth={2.4}
													/>
												}
												onPress={() =>
													openReviewModal(
														appeal,
														null,
													)
												}>
												Review
											</NeoButton>
											<NeoButton
												size="sm"
												variant="primary"
												className="flex-1"
												disabled={
													reviewMutation.isPending
												}
												startContent={
													<CheckCircle2
														size={14}
														color={
															colors.primaryForeground
														}
														strokeWidth={2.5}
													/>
												}
												onPress={() =>
													openReviewModal(
														appeal,
														"approved",
													)
												}>
												Approve
											</NeoButton>
											<NeoButton
												size="sm"
												variant="destructive"
												className="flex-1"
												disabled={
													reviewMutation.isPending
												}
												startContent={
													<XCircle
														size={14}
														color={
															colors.destructiveForeground
														}
														strokeWidth={2.5}
													/>
												}
												onPress={() =>
													openReviewModal(
														appeal,
														"rejected",
													)
												}>
												Reject
											</NeoButton>
										</View>
									) : (
										<View className="gap-2 border-t-2 border-border pt-3">
											<View className="flex-row items-center justify-between gap-2">
												<View className="flex-row items-center gap-1.5">
													<ShieldCheck
														size={13}
														color={
															colors.foreground
														}
														strokeWidth={2.4}
													/>
													<Text className="font-bold text-xs text-foreground uppercase">
														REVIEWED BY @
														{reviewerHandle}
													</Text>
												</View>
												{appeal.reviewed_at ? (
													<Text className="font-mono text-xs text-muted-foreground">
														{formatRelativeTime(
															appeal.reviewed_at,
														)}
													</Text>
												) : null}
											</View>
											{appeal.review_note ? (
												<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
													Note: {appeal.review_note}
												</Text>
											) : null}
											<NeoButton
												size="sm"
												variant="outline"
												startContent={
													<Eye
														size={13}
														color={
															colors.foreground
														}
														strokeWidth={2.4}
													/>
												}
												onPress={() =>
													openReviewModal(
														appeal,
														null,
													)
												}>
												View Full Appeal
											</NeoButton>
										</View>
									)}
								</NeoCard>
							);
						})}
					</AdminResponsiveGrid>

					{appealsQuery.hasNextPage ? (
						<NeoButton
							size="md"
							variant="outline"
							className="w-full"
							loading={appealsQuery.isFetchingNextPage}
							disabled={appealsQuery.isFetchingNextPage}
							onPress={() => {
								triggerHaptic();
								void appealsQuery.fetchNextPage();
							}}>
							LOAD MORE
						</NeoButton>
					) : null}
				</View>
			)}

			{/* Full Appeal Review Modal */}
			<AdminAppealDetailModal
				appeal={reviewTarget?.appeal ?? null}
				open={Boolean(reviewTarget)}
				initialDecision={reviewTarget?.decision ?? null}
				onClose={closeReviewModal}
				onSubmitDecision={handleSubmitReview}
				isSubmitting={reviewMutation.isPending}
			/>

			<BulkActionPreviewSheet
				open={Boolean(bulkPreviewDecision)}
				onOpenChange={(next) => {
					if (!next && !isBulkReviewing) {
						setBulkPreviewDecision(null);
					}
				}}
				title="PREVIEW BULK APPEAL REVIEW"
				actionLabel={
					bulkPreviewDecision === "approved"
						? "APPROVE APPEALS"
						: "REJECT APPEALS"
				}
				description={
					bulkPreviewDecision === "approved"
						? "Approved appeals on active 24h/7d restrictions automatically lift the restriction, notify appellants, and write audit entries."
						: "Rejected appeals remain upheld, appellants are notified, and each decision is written to the audit trail."
				}
				items={selectedAppeals.map((a) => ({
					id: a.id,
					title: `@${a.appellant?.username || "member"}`,
					subtitle: a.reason,
					badge: a.action?.action?.replace(/_/g, " ").toUpperCase(),
				}))}
				confirmLabel={
					bulkPreviewDecision === "approved"
						? `APPROVE ${selectedAppeals.length}`
						: `REJECT ${selectedAppeals.length}`
				}
				confirmVariant={
					bulkPreviewDecision === "rejected"
						? "destructive"
						: "primary"
				}
				isBusy={isBulkReviewing}
				extraContent={
					<TextInput
						value={bulkReviewNote}
						onChangeText={setBulkReviewNote}
						placeholder="Optional review note applied to selected appeals..."
						placeholderTextColor={colors.placeholder}
						multiline
						maxLength={300}
						className="min-h-18 border-2 border-border bg-surface p-3 font-mono text-xs text-foreground"
					/>
				}
				onConfirm={() => void handleConfirmBulkDecision()}
			/>
		</View>
	);
});
