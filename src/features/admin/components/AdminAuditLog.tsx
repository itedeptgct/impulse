import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import {
	AlertTriangle,
	Clock,
	FileText,
	Flag,
	Lock,
	RefreshCw,
	ScrollText,
	Search,
	Shield,
	User,
	X,
} from "lucide-react-native";
import { memo, useMemo, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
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
	ModerationAuditActionType,
	ReportTargetType,
} from "@/features/moderation/types";
import { formatRelativeTime } from "@/lib/date";
import { useThemeColors } from "@/theme";

import { useInfiniteAdminAuditLog } from "../hooks/useAdmin";
import { useAdminViewMode } from "../hooks/useAdminViewMode";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import {
	AdminFilterChipRow,
	type AdminFilterOption,
} from "./AdminFilterChipRow";
import { AdminResponsiveGrid } from "./AdminResponsiveGrid";

const ACTION_OPTIONS: readonly AdminFilterOption<
	ModerationAuditActionType | "all"
>[] = [
	{ key: "all", label: "All" },
	{ key: "dismiss", label: "Dismiss" },
	{ key: "warn", label: "Warn" },
	{ key: "restrict_24h", label: "Restrict 24h" },
	{ key: "restrict_7d", label: "Restrict 7d" },
	{ key: "lift_restriction", label: "Lift Restriction" },
	{ key: "remove_content", label: "Remove Content" },
];

const TARGET_OPTIONS: readonly AdminFilterOption<
	ReportTargetType | "user" | "all"
>[] = [
	{ key: "all", label: "All" },
	{ key: "post", label: "Post" },
	{ key: "comment", label: "Comment" },
	{ key: "user", label: "User" },
];

const ACTION_BADGE_CONFIG: Record<
	ModerationAuditActionType,
	{
		label: string;
		variant: NeoBadgeVariant;
	}
> = {
	dismiss: { label: "DISMISS", variant: "outline" },
	warn: { label: "WARN", variant: "warning" },
	restrict_24h: { label: "RESTRICT 24H", variant: "destructive" },
	restrict_7d: { label: "RESTRICT 7D", variant: "destructive" },
	lift_restriction: { label: "LIFT RESTRICTION", variant: "green" },
	remove_content: { label: "REMOVE CONTENT", variant: "primary" },
};

const TARGET_LABELS: Record<ReportTargetType | "user", string> = {
	post: "POST",
	comment: "COMMENT",
	user: "USER",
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

export const AdminAuditLog = memo(function AdminAuditLog() {
	const colors = useThemeColors();
	const profile = useAuthStore((state) => state.profile);
	const { viewMode } = useAdminViewMode();
	const userRole = profile?.role;
	const userGuild = profile?.guild;
	const isHouseMod = userRole === "house_mod";

	const [search, setSearch] = useState("");
	const debouncedSearch = useDebouncedValue(search.trim(), 250);
	const [actionFilter, setActionFilter] = useState<
		ModerationAuditActionType | "all"
	>("all");
	const [targetFilter, setTargetFilter] = useState<
		ReportTargetType | "user" | "all"
	>("all");

	const auditQuery = useInfiniteAdminAuditLog({
		action: actionFilter,
		targetType: targetFilter,
		search: debouncedSearch,
	});

	const entries = useMemo(
		() => auditQuery.data?.pages.flat() ?? [],
		[auditQuery.data],
	);

	const isRefreshing =
		auditQuery.isFetching && !auditQuery.isFetchingNextPage;
	const hasActiveFilters = Boolean(
		search.trim() || actionFilter !== "all" || targetFilter !== "all",
	);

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
							{userGuild.replace(/_/g, " ").toUpperCase()} AUDIT
							LOG
						</Text>
					</View>
				</View>
			) : null}

			{/* Search Bar + Refresh */}
			<View className="flex-row items-center gap-2">
				<View className="flex-1">
					<NeoInput
						value={search}
						onChangeText={setSearch}
						placeholder="Search staff actor, target user, or note..."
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
									accessibilityLabel="Clear audit log search">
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
					className="size-11 px-0"
					accessibilityLabel="Refresh moderation audit log"
					loading={isRefreshing}
					onPress={() => {
						triggerHaptic();
						void auditQuery.refetch();
					}}
					startContent={
						<RefreshCw
							size={15}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					}
				/>
			</View>

			{/* Compact Filter Chip Card */}
			<View className="bg-card shadow-neo">
				<View className="overflow-hidden border-2 border-border bg-card">
					<AdminFilterChipRow
						label="Action"
						options={ACTION_OPTIONS}
						value={actionFilter}
						onSelect={setActionFilter}
						isFirst
					/>
					<AdminFilterChipRow
						label="Target"
						options={TARGET_OPTIONS}
						value={targetFilter}
						onSelect={setTargetFilter}
					/>
				</View>
			</View>

			{/* Audit Log Entries */}
			{auditQuery.isLoading ? (
				<View className="items-center justify-center py-12">
					<ActivityIndicator size="large" color={colors.foreground} />
					<Text className="mt-3 font-mono text-xs text-muted-foreground uppercase">
						Loading moderation audit log...
					</Text>
				</View>
			) : auditQuery.isError ? (
				<View className="bg-card shadow-neo">
					<View className="items-center gap-3 overflow-hidden border-2 border-destructive bg-card p-6">
						<AlertTriangle
							size={30}
							color={colors.destructive}
							strokeWidth={2.4}
						/>
						<Text className="font-display text-base text-foreground uppercase">
							AUDIT LOG LOAD FAILED
						</Text>
						<Text className="text-center font-mono text-xs text-muted-foreground">
							{getErrorMessage(
								auditQuery.error,
								"Could not load moderation audit log.",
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
								void auditQuery.refetch();
							}}>
							RETRY
						</NeoButton>
					</View>
				</View>
			) : entries.length === 0 ? (
				<NeoCard
					variant="default"
					className="items-center justify-center p-8 text-center shadow-neo">
					<ScrollText
						size={34}
						color={colors.foreground}
						strokeWidth={2.2}
					/>
					<Text className="mt-2 font-display text-base text-foreground uppercase">
						{hasActiveFilters
							? "NO MATCHING LOG ENTRIES"
							: "NO AUDIT ENTRIES YET"}
					</Text>
					<Text className="mt-1 max-w-xs text-center font-mono text-xs text-muted-foreground">
						{hasActiveFilters
							? "No moderation actions match your current search or filters."
							: "Moderation actions taken by staff will appear here."}
					</Text>
					{hasActiveFilters ? (
						<View className="mt-4">
							<NeoButton
								size="sm"
								variant="outline"
								onPress={() => {
									triggerHaptic();
									setSearch("");
									setActionFilter("all");
									setTargetFilter("all");
								}}>
								RESET FILTERS
							</NeoButton>
						</View>
					) : null}
				</NeoCard>
			) : (
				<View className="gap-3">
					<AdminResponsiveGrid>
						{entries.map((entry, idx) => {
							const actionBadge =
								ACTION_BADGE_CONFIG[entry.action];
							const reportCount = entry.report_ids?.length ?? 0;
							const actorHandle =
								entry.actor?.username || "staff";
							const targetUserHandle =
								entry.target_user?.username;

							if (viewMode === "list") {
								const summaryNote =
									entry.public_explanation ||
									entry.moderator_note;
								return (
									<View
										key={entry.id}
										className={`gap-1.5 bg-card px-4 py-3 ${
											idx < entries.length - 1
												? "border-b-2 border-border"
												: ""
										}`}>
										<View className="flex-row items-center justify-between gap-2">
											<View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-1.5">
												<NeoBadge
													size="sm"
													variant={
														actionBadge.variant
													}>
													{actionBadge.label}
												</NeoBadge>
												<NeoBadge
													size="sm"
													variant="outline">
													{
														TARGET_LABELS[
															entry.target_type
														]
													}
												</NeoBadge>
												{entry.guild ? (
													<GuildBadge
														guildId={entry.guild}
														size="sm"
													/>
												) : null}
												<Text
													numberOfLines={1}
													className="font-mono text-xs text-foreground">
													@{actorHandle}
													{targetUserHandle
														? ` → @${targetUserHandle}`
														: ""}
												</Text>
											</View>
											<Text className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
												{formatRelativeTime(
													entry.created_at,
												)}
											</Text>
										</View>
										{summaryNote ? (
											<Text
												numberOfLines={1}
												className="font-mono text-xs text-muted-foreground">
												{summaryNote}
											</Text>
										) : null}
									</View>
								);
							}

							return (
								<NeoCard
									key={entry.id}
									variant="default"
									className="gap-3 p-4 shadow-neo">
									{/* Top Row: Action Badge + Target Type + Guild + Timestamp */}
									<View className="flex-row items-start justify-between gap-2">
										<View className="flex-1 flex-row flex-wrap items-center gap-1.5">
											<NeoBadge
												size="sm"
												variant={actionBadge.variant}>
												{actionBadge.label}
											</NeoBadge>
											<NeoBadge
												size="sm"
												variant="outline">
												{
													TARGET_LABELS[
														entry.target_type
													]
												}
											</NeoBadge>
											{entry.guild ? (
												<GuildBadge
													guildId={entry.guild}
													size="sm"
												/>
											) : null}
										</View>

										<View className="flex-row items-center gap-1">
											<Clock
												size={12}
												color={colors.foreground}
												strokeWidth={2.2}
											/>
											<Text className="font-mono text-xs text-muted-foreground">
												{formatRelativeTime(
													entry.created_at,
												)}
											</Text>
										</View>
									</View>

									{/* Actor, Target User, Linked Reports */}
									<View className="flex-row flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border/40 pt-2">
										<View className="flex-row items-center gap-1">
											<Shield
												size={12}
												color={colors.foreground}
												strokeWidth={2.3}
											/>
											<Text className="font-mono text-xs text-muted-foreground">
												Actor:
											</Text>
											<Text className="font-bold text-xs text-foreground">
												@{actorHandle}
											</Text>
										</View>

										{targetUserHandle ? (
											<View className="flex-row items-center gap-1">
												<User
													size={12}
													color={colors.foreground}
													strokeWidth={2.3}
												/>
												<Text className="font-mono text-xs text-muted-foreground">
													Target:
												</Text>
												<Text className="font-bold text-xs text-foreground">
													@{targetUserHandle}
												</Text>
											</View>
										) : null}

										<View className="flex-row items-center gap-1">
											<Flag
												size={12}
												color={colors.foreground}
												strokeWidth={2.3}
											/>
											<Text className="font-mono text-xs text-muted-foreground tabular-nums">
												{reportCount} linked report
												{reportCount === 1 ? "" : "s"}
											</Text>
										</View>
									</View>

									{/* Public Explanation */}
									{entry.public_explanation ? (
										<View className="border-2 border-border bg-secondary p-3">
											<View className="mb-1 flex-row items-center gap-1.5">
												<FileText
													size={12}
													color={colors.foreground}
													strokeWidth={2.4}
												/>
												<Text className="font-bold text-3xs tracking-wider text-muted-foreground uppercase">
													PUBLIC EXPLANATION
												</Text>
											</View>
											<Text className="font-mono text-xs leading-relaxed text-foreground">
												{entry.public_explanation}
											</Text>
										</View>
									) : null}

									{/* Internal Moderator Note */}
									{entry.moderator_note ? (
										<View className="border-2 border-border bg-neo-yellow/20 p-3">
											<View className="mb-1 flex-row items-center gap-1.5">
												<Lock
													size={12}
													color={colors.foreground}
													strokeWidth={2.4}
												/>
												<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
													MODERATOR NOTE
												</Text>
											</View>
											<Text className="font-mono text-xs leading-relaxed text-foreground">
												{entry.moderator_note}
											</Text>
										</View>
									) : null}
								</NeoCard>
							);
						})}
					</AdminResponsiveGrid>

					{auditQuery.hasNextPage ? (
						<NeoButton
							size="md"
							variant="outline"
							className="w-full"
							loading={auditQuery.isFetchingNextPage}
							disabled={auditQuery.isFetchingNextPage}
							onPress={() => {
								triggerHaptic();
								void auditQuery.fetchNextPage();
							}}>
							LOAD MORE
						</NeoButton>
					) : null}
				</View>
			)}
		</View>
	);
});
