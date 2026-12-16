import { formatRelativeTime } from "@lib/date";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import {
	ArrowUpRight,
	Briefcase,
	CheckCircle,
	CheckSquare,
	ChevronDown,
	ChevronUp,
	Eye,
	FileText,
	Flag,
	MessageSquare,
	Shield,
	ShieldAlert,
	Square,
	User,
	UserCheck,
	UserPlus,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import {
	GroupedModerationReport,
	ModerationActionType,
	ReportReason,
	ReportStatus,
} from "@/features/moderation/types";
import { useThemeColors } from "@/theme";

export interface GroupedReportCardProps {
	group: GroupedModerationReport;
	currentUserId?: string | null;
	canAssignOthers?: boolean;
	isBusy?: boolean;
	bulkMode?: boolean;
	isSelected?: boolean;
	compact?: boolean;
	isLast?: boolean;
	onToggleSelect?: (group: GroupedModerationReport) => void;
	onInspectContext: (group: GroupedModerationReport) => void;
	onOpenDecision: (group: GroupedModerationReport) => void;
	onClaimToggle: (group: GroupedModerationReport) => void;
	onAssignOther?: (group: GroupedModerationReport) => void;
	onOpenCase?: (group: GroupedModerationReport) => void;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

const REASON_META: Record<
	ReportReason,
	{ label: string; containerClass: string; textClass: string }
> = {
	spam: {
		label: "SPAM",
		containerClass: "bg-neo-yellow",
		textClass: "text-neo-ink",
	},
	harassment: {
		label: "HARASSMENT",
		containerClass: "bg-destructive",
		textClass: "text-destructive-solid-foreground",
	},
	misinformation: {
		label: "MISINFO",
		containerClass: "bg-neo-magenta",
		textClass: "text-white",
	},
	inappropriate: {
		label: "INAPPROPRIATE",
		containerClass: "bg-destructive",
		textClass: "text-destructive-solid-foreground",
	},
	other: {
		label: "OTHER",
		containerClass: "bg-secondary",
		textClass: "text-foreground",
	},
};

const STATUS_META: Record<
	ReportStatus,
	{ label: string; containerClass: string; textClass: string }
> = {
	open: {
		label: "OPEN",
		containerClass: "bg-neo-yellow",
		textClass: "text-neo-ink",
	},
	resolved: {
		label: "RESOLVED",
		containerClass: "bg-neo-green",
		textClass: "text-neo-ink",
	},
	dismissed: {
		label: "DISMISSED",
		containerClass: "bg-secondary",
		textClass: "text-foreground",
	},
};

const ACTION_META: Record<
	ModerationActionType,
	{ label: string; containerClass: string; textClass: string }
> = {
	dismiss: {
		label: "DISMISSED",
		containerClass: "bg-secondary",
		textClass: "text-foreground",
	},
	warn: {
		label: "WARNED",
		containerClass: "bg-neo-yellow",
		textClass: "text-neo-ink",
	},
	restrict_1h: {
		label: "RESTRICTED 1H",
		containerClass: "bg-neo-magenta",
		textClass: "text-white",
	},
	restrict_6h: {
		label: "RESTRICTED 6H",
		containerClass: "bg-neo-magenta",
		textClass: "text-white",
	},
	restrict_24h: {
		label: "RESTRICTED 1D",
		containerClass: "bg-neo-magenta",
		textClass: "text-white",
	},
	restrict_3d: {
		label: "RESTRICTED 3D",
		containerClass: "bg-destructive",
		textClass: "text-destructive-solid-foreground",
	},
	restrict_7d: {
		label: "RESTRICTED 1W",
		containerClass: "bg-destructive",
		textClass: "text-destructive-solid-foreground",
	},
	remove_content: {
		label: "PURGED",
		containerClass: "bg-destructive",
		textClass: "text-destructive-solid-foreground",
	},
};

/**
 * Unified neo-brutalist card for grouped moderation reports with claim/assign controls,
 * direct post/thread navigation, expandable duplicate reporters, and decision audit footer.
 */
export function GroupedReportCard({
	group,
	currentUserId = null,
	canAssignOthers = false,
	isBusy = false,
	bulkMode = false,
	isSelected = false,
	compact = false,
	isLast = false,
	onToggleSelect,
	onInspectContext,
	onOpenDecision,
	onClaimToggle,
	onAssignOther,
	onOpenCase,
}: GroupedReportCardProps) {
	const colors = useThemeColors();
	const [showAllReports, setShowAllReports] = useState(false);
	const [nowMs] = useState(() => Date.now());

	const isOpen = group.status === "open";
	const isPost = group.target_type === "post";
	const isAssigned = Boolean(group.assigned_to);
	const isClaimedByMe = Boolean(
		currentUserId && group.assigned_to === currentUserId,
	);

	const uniqueReasons = useMemo(
		() => Array.from(new Set(group.reasons)),
		[group.reasons],
	);

	const primaryReport = useMemo(
		() =>
			group.reports.find((report) => Boolean(report.details?.trim())) ??
			group.reports[0] ??
			null,
		[group.reports],
	);

	const targetHref = useMemo(() => {
		if (!group.target_post_id) return null;
		if (!isPost) {
			return `/post/${group.target_post_id}?commentId=${encodeURIComponent(group.target_id)}`;
		}
		return `/post/${group.target_post_id}`;
	}, [group.target_id, group.target_post_id, isPost]);

	const statusMeta = STATUS_META[group.status];
	const authorUsername = group.target_author?.username || "unknown";
	const isAuthorRestricted = Boolean(
		group.target_author?.restricted_until &&
		Date.parse(group.target_author.restricted_until) > nowMs,
	);

	const resolutionActionMeta = group.resolution_action
		? ACTION_META[group.resolution_action]
		: group.status === "dismissed"
			? ACTION_META.dismiss
			: {
					label: "RESOLVED",
					containerClass: "bg-neo-green",
					textClass: "text-neo-ink",
				};

	const handlerUsername = group.resolver?.username || "moderator";

	if (compact) {
		const primaryReasonMeta = REASON_META[uniqueReasons[0] ?? "other"];
		const compactReporterUsername =
			primaryReport?.reporter?.username?.trim() || null;
		const extraReportersCount = Math.max(0, group.count - 1);
		return (
			<View
				className={`gap-2 px-4 py-3 ${
					bulkMode && isOpen && isSelected
						? "bg-neo-yellow/25"
						: "bg-card"
				} ${isLast ? "" : "border-b-2 border-border"}`}>
				<View className="flex-row items-center justify-between gap-2">
					<View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-1.5">
						{bulkMode && isOpen ? (
							<Pressable
								onPress={() => {
									triggerHaptic();
									onToggleSelect?.(group);
								}}
								disabled={!onToggleSelect || isBusy}
								hitSlop={8}
								accessibilityRole="checkbox"
								accessibilityState={{ checked: isSelected }}
								className="mr-0.5 items-center justify-center active:opacity-75">
								{isSelected ? (
									<CheckSquare
										size={18}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
								) : (
									<Square
										size={18}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
								)}
							</Pressable>
						) : null}

						<View
							className={`border border-border px-1.5 py-0.5 ${
								isPost ? "bg-primary" : "bg-neo-magenta"
							}`}>
							<Text
								className={`font-bold text-3xs tracking-wider uppercase ${
									isPost
										? "text-primary-foreground"
										: "text-white"
								}`}>
								{isPost ? "POST" : "COMMENT"}
							</Text>
						</View>

						<View
							className={`border border-border px-1.5 py-0.5 ${primaryReasonMeta.containerClass}`}>
							<Text
								className={`font-bold text-3xs tracking-wider uppercase ${primaryReasonMeta.textClass}`}>
								{primaryReasonMeta.label}
							</Text>
						</View>

						<View
							className={`border border-border px-1.5 py-0.5 ${statusMeta.containerClass}`}>
							<Text
								className={`font-bold text-3xs tracking-wider uppercase ${statusMeta.textClass}`}>
								{statusMeta.label}
							</Text>
						</View>

						{group.guild ? (
							<GuildBadge guildId={group.guild} size="sm" />
						) : null}

						<View className="flex-row flex-wrap items-center gap-1">
							<Text className="font-mono text-2xs text-muted-foreground tabular-nums">
								{group.count}{" "}
								{group.count === 1 ? "report" : "reports"} · @
								{authorUsername}
							</Text>
							{compactReporterUsername ? (
								<Pressable
									onPress={() => {
										triggerHaptic();
										router.push(
											`/u/${compactReporterUsername}` as any,
										);
									}}
									hitSlop={4}
									accessibilityRole="button"
									accessibilityLabel={`View reporter @${compactReporterUsername}`}
									className="cursor-pointer active:opacity-75">
									<Text className="font-mono text-2xs text-muted-foreground">
										· by{" "}
										<Text className="font-bold text-foreground underline">
											@{compactReporterUsername}
										</Text>
										{extraReportersCount > 0
											? ` +${extraReportersCount}`
											: ""}
									</Text>
								</Pressable>
							) : null}
						</View>
					</View>

					<Text className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
						{formatRelativeTime(group.latest_created_at)}
					</Text>
				</View>

				<View className="flex-row items-center justify-between gap-3">
					<Text
						numberOfLines={1}
						className="min-w-0 flex-1 font-mono text-xs text-foreground">
						{group.target_snippet?.trim() ||
							primaryReport?.details?.trim() ||
							`Target ID ${group.target_id.slice(0, 8)}`}
					</Text>

					{isOpen && !bulkMode ? (
						<View className="flex-row items-center gap-1.5">
							<Pressable
								onPress={() => {
									triggerHaptic();
									onInspectContext(group);
								}}
								disabled={isBusy}
								className="border-2 border-border bg-surface px-2.5 py-1 active:bg-secondary">
								<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
									INSPECT
								</Text>
							</Pressable>
							<Pressable
								onPress={() => {
									triggerHaptic();
									onOpenDecision(group);
								}}
								disabled={isBusy}
								className="border-2 border-border bg-neo-yellow px-2.5 py-1 active:opacity-80">
								<Text className="font-bold text-2xs tracking-wider text-neo-ink uppercase">
									ACTION
								</Text>
							</Pressable>
						</View>
					) : null}
				</View>
			</View>
		);
	}

	return (
		<View className="bg-card shadow-neo">
			<View className="overflow-hidden border-2 border-border bg-card">
				{/* Header Strip */}
				<View
					className={`flex-row items-start justify-between gap-2 border-b-2 border-border px-3.5 py-2.5 ${
						bulkMode && isOpen && isSelected
							? "bg-neo-yellow/25"
							: "bg-surface"
					}`}>
					<View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-1.5">
						{bulkMode && isOpen ? (
							<Pressable
								onPress={() => {
									triggerHaptic();
									onToggleSelect?.(group);
								}}
								disabled={!onToggleSelect || isBusy}
								hitSlop={8}
								accessibilityRole="checkbox"
								accessibilityState={{ checked: isSelected }}
								accessibilityLabel={
									isSelected
										? "Deselect report group"
										: "Select report group"
								}
								className="mr-0.5 items-center justify-center active:opacity-75">
								{isSelected ? (
									<CheckSquare
										size={18}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
								) : (
									<Square
										size={18}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
								)}
							</Pressable>
						) : null}

						{/* Target Type Pill */}
						<View
							className={`flex-row items-center gap-1 border border-border px-1.5 py-0.5 ${
								isPost ? "bg-primary" : "bg-neo-magenta"
							}`}>
							{isPost ? (
								<FileText
									size={10}
									color={colors.primaryForeground}
									strokeWidth={2.5}
								/>
							) : (
								<MessageSquare
									size={10}
									color="#ffffff"
									strokeWidth={2.5}
								/>
							)}
							<Text
								className={`font-bold text-3xs tracking-wider uppercase ${
									isPost
										? "text-primary-foreground"
										: "text-white"
								}`}>
								{isPost ? "POST" : "COMMENT"}
							</Text>
						</View>

						{/* Duplicate Count Badge */}
						{group.count > 1 ? (
							<View className="border border-border bg-neo-cyan px-1.5 py-0.5">
								<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase tabular-nums">
									{group.count} REPORTS
								</Text>
							</View>
						) : null}

						{/* Unique Reason Pills */}
						{uniqueReasons.map((reason) => {
							const meta = REASON_META[reason];
							return (
								<View
									key={reason}
									className={`border border-border px-1.5 py-0.5 ${meta.containerClass}`}>
									<Text
										className={`font-bold text-3xs tracking-wider uppercase ${meta.textClass}`}>
										{meta.label}
									</Text>
								</View>
							);
						})}

						{/* House Badge */}
						{group.guild ? (
							<GuildBadge guildId={group.guild} size="sm" />
						) : null}

						{/* Status Stamp */}
						<View
							className={`border border-border px-1.5 py-0.5 ${statusMeta.containerClass}`}>
							<Text
								className={`font-bold text-3xs tracking-wider uppercase ${statusMeta.textClass}`}>
								{statusMeta.label}
							</Text>
						</View>
					</View>

					{/* Oldest Report Age */}
					<Text className="shrink-0 pt-0.5 font-mono text-2xs tracking-wider text-muted-foreground uppercase tabular-nums">
						{formatRelativeTime(group.oldest_created_at)}
					</Text>
				</View>

				{/* Assignment Bar (when open) */}
				{isOpen ? (
					<View className="flex-row items-center justify-between gap-2 border-b-2 border-border bg-secondary px-3.5 py-2">
						<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
							{isAssigned ? (
								<UserCheck
									size={14}
									color={
										isClaimedByMe
											? colors.greenDark
											: colors.foreground
									}
									strokeWidth={2.4}
								/>
							) : (
								<User
									size={14}
									color={colors.mutedForeground}
									strokeWidth={2.2}
								/>
							)}
							<Text
								numberOfLines={1}
								className="min-w-0 flex-1 font-mono text-xs text-muted-foreground">
								{isAssigned ? (
									<>
										Claimed by{" "}
										<Text className="font-bold text-foreground">
											@
											{group.assignee?.username ||
												"moderator"}
										</Text>
									</>
								) : (
									"Unassigned"
								)}
							</Text>
						</View>

						<View className="shrink-0 flex-row items-center gap-1.5">
							<Pressable
								onPress={() => {
									triggerHaptic();
									onClaimToggle(group);
								}}
								disabled={isBusy}
								accessibilityRole="button"
								accessibilityLabel={
									isClaimedByMe
										? "Unclaim report group"
										: "Claim report group"
								}
								className={`border-2 border-border px-2.5 py-1 shadow-neo-xs ${
									isClaimedByMe ? "bg-card" : "bg-neo-green"
								} ${isBusy ? "opacity-50" : "active:opacity-75"}`}>
								<Text
									className={`font-bold text-3xs tracking-wider uppercase ${
										isClaimedByMe
											? "text-foreground"
											: "text-neo-ink"
									}`}>
									{isClaimedByMe ? "UNCLAIM" : "CLAIM"}
								</Text>
							</Pressable>

							{canAssignOthers && onAssignOther ? (
								<Pressable
									onPress={() => {
										triggerHaptic();
										onAssignOther(group);
									}}
									disabled={isBusy}
									accessibilityRole="button"
									accessibilityLabel="Assign report group to staff member"
									className={`flex-row items-center gap-1 border-2 border-border bg-card px-2 py-1 shadow-neo-xs ${
										isBusy
											? "opacity-50"
											: "active:opacity-75"
									}`}>
									<UserPlus
										size={11}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
									<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
										ASSIGN
									</Text>
								</Pressable>
							) : null}
						</View>
					</View>
				) : null}

				{/* Content Reference & Reporters */}
				<View className="gap-3 p-3.5">
					{/* Content Reference Block */}
					<View className="border-2 border-border bg-secondary p-3 shadow-neo-xs">
						<View className="flex-row items-center justify-between gap-2">
							<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
								<Text
									numberOfLines={1}
									className="shrink font-bold text-xs tracking-wider text-foreground">
									@{authorUsername}
								</Text>
								{isAuthorRestricted ? (
									<View className="border border-border bg-destructive px-1.5 py-0.5">
										<Text className="font-bold text-3xs tracking-wider text-destructive-solid-foreground uppercase">
											RESTRICTED
										</Text>
									</View>
								) : null}
							</View>
							<Text className="shrink-0 font-mono text-3xs tracking-wider text-muted-foreground uppercase">
								REPORTED {isPost ? "POST" : "COMMENT"}
							</Text>
						</View>

						<Text
							numberOfLines={3}
							className="mt-1.5 font-mono text-xs leading-relaxed text-foreground select-text">
							{group.target_snippet ||
								"[Content unavailable or deleted]"}
						</Text>

						{/* Navigation Paths */}
						<View className="mt-2.5 flex-row flex-wrap items-center gap-2 border-t border-border/20 pt-2.5">
							<Pressable
								onPress={() => {
									triggerHaptic();
									onInspectContext(group);
								}}
								disabled={isBusy}
								accessibilityRole="button"
								accessibilityLabel="Inspect moderation context"
								className={`flex-row items-center gap-1 border border-border bg-surface px-2 py-1 ${
									isBusy
										? "opacity-50"
										: "active:bg-secondary"
								}`}>
								<Eye
									size={12}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
								<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
									INSPECT CONTEXT
								</Text>
							</Pressable>

							{targetHref ? (
								<Pressable
									onPress={() => {
										triggerHaptic();
										router.push(targetHref as any);
									}}
									accessibilityRole="button"
									accessibilityLabel={
										isPost
											? "View reported post"
											: "View comment thread"
									}
									className="flex-row items-center gap-1 border border-border bg-surface px-2 py-1 active:bg-secondary">
									<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
										{isPost ? "VIEW POST" : "VIEW THREAD"}
									</Text>
									<ArrowUpRight
										size={12}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
								</Pressable>
							) : null}
						</View>
					</View>

					{/* Expandable Reporter List */}
					<View className="gap-2">
						{!showAllReports && primaryReport ? (
							<View className="gap-1.5">
								<View className="flex-row items-center justify-between gap-2">
									<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
										<Flag
											size={12}
											color={colors.foreground}
											strokeWidth={2.2}
										/>
										<Text
											numberOfLines={1}
											className="font-mono text-2xs text-muted-foreground">
											Reported by{" "}
										</Text>
										{primaryReport.reporter?.username ? (
											<Pressable
												onPress={() => {
													triggerHaptic();
													router.push(
														`/u/${primaryReport.reporter?.username}` as any,
													);
												}}
												hitSlop={4}
												accessibilityRole="button"
												accessibilityLabel={`View reporter @${primaryReport.reporter.username}`}
												className="min-w-0 shrink cursor-pointer active:opacity-75">
												<Text
													numberOfLines={1}
													className="font-bold font-mono text-2xs text-foreground underline">
													@
													{
														primaryReport.reporter
															.username
													}
												</Text>
											</Pressable>
										) : (
											<Text className="font-bold font-mono text-2xs text-foreground">
												@member
											</Text>
										)}
									</View>
									<Text className="shrink-0 font-mono text-2xs text-muted-foreground uppercase tabular-nums">
										{formatRelativeTime(
											primaryReport.created_at,
										)}
									</Text>
								</View>

								{primaryReport.details?.trim() ? (
									<View className="border border-border/40 bg-surface p-2.5">
										<Text className="font-bold text-3xs tracking-wider text-muted-foreground uppercase">
											REPORTER DETAILS
										</Text>
										<Text className="mt-0.5 font-mono-italic text-xs text-foreground">
											"{primaryReport.details.trim()}"
										</Text>
									</View>
								) : null}
							</View>
						) : null}

						{group.count > 1 ? (
							<>
								<Pressable
									onPress={() => {
										triggerHaptic();
										setShowAllReports((prev) => !prev);
									}}
									accessibilityRole="button"
									accessibilityState={{
										expanded: showAllReports,
									}}
									accessibilityLabel={
										showAllReports
											? `Hide all ${group.count} reports`
											: `Show all ${group.count} reports`
									}
									className="flex-row items-center justify-between border border-border bg-surface px-2.5 py-2 active:bg-secondary">
									<Text className="font-bold text-3xs tracking-wider text-foreground uppercase tabular-nums">
										{showAllReports
											? `HIDE ALL ${group.count} REPORTS`
											: `SHOW ALL ${group.count} REPORTS`}
									</Text>
									{showAllReports ? (
										<ChevronUp
											size={14}
											color={colors.foreground}
											strokeWidth={2.5}
										/>
									) : (
										<ChevronDown
											size={14}
											color={colors.foreground}
											strokeWidth={2.5}
										/>
									)}
								</Pressable>

								{showAllReports ? (
									<View className="gap-2">
										{group.reports.map((report) => {
											const reasonMeta =
												REASON_META[report.reason];
											return (
												<View
													key={report.id}
													className="border border-border bg-surface p-2.5">
													<View className="flex-row items-center justify-between gap-2">
														<View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-1.5">
															<Flag
																size={11}
																color={
																	colors.foreground
																}
																strokeWidth={
																	2.2
																}
															/>
															{report.reporter
																?.username ? (
																<Pressable
																	onPress={() => {
																		triggerHaptic();
																		router.push(
																			`/u/${report.reporter?.username}` as any,
																		);
																	}}
																	hitSlop={4}
																	accessibilityRole="button"
																	accessibilityLabel={`View reporter @${report.reporter.username}`}
																	className="shrink cursor-pointer active:opacity-75">
																	<Text
																		numberOfLines={
																			1
																		}
																		className="font-bold text-2xs text-foreground underline">
																		@
																		{
																			report
																				.reporter
																				.username
																		}
																	</Text>
																</Pressable>
															) : (
																<Text
																	numberOfLines={
																		1
																	}
																	className="shrink font-bold text-2xs text-foreground">
																	@member
																</Text>
															)}
															<View
																className={`border border-border px-1.5 py-0.5 ${reasonMeta.containerClass}`}>
																<Text
																	className={`font-bold text-3xs tracking-wider uppercase ${reasonMeta.textClass}`}>
																	{
																		reasonMeta.label
																	}
																</Text>
															</View>
														</View>

														<Text className="shrink-0 font-mono text-2xs text-muted-foreground uppercase tabular-nums">
															{formatRelativeTime(
																report.created_at,
															)}
														</Text>
													</View>

													{report.details?.trim() ? (
														<Text className="mt-1.5 font-mono-italic text-xs text-foreground">
															"
															{report.details.trim()}
															"
														</Text>
													) : null}
												</View>
											);
										})}
									</View>
								) : null}
							</>
						) : null}
					</View>
				</View>

				{/* Decision History Footer (when resolved/dismissed) */}
				{!isOpen ? (
					<View className="gap-2 border-t-2 border-border bg-secondary px-3.5 py-3">
						<View className="flex-row flex-wrap items-center justify-between gap-2">
							<View className="flex-row flex-wrap items-center gap-1.5">
								<View
									className={`border border-border px-1.5 py-0.5 ${resolutionActionMeta.containerClass}`}>
									<Text
										className={`font-bold text-3xs tracking-wider uppercase ${resolutionActionMeta.textClass}`}>
										{resolutionActionMeta.label}
									</Text>
								</View>

								<View className="flex-row items-center gap-1">
									<CheckCircle
										size={12}
										color={colors.greenDark}
										strokeWidth={2.4}
									/>
									<Text className="font-mono text-2xs text-muted-foreground">
										by{" "}
										<Text className="font-bold text-foreground">
											@{handlerUsername}
										</Text>
									</Text>
								</View>
							</View>

							{group.resolved_at ? (
								<Text className="font-mono text-2xs text-muted-foreground uppercase tabular-nums">
									{formatRelativeTime(group.resolved_at)}
								</Text>
							) : null}
						</View>

						{group.moderator_note?.trim() ? (
							<View className="border-2 border-border bg-card p-2.5">
								<View className="flex-row items-center gap-1">
									<Shield
										size={11}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-3xs tracking-wider text-muted-foreground uppercase">
										INTERNAL MOD NOTE
									</Text>
								</View>
								<Text className="mt-1 font-mono text-xs leading-relaxed text-foreground select-text">
									{group.moderator_note.trim()}
								</Text>
							</View>
						) : null}
					</View>
				) : null}

				{/* Docked Bottom Action Rail (when open & not in bulkMode) */}
				{isOpen && !bulkMode ? (
					<View className="flex-row border-t-2 border-border bg-surface">
						<Pressable
							onPress={() => {
								triggerHaptic();
								onInspectContext(group);
							}}
							disabled={isBusy}
							accessibilityRole="button"
							accessibilityLabel="Inspect report context"
							className={`flex-1 flex-row items-center justify-center gap-1.5 border-r-2 border-border px-3 py-3 ${
								isBusy ? "opacity-50" : "active:bg-secondary"
							}`}>
							<Eye
								size={14}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								INSPECT
							</Text>
						</Pressable>

						{onOpenCase ? (
							<Pressable
								onPress={() => {
									triggerHaptic();
									onOpenCase(group);
								}}
								disabled={isBusy}
								accessibilityRole="button"
								accessibilityLabel="Open moderation case"
								className={`flex-row items-center justify-center gap-1.5 border-r-2 border-border px-3 py-3 ${
									isBusy
										? "opacity-50"
										: "active:bg-secondary"
								}`}>
								<Briefcase
									size={14}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
									CASE
								</Text>
							</Pressable>
						) : null}

						<Pressable
							onPress={() => {
								triggerHaptic();
								onOpenDecision(group);
							}}
							disabled={isBusy}
							accessibilityRole="button"
							accessibilityLabel="Take moderation action"
							className={`flex-1 flex-row items-center justify-center gap-1.5 bg-neo-yellow px-3 py-3 ${
								isBusy ? "opacity-50" : "active:opacity-80"
							}`}>
							<ShieldAlert
								size={14}
								color={colors.inkOnAccent}
								strokeWidth={2.4}
							/>
							<Text className="font-bold text-xs tracking-wider text-neo-ink uppercase">
								TAKE ACTION
							</Text>
						</Pressable>
					</View>
				) : null}
			</View>
		</View>
	);
}
