import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import {
	AlertTriangle,
	CheckCircle2,
	Clock,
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
import { useMemo, useState } from "react";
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

import {
	MobileSheet,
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
import { toast } from "@/lib/toast";

import {
	useInfiniteAdminAppeals,
	useReviewModerationAppeal,
} from "../hooks/useAdmin";
import { AdminResponsiveGrid } from "./AdminResponsiveGrid";

const STATUS_TABS: readonly {
	key: ModerationAppealStatus | "all";
	label: string;
}[] = [
	{ key: "pending", label: "Pending" },
	{ key: "approved", label: "Approved" },
	{ key: "rejected", label: "Rejected" },
	{ key: "all", label: "All" },
];

const ACTION_BADGE_CONFIG: Record<
	ModerationAuditActionType,
	{ label: string; variant: NeoBadgeVariant }
> = {
	warn: { label: "WARNED", variant: "warning" },
	restrict_24h: { label: "RESTRICTED 24H", variant: "destructive" },
	restrict_7d: { label: "RESTRICTED 7D", variant: "destructive" },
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

function isRestrictionActionType(
	action?: ModerationAuditActionType | null,
): boolean {
	return action === "restrict_24h" || action === "restrict_7d";
}

function hasActiveRestriction(restrictedUntil?: string | null): boolean {
	if (!restrictedUntil) return false;
	const ts = new Date(restrictedUntil).getTime();
	return !Number.isNaN(ts) && ts > Date.now();
}

interface ReviewTarget {
	appeal: AdminModerationAppeal;
	decision: "approved" | "rejected";
	hasActiveRestriction: boolean;
}

export function AdminAppealsQueue() {
	const profile = useAuthStore((state) => state.profile);
	const userRole = profile?.role;
	const userGuild = profile?.guild;
	const isHouseMod = userRole === "house_mod";

	const [statusFilter, setStatusFilter] = useState<
		ModerationAppealStatus | "all"
	>("pending");
	const [search, setSearch] = useState("");
	const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null);
	const [reviewNote, setReviewNote] = useState("");

	const appealsQuery = useInfiniteAdminAppeals({
		status: statusFilter,
		search: search.trim(),
	});
	const reviewMutation = useReviewModerationAppeal();

	const appeals = useMemo(
		() => appealsQuery.data?.pages.flat() ?? [],
		[appealsQuery.data],
	);

	const isRefreshing =
		appealsQuery.isFetching && !appealsQuery.isFetchingNextPage;
	const hasActiveSearch = search.trim().length > 0;

	const openReviewSheet = (
		appeal: AdminModerationAppeal,
		decision: "approved" | "rejected",
	) => {
		triggerHaptic();
		setReviewNote("");
		setReviewTarget({
			appeal,
			decision,
			hasActiveRestriction: hasActiveRestriction(
				appeal.appellant?.restricted_until,
			),
		});
	};

	const closeReviewSheet = () => {
		if (reviewMutation.isPending) return;
		setReviewTarget(null);
		setReviewNote("");
	};

	const handleSubmitReview = async () => {
		if (!reviewTarget) return;
		triggerHaptic();

		const { appeal, decision } = reviewTarget;

		try {
			const { restrictionLifted } = await reviewMutation.mutateAsync({
				appealId: appeal.id,
				decision,
				reviewNote: reviewNote.trim() || undefined,
			});

			if (decision === "approved") {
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
			setReviewNote("");
		} catch (error) {
			toast.error(
				getErrorMessage(error, "Failed to submit appeal decision."),
				"Review failed",
			);
		}
	};

	const targetActionIsRestriction = isRestrictionActionType(
		reviewTarget?.appeal.action?.action,
	);
	const targetHasActiveRestriction = Boolean(
		reviewTarget?.hasActiveRestriction,
	);
	const showRestrictionLiftNotice =
		reviewTarget?.decision === "approved" &&
		targetActionIsRestriction &&
		targetHasActiveRestriction;

	return (
		<View className="gap-4">
			{/* House-Mod Scoping Banner */}
			{isHouseMod && userGuild ? (
				<View className="bg-card shadow-neo-xs">
					<View className="flex-row items-center gap-2 overflow-hidden border-2 border-border bg-neo-yellow/20 p-3">
						<Shield size={16} color="#000000" strokeWidth={2.4} />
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
					<Search size={15} color="#000000" strokeWidth={2.5} />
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
							<X size={15} color="#000000" strokeWidth={2.5} />
						</Pressable>
					) : undefined
				}
			/>

			{/* Status Tabs + Refresh */}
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
								}}>
								{tab.label}
							</NeoButton>
						);
					})}
				</ScrollView>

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
							color="#000000"
							strokeWidth={2.5}
						/>
					}
				/>
			</View>

			{/* Queue List Content */}
			{appealsQuery.isLoading ? (
				<View className="items-center justify-center py-12">
					<ActivityIndicator size="large" color="#000000" />
					<Text className="mt-3 font-mono text-xs text-muted-foreground uppercase">
						Loading moderation appeals...
					</Text>
				</View>
			) : appealsQuery.isError ? (
				<View className="bg-card shadow-neo">
					<View className="items-center gap-3 overflow-hidden border-2 border-destructive bg-card p-6">
						<AlertTriangle
							size={30}
							color="#ff2a00"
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
									color="#000000"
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
					<Scale size={34} color="#000000" strokeWidth={2.2} />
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
						{appeals.map((appeal) => {
							const statusBadge =
								APPEAL_STATUS_BADGE[appeal.status];
							const actionBadge = appeal.action
								? ACTION_BADGE_CONFIG[appeal.action.action]
								: null;
							const guildId =
								appeal.appellant?.guild ??
								appeal.action?.guild ??
								null;
							const appellantHandle =
								appeal.appellant?.username || "student";
							const reviewerHandle =
								appeal.reviewer?.username || "staff";

							return (
								<NeoCard
									key={appeal.id}
									variant="default"
									className="gap-3 p-4 shadow-neo">
									{/* Header: Appellant + Guild + Timestamp + Status */}
									<View className="flex-row items-start justify-between gap-2">
										<View className="min-w-0 flex-1 gap-1.5">
											<View className="flex-row flex-wrap items-center gap-1.5">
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
												color="#000000"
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
												color="#000000"
												strokeWidth={2.4}
											/>
											<Text className="font-bold text-[10px] tracking-wider text-muted-foreground uppercase">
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
											<Text className="mb-1 font-bold text-[10px] tracking-wider text-muted-foreground uppercase">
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
													color="#000000"
													strokeWidth={2.4}
												/>
												<Text className="font-bold text-[10px] tracking-wider text-foreground uppercase">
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
												variant="primary"
												className="flex-1"
												disabled={
													reviewMutation.isPending
												}
												startContent={
													<CheckCircle2
														size={14}
														color="#faf9f5"
														strokeWidth={2.5}
													/>
												}
												onPress={() =>
													openReviewSheet(
														appeal,
														"approved",
													)
												}>
												Approve Appeal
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
														color="#ffffff"
														strokeWidth={2.5}
													/>
												}
												textClassName="text-primary-foreground"
												onPress={() =>
													openReviewSheet(
														appeal,
														"rejected",
													)
												}>
												Reject Appeal
											</NeoButton>
										</View>
									) : (
										<View className="gap-1.5 border-t-2 border-border pt-3">
											<View className="flex-row items-center justify-between gap-2">
												<View className="flex-row items-center gap-1.5">
													<ShieldCheck
														size={13}
														color="#000000"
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

			{/* Review Appeal Decision Sheet */}
			<MobileSheet
				open={Boolean(reviewTarget)}
				onOpenChange={(open) => {
					if (!open) closeReviewSheet();
				}}
				size="full"
				title={
					reviewTarget?.decision === "approved"
						? "APPROVE APPEAL"
						: "REJECT APPEAL"
				}
				subtitle={
					reviewTarget
						? `@${reviewTarget.appeal.appellant?.username || "student"} · ${
								reviewTarget.appeal.action
									? ACTION_BADGE_CONFIG[
											reviewTarget.appeal.action.action
										].label
									: "APPEAL"
							}`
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
							{showRestrictionLiftNotice ? (
								<View className="bg-card shadow-neo-xs">
									<View className="gap-1.5 overflow-hidden border-2 border-border bg-neo-green/20 p-3">
										<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
											{targetHasActiveRestriction
												? "ACTIVE RESTRICTION WILL BE LIFTED"
												: "RESTRICTION LIFT INCLUDED"}
										</Text>
										<Text className="font-mono text-xs leading-relaxed text-foreground">
											{targetHasActiveRestriction
												? `Approving this appeal will automatically lift @${
														reviewTarget?.appeal
															.appellant
															?.username ||
														"student"
													}'s active posting restriction and record a lift_restriction entry in the audit log.`
												: "Approving this appeal will automatically clear any remaining posting restriction from this action and log a lift_restriction audit entry."}
										</Text>
									</View>
								</View>
							) : null}

							<View className="bg-card shadow-neo-xs">
								<View className="gap-1.5 overflow-hidden border-2 border-border bg-secondary p-3">
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										APPEAL REASON
									</Text>
									<Text className="font-mono text-xs leading-relaxed text-foreground">
										{reviewTarget?.appeal.reason}
									</Text>
								</View>
							</View>

							<View className="bg-card shadow-neo-sm">
								<View className="overflow-hidden border-2 border-border bg-card p-3">
									<Text className="mb-2 font-bold text-xs tracking-wider text-foreground uppercase">
										REVIEW NOTE (OPTIONAL)
									</Text>
									<TextInput
										value={reviewNote}
										onChangeText={setReviewNote}
										placeholder={
											reviewTarget?.decision ===
											"approved"
												? "Explain why this appeal is being approved (optional)..."
												: "Explain why this appeal is being rejected (optional)..."
										}
										placeholderTextColor="rgba(0, 0, 0, 0.45)"
										multiline
										maxLength={1000}
										editable={!reviewMutation.isPending}
										accessibilityLabel="Optional appeal review note"
										style={{
											minHeight: 88,
											textAlignVertical: "top",
										}}
										className="border-2 border-border bg-surface p-3 font-mono text-xs leading-relaxed text-foreground"
									/>
									<Text className="mt-1.5 font-mono text-xs text-muted-foreground">
										Included in the outcome notification
										sent to the appellant.
									</Text>
								</View>
							</View>
						</View>
					</MobileSheet.Body>

					<MobileSheet.Footer className="pt-3 pb-2">
						<View className="flex-row gap-2">
							<NeoButton
								variant="outline"
								disabled={reviewMutation.isPending}
								onPress={closeReviewSheet}>
								CANCEL
							</NeoButton>
							<NeoButton
								variant={
									reviewTarget?.decision === "approved"
										? "primary"
										: "destructive"
								}
								className="flex-1"
								loading={reviewMutation.isPending}
								disabled={reviewMutation.isPending}
								textClassName={
									reviewTarget?.decision === "rejected"
										? "text-primary-foreground"
										: undefined
								}
								startContent={
									reviewTarget?.decision === "approved" ? (
										<CheckCircle2
											size={15}
											color="#faf9f5"
											strokeWidth={2.5}
										/>
									) : (
										<XCircle
											size={15}
											color="#ffffff"
											strokeWidth={2.5}
										/>
									)
								}
								onPress={() => void handleSubmitReview()}>
								{reviewTarget?.decision === "approved"
									? "CONFIRM APPROVE"
									: "CONFIRM REJECT"}
							</NeoButton>
						</View>
					</MobileSheet.Footer>
				</KeyboardAvoidingView>
			</MobileSheet>
		</View>
	);
}
