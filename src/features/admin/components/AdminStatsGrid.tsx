import * as Haptics from "expo-haptics";
import {
	ArrowUpRight,
	BarChart3,
	CheckCircle2,
	Clock,
	FileText,
	Flag,
	Lock,
	Scale,
	TrendingDown,
	TrendingUp,
	Users,
	XCircle,
} from "lucide-react-native";
import { type ComponentType, memo } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	View,
} from "react-native";

import { useResponsiveLayout } from "@/lib/responsive";
import { useThemeColors } from "@/theme";

import { useModerationAnalytics } from "../hooks/useAdmin";
import type { AdminStats, AdminUserStatusFilter } from "../types";

export type AdminSection =
	| "queue"
	| "cases"
	| "reports"
	| "appeals"
	| "posts"
	| "audit"
	| "stats"
	| "directory";

export interface AdminStatsGridProps {
	stats: AdminStats | undefined;
	onNavigateSection?: (
		section: AdminSection,
		options?: { userStatusFilter?: AdminUserStatusFilter },
	) => void;
}

interface ActionMetricItem {
	key: string;
	label: string;
	value: number;
	caption: string;
	accessibilityLabel: string;
	icon: ComponentType<{
		size?: number;
		color?: string;
		strokeWidth?: number;
	}>;
	onPress: () => void;
}

function triggerHaptic() {
	if (Platform.OS !== "web") {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
			() => {},
		);
	}
}

function ActionMetricTile({
	item,
	disabled,
}: {
	item: ActionMetricItem;
	disabled: boolean;
}) {
	const colors = useThemeColors();
	const Icon = item.icon;
	const hasAlert = item.value > 0;

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={item.accessibilityLabel}
			disabled={disabled}
			onPress={() => {
				triggerHaptic();
				item.onPress();
			}}
			className={`flex-1 justify-between border-2 border-border p-3.5 shadow-neo-sm active:translate-x-0.5 active:translate-y-0.5 active:shadow-none ${
				hasAlert ? "bg-surface" : "bg-card"
			}`}>
			<View className="flex-row items-start justify-between gap-2">
				<Text
					numberOfLines={2}
					className="min-w-0 flex-1 font-bold text-2xs leading-tight tracking-wider text-muted-foreground uppercase">
					{item.label}
				</Text>
				<View
					className={`size-7 shrink-0 items-center justify-center border-2 ${
						hasAlert
							? "border-destructive bg-destructive/10"
							: "border-border bg-secondary"
					}`}>
					<Icon
						size={14}
						color={
							hasAlert ? colors.destructive : colors.foreground
						}
						strokeWidth={2.4}
					/>
				</View>
			</View>

			<View className="mt-3">
				<Text
					className={`font-display text-3xl leading-none tabular-nums ${
						hasAlert ? "text-destructive" : "text-foreground"
					}`}>
					{item.value}
				</Text>
				<View className="mt-2 flex-row items-center justify-between gap-1">
					<Text
						numberOfLines={1}
						className="min-w-0 flex-1 font-mono text-2xs text-muted-foreground">
						{item.caption}
					</Text>
					{!disabled ? (
						<ArrowUpRight
							size={12}
							color={
								hasAlert
									? colors.destructive
									: colors.mutedForeground
							}
							strokeWidth={2.4}
						/>
					) : null}
				</View>
			</View>
		</Pressable>
	);
}

export const AdminStatsGrid = memo(function AdminStatsGrid({
	stats,
	onNavigateSection,
}: AdminStatsGridProps) {
	const colors = useThemeColors();
	const { isDesktopWeb } = useResponsiveLayout();
	const analyticsQuery = useModerationAnalytics(true);
	const analytics = analyticsQuery.data;
	const totalUsers = stats?.totalUsers ?? 0;
	const totalPosts = stats?.totalPosts ?? 0;
	const pending = stats?.pendingVerifications ?? 0;
	const approved = stats?.approvedVerifications ?? 0;
	const rejected = stats?.rejectedVerifications ?? 0;
	const openReports = stats?.openReports ?? 0;
	const pendingAppeals = stats?.pendingAppeals ?? 0;
	const activeRestrictions = stats?.activeRestrictions ?? 0;

	const totalVerifications = approved + pending + rejected;
	const approvalRate =
		totalVerifications > 0
			? Math.round((approved / totalVerifications) * 100)
			: 0;

	const actionItems: ActionMetricItem[] = [
		{
			key: "pending",
			label: "Pending Review",
			value: pending,
			caption: pending > 0 ? "Needs review" : "All clear",
			accessibilityLabel: `Pending Review: ${pending}. Open Verification Queue`,
			icon: Clock,
			onPress: () => onNavigateSection?.("queue"),
		},
		{
			key: "reports",
			label: "Open Reports",
			value: openReports,
			caption: openReports > 0 ? "Needs triage" : "All clear",
			accessibilityLabel: `Open Reports: ${openReports}. Open Incident Reports Queue`,
			icon: Flag,
			onPress: () => onNavigateSection?.("reports"),
		},
		{
			key: "appeals",
			label: "Pending Appeals",
			value: pendingAppeals,
			caption: pendingAppeals > 0 ? "Awaiting review" : "None pending",
			accessibilityLabel: `Pending Appeals: ${pendingAppeals}. Open Moderation Appeals`,
			icon: Scale,
			onPress: () => onNavigateSection?.("appeals"),
		},
		{
			key: "restrictions",
			label: "Active Restrictions",
			value: activeRestrictions,
			caption: activeRestrictions > 0 ? "View users" : "None active",
			accessibilityLabel: `Active Restrictions: ${activeRestrictions}. Open Restricted Users Directory`,
			icon: Lock,
			onPress: () =>
				onNavigateSection?.("directory", {
					userStatusFilter: "restricted",
				}),
		},
	];

	const canNavigate = Boolean(onNavigateSection);

	return (
		<View className="gap-5">
			{/* Action Queue — 4-column row on desktop web, strict 2x2 on tablet/mobile */}
			{isDesktopWeb ? (
				<View className="flex-row items-stretch gap-3">
					{actionItems.map((item) => (
						<ActionMetricTile
							key={item.key}
							item={item}
							disabled={!canNavigate}
						/>
					))}
				</View>
			) : (
				<View className="gap-3">
					<View className="flex-row items-stretch gap-3">
						<ActionMetricTile
							item={actionItems[0]}
							disabled={!canNavigate}
						/>
						<ActionMetricTile
							item={actionItems[1]}
							disabled={!canNavigate}
						/>
					</View>
					<View className="flex-row items-stretch gap-3">
						<ActionMetricTile
							item={actionItems[2]}
							disabled={!canNavigate}
						/>
						<ActionMetricTile
							item={actionItems[3]}
							disabled={!canNavigate}
						/>
					</View>
				</View>
			)}

			{/* Platform Overview — unified divided matrix */}
			<View className="bg-card shadow-neo">
				<View className="overflow-hidden border-2 border-border bg-card">
					<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-3.5 py-2.5">
						<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
							NETWORK &amp; VERIFICATIONS
						</Text>
						<Text className="font-mono text-2xs text-muted-foreground uppercase tabular-nums">
							{totalVerifications > 0
								? `${approvalRate}% APPROVED`
								: "NO SUBMISSIONS"}
						</Text>
					</View>

					{isDesktopWeb ? (
						<View className="flex-row">
							<Pressable
								accessibilityRole={
									canNavigate ? "button" : "text"
								}
								accessibilityLabel={`Total Users: ${totalUsers}`}
								disabled={!canNavigate}
								onPress={() => {
									triggerHaptic();
									onNavigateSection?.("directory", {
										userStatusFilter: "all",
									});
								}}
								className="flex-1 cursor-pointer border-r-2 border-border p-4 hover:bg-secondary/60 active:bg-secondary">
								<View className="flex-row items-center justify-between gap-1.5">
									<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
										<Users
											size={13}
											color={colors.foreground}
											strokeWidth={2.4}
										/>
										<Text
											numberOfLines={1}
											className="min-w-0 flex-1 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
											TOTAL USERS
										</Text>
									</View>
									{canNavigate ? (
										<ArrowUpRight
											size={12}
											color={colors.mutedForeground}
											strokeWidth={2.4}
										/>
									) : null}
								</View>
								<Text className="mt-2 font-display text-3xl leading-none text-foreground tabular-nums">
									{totalUsers}
								</Text>
								<Text
									numberOfLines={1}
									className="mt-1 font-mono text-2xs text-muted-foreground">
									Registered accounts
								</Text>
							</Pressable>

							<Pressable
								accessibilityRole={
									canNavigate ? "button" : "text"
								}
								accessibilityLabel={`Posts: ${totalPosts}`}
								disabled={!canNavigate}
								onPress={() => {
									triggerHaptic();
									onNavigateSection?.("posts");
								}}
								className="flex-1 cursor-pointer border-r-2 border-border p-4 hover:bg-secondary/60 active:bg-secondary">
								<View className="flex-row items-center justify-between gap-1.5">
									<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
										<FileText
											size={13}
											color={colors.foreground}
											strokeWidth={2.4}
										/>
										<Text
											numberOfLines={1}
											className="min-w-0 flex-1 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
											POSTS
										</Text>
									</View>
									{canNavigate ? (
										<ArrowUpRight
											size={12}
											color={colors.mutedForeground}
											strokeWidth={2.4}
										/>
									) : null}
								</View>
								<Text className="mt-2 font-display text-3xl leading-none text-foreground tabular-nums">
									{totalPosts}
								</Text>
								<Text
									numberOfLines={1}
									className="mt-1 font-mono text-2xs text-muted-foreground">
									Published across campus
								</Text>
							</Pressable>

							<View className="flex-1 border-r-2 border-border p-4">
								<View className="flex-row items-center gap-1.5">
									<CheckCircle2
										size={13}
										color={colors.greenDark}
										strokeWidth={2.5}
									/>
									<Text
										numberOfLines={1}
										className="min-w-0 flex-1 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										APPROVED IDS
									</Text>
								</View>
								<Text className="mt-2 font-display text-3xl leading-none text-foreground tabular-nums">
									{approved}
								</Text>
								<Text
									numberOfLines={1}
									className="mt-1 font-mono text-2xs text-muted-foreground">
									Verified members
								</Text>
							</View>

							<View className="flex-1 p-4">
								<View className="flex-row items-center gap-1.5">
									<XCircle
										size={13}
										color={colors.destructive}
										strokeWidth={2.5}
									/>
									<Text
										numberOfLines={1}
										className="min-w-0 flex-1 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										REJECTED IDS
									</Text>
								</View>
								<Text className="mt-2 font-display text-3xl leading-none text-foreground tabular-nums">
									{rejected}
								</Text>
								<Text
									numberOfLines={1}
									className="mt-1 font-mono text-2xs text-muted-foreground">
									Needs resubmission
								</Text>
							</View>
						</View>
					) : (
						<>
							{/* Row 1: Total Users | Posts */}
							<View className="flex-row border-b-2 border-border">
								<Pressable
									accessibilityRole={
										canNavigate ? "button" : "text"
									}
									accessibilityLabel={`Total Users: ${totalUsers}`}
									disabled={!canNavigate}
									onPress={() => {
										triggerHaptic();
										onNavigateSection?.("directory", {
											userStatusFilter: "all",
										});
									}}
									className="flex-1 border-r-2 border-border p-3.5 active:bg-secondary">
									<View className="flex-row items-center justify-between gap-1.5">
										<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
											<Users
												size={13}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text
												numberOfLines={1}
												className="min-w-0 flex-1 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
												TOTAL USERS
											</Text>
										</View>
										{canNavigate ? (
											<ArrowUpRight
												size={12}
												color={colors.mutedForeground}
												strokeWidth={2.4}
											/>
										) : null}
									</View>
									<Text className="mt-2 font-display text-2xl leading-none text-foreground tabular-nums">
										{totalUsers}
									</Text>
									<Text
										numberOfLines={1}
										className="mt-1 font-mono text-2xs text-muted-foreground">
										Registered accounts
									</Text>
								</Pressable>

								<Pressable
									accessibilityRole={
										canNavigate ? "button" : "text"
									}
									accessibilityLabel={`Posts: ${totalPosts}`}
									disabled={!canNavigate}
									onPress={() => {
										triggerHaptic();
										onNavigateSection?.("posts");
									}}
									className="flex-1 p-3.5 active:bg-secondary">
									<View className="flex-row items-center justify-between gap-1.5">
										<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
											<FileText
												size={13}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text
												numberOfLines={1}
												className="min-w-0 flex-1 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
												POSTS
											</Text>
										</View>
										{canNavigate ? (
											<ArrowUpRight
												size={12}
												color={colors.mutedForeground}
												strokeWidth={2.4}
											/>
										) : null}
									</View>
									<Text className="mt-2 font-display text-2xl leading-none text-foreground tabular-nums">
										{totalPosts}
									</Text>
									<Text
										numberOfLines={1}
										className="mt-1 font-mono text-2xs text-muted-foreground">
										Published across campus
									</Text>
								</Pressable>
							</View>

							{/* Row 2: Approved | Rejected */}
							<View className="flex-row">
								<View className="flex-1 border-r-2 border-border p-3.5">
									<View className="flex-row items-center gap-1.5">
										<CheckCircle2
											size={13}
											color={colors.greenDark}
											strokeWidth={2.5}
										/>
										<Text
											numberOfLines={1}
											className="min-w-0 flex-1 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
											APPROVED IDS
										</Text>
									</View>
									<Text className="mt-2 font-display text-2xl leading-none text-foreground tabular-nums">
										{approved}
									</Text>
									<Text
										numberOfLines={1}
										className="mt-1 font-mono text-2xs text-muted-foreground">
										Verified members
									</Text>
								</View>

								<View className="flex-1 p-3.5">
									<View className="flex-row items-center gap-1.5">
										<XCircle
											size={13}
											color={colors.destructive}
											strokeWidth={2.5}
										/>
										<Text
											numberOfLines={1}
											className="min-w-0 flex-1 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
											REJECTED IDS
										</Text>
									</View>
									<Text className="mt-2 font-display text-2xl leading-none text-foreground tabular-nums">
										{rejected}
									</Text>
									<Text
										numberOfLines={1}
										className="mt-1 font-mono text-2xs text-muted-foreground">
										Needs resubmission
									</Text>
								</View>
							</View>
						</>
					)}

					{/* Verification proportion bar */}
					{totalVerifications > 0 ? (
						<View className="border-t-2 border-border bg-surface px-3.5 py-3">
							<View className="h-2.5 flex-row overflow-hidden border border-border bg-secondary">
								{approved > 0 ? (
									<View
										style={{ flex: approved }}
										className="h-full bg-neo-green"
									/>
								) : null}
								{pending > 0 ? (
									<View
										style={{ flex: pending }}
										className="h-full bg-neo-yellow"
									/>
								) : null}
								{rejected > 0 ? (
									<View
										style={{ flex: rejected }}
										className="h-full bg-destructive"
									/>
								) : null}
							</View>
							<View className="mt-2 flex-row flex-wrap items-center gap-x-4 gap-y-1">
								<View className="flex-row items-center gap-1.5">
									<View className="size-2 border border-border bg-neo-green" />
									<Text className="font-mono text-2xs text-muted-foreground uppercase tabular-nums">
										APPROVED {approved}
									</Text>
								</View>
								<View className="flex-row items-center gap-1.5">
									<View className="size-2 border border-border bg-neo-yellow" />
									<Text className="font-mono text-2xs text-muted-foreground uppercase tabular-nums">
										PENDING {pending}
									</Text>
								</View>
								<View className="flex-row items-center gap-1.5">
									<View className="size-2 border border-border bg-destructive" />
									<Text className="font-mono text-2xs text-muted-foreground uppercase tabular-nums">
										REJECTED {rejected}
									</Text>
								</View>
							</View>
						</View>
					) : null}
				</View>
			</View>

			{/* Section 3: Operational Moderation Analytics */}
			<View>
				<View className="mb-3 flex-row items-center justify-between gap-2">
					<View className="flex-row items-center gap-1.5">
						<BarChart3
							size={13}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
						<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
							OPERATIONAL ANALYTICS (30D)
						</Text>
					</View>
					{analytics ? (
						<Text className="font-mono text-2xs text-muted-foreground uppercase tabular-nums">
							{analytics.resolved30dCount} RESOLVED IN 30D
						</Text>
					) : null}
				</View>

				<View className="border-2 border-border bg-card shadow-neo-sm">
					{analyticsQuery.isLoading ? (
						<View className="items-center py-6">
							<ActivityIndicator
								size="small"
								color={colors.foreground}
							/>
						</View>
					) : analytics ? (
						<>
							{/* Resolution Speed & 7d Volume Trend */}
							<View className="flex-row border-b-2 border-border">
								<View className="flex-1 border-r-2 border-border p-3.5">
									<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										TIME TO RESOLVE
									</Text>
									<Text className="mt-2 font-display text-2xl leading-none text-foreground tabular-nums">
										{analytics.medianResolutionHours !==
										null
											? `${analytics.medianResolutionHours}H`
											: "—"}
									</Text>
									<Text className="mt-1 font-mono text-2xs text-muted-foreground">
										Median · Avg{" "}
										{analytics.avgResolutionHours !== null
											? `${analytics.avgResolutionHours}h`
											: "—"}
									</Text>
								</View>

								<View className="flex-1 p-3.5">
									<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										7-DAY REPORT VOLUME
									</Text>
									<View className="mt-2 flex-row items-center gap-2">
										<Text className="font-display text-2xl leading-none text-foreground tabular-nums">
											{analytics.reportsLast7d}
										</Text>
										{analytics.reportsLast7d !==
										analytics.reportsPrev7d ? (
											<View
												className={`flex-row items-center gap-0.5 border border-border px-1.5 py-0.5 ${
													analytics.reportsLast7d >
													analytics.reportsPrev7d
														? "bg-destructive/15"
														: "bg-neo-green/30"
												}`}>
												{analytics.reportsLast7d >
												analytics.reportsPrev7d ? (
													<TrendingUp
														size={10}
														color={
															colors.destructive
														}
														strokeWidth={2.5}
													/>
												) : (
													<TrendingDown
														size={10}
														color={colors.greenDark}
														strokeWidth={2.5}
													/>
												)}
												<Text className="font-bold font-mono text-3xs text-foreground tabular-nums">
													{analytics.reportsLast7d >
													analytics.reportsPrev7d
														? "+"
														: ""}
													{analytics.reportsLast7d -
														analytics.reportsPrev7d}{" "}
													vs prev 7d
												</Text>
											</View>
										) : null}
									</View>
									<Text className="mt-1 font-mono text-2xs text-muted-foreground">
										Prev 7d: {analytics.reportsPrev7d}
									</Text>
								</View>
							</View>

							{/* Queue Age Buckets & Appeal Outcomes */}
							<View className="flex-row border-b-2 border-border">
								<View className="flex-1 border-r-2 border-border p-3.5">
									<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										OPEN QUEUE AGE
									</Text>
									<View className="mt-2 flex-row items-center gap-3">
										<View>
											<Text className="font-display text-lg leading-none text-foreground tabular-nums">
												{
													analytics.openQueueAge
														.under24h
												}
											</Text>
											<Text className="mt-0.5 font-mono text-3xs text-muted-foreground">
												&lt;24H
											</Text>
										</View>
										<View>
											<Text className="font-display text-lg leading-none text-foreground tabular-nums">
												{
													analytics.openQueueAge
														.oneToThreeDays
												}
											</Text>
											<Text className="mt-0.5 font-mono text-3xs text-muted-foreground">
												1–3D
											</Text>
										</View>
										<View>
											<Text
												className={`font-display text-lg leading-none tabular-nums ${
													analytics.openQueueAge
														.overThreeDays > 0
														? "text-destructive"
														: "text-foreground"
												}`}>
												{
													analytics.openQueueAge
														.overThreeDays
												}
											</Text>
											<Text className="mt-0.5 font-mono text-3xs text-muted-foreground">
												&gt;3D
											</Text>
										</View>
									</View>
								</View>

								<View className="flex-1 p-3.5">
									<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										APPEAL OUTCOMES
									</Text>
									<Text className="mt-2 font-display text-2xl leading-none text-foreground tabular-nums">
										{analytics.appealOutcomes
											.overturnRatePercent !== null
											? `${analytics.appealOutcomes.overturnRatePercent}%`
											: "—"}
									</Text>
									<Text className="mt-1 font-mono text-2xs text-muted-foreground">
										Overturn (
										{analytics.appealOutcomes.approved}
										W / {analytics.appealOutcomes.rejected}D
										/ {analytics.appealOutcomes.pending}P)
									</Text>
								</View>
							</View>

							{/* Category Distribution */}
							<View className="bg-surface p-3.5">
								<Text className="mb-2 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
									REPORT CATEGORIES (30D)
								</Text>
								<View className="gap-1.5">
									{(
										[
											[
												"SPAM",
												analytics.reportCategories.spam,
											],
											[
												"HARASSMENT",
												analytics.reportCategories
													.harassment,
											],
											[
												"MISINFO",
												analytics.reportCategories
													.misinformation,
											],
											[
												"INAPPROPRIATE",
												analytics.reportCategories
													.inappropriate,
											],
											[
												"OTHER",
												analytics.reportCategories
													.other,
											],
										] as const
									).map(([label, count]) => {
										const maxCount = Math.max(
											1,
											analytics.reportCategories.spam,
											analytics.reportCategories
												.harassment,
											analytics.reportCategories
												.misinformation,
											analytics.reportCategories
												.inappropriate,
											analytics.reportCategories.other,
										);
										const widthPct = Math.round(
											(count / maxCount) * 100,
										);
										return (
											<View
												key={label}
												className="flex-row items-center gap-2">
												<Text className="w-24 font-mono text-3xs text-foreground">
													{label}
												</Text>
												<View className="h-2.5 flex-1 border border-border bg-card">
													{count > 0 ? (
														<View
															style={{
																width: `${widthPct}%`,
															}}
															className="h-full bg-primary"
														/>
													) : null}
												</View>
												<Text className="w-7 text-right font-bold font-mono text-3xs text-foreground tabular-nums">
													{count}
												</Text>
											</View>
										);
									})}
								</View>
							</View>
						</>
					) : (
						<View className="p-4">
							<Text className="font-mono text-xs text-muted-foreground">
								Analytics unavailable right now.
							</Text>
						</View>
					)}
				</View>
			</View>
		</View>
	);
});
