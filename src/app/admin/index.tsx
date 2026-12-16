import { useAuthStore } from "@auth/store";
import {
	BarChart3,
	Briefcase,
	FileCheck,
	FileText,
	Flag,
	Scale,
	ScrollText,
	Users,
} from "lucide-react-native";
import { useState } from "react";
import {
	Pressable,
	RefreshControl,
	ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NeoButton } from "@/components/ui";
import { AdminAppealsQueue } from "@/features/admin/components/AdminAppealsQueue";
import { AdminAuditLog } from "@/features/admin/components/AdminAuditLog";
import { AdminCasesDesk } from "@/features/admin/components/AdminCasesDesk";
import { AdminHeader } from "@/features/admin/components/AdminHeader";
import { AdminPostDirectory } from "@/features/admin/components/AdminPostDirectory";
import { AdminReportsQueue } from "@/features/admin/components/AdminReportsQueue";
import { AdminSkeleton } from "@/features/admin/components/AdminSkeleton";
import {
	type AdminSection,
	AdminStatsGrid,
} from "@/features/admin/components/AdminStatsGrid";
import { AdminUserDirectory } from "@/features/admin/components/AdminUserDirectory";
import { AdminVerificationDesk } from "@/features/admin/components/AdminVerificationDesk";
import { AdminViewModeProvider } from "@/features/admin/components/AdminViewModeContext";
import {
	useAdminStats,
	usePendingAppealsCount,
} from "@/features/admin/hooks/useAdmin";
import { hasAdminCapability } from "@/features/admin/permissions";
import type { AdminUserStatusFilter } from "@/features/admin/types";
import { useModerationReports } from "@/features/moderation/hooks/useModeration";
import { useResponsiveLayout } from "@/lib/responsive";
import { ThemedStatusBar, useThemeColors } from "@/theme";

export default function AdminScreen() {
	const insets = useSafeAreaInsets();
	const { showDesktopNav } = useResponsiveLayout();
	const colors = useThemeColors();
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const role = profile?.role;
	const isHouseMod = role === "house_mod";
	const isAdmin = hasAdminCapability(role, "view_verifications");
	const canViewAnalytics = hasAdminCapability(role, "view_analytics");
	const canViewUsers = hasAdminCapability(role, "view_user_directory");
	const canManageCases = hasAdminCapability(role, "manage_cases");

	const [activeSection, setActiveSection] = useState<AdminSection>(
		isAdmin ? "queue" : "reports",
	);
	const [userDirectoryStatusFilter, setUserDirectoryStatusFilter] =
		useState<AdminUserStatusFilter>("all");
	const [isManualRefreshing, setIsManualRefreshing] = useState(false);

	const {
		data: stats,
		isLoading: isStatsLoading,
		refetch: refetchStats,
	} = useAdminStats(!isHouseMod);

	const { data: openReports, refetch: refetchReports } = useModerationReports(
		"open",
		{ enabled: isHouseMod },
	);

	const { data: houseModAppealsCount = 0, refetch: refetchAppealsCount } =
		usePendingAppealsCount(isHouseMod);

	const pendingReportsCount = isHouseMod
		? (openReports || []).filter((r) =>
				profile?.guild ? r.guild === profile.guild : true,
			).length
		: (stats?.openReports ?? 0);

	const pendingAppealsCount = isHouseMod
		? houseModAppealsCount
		: (stats?.pendingAppeals ?? 0);

	const handleRefresh = async () => {
		setIsManualRefreshing(true);
		try {
			if (isHouseMod) {
				await Promise.all([refetchReports(), refetchAppealsCount()]);
			} else {
				await refetchStats();
			}
		} finally {
			setIsManualRefreshing(false);
		}
	};

	const handleNavigateFromStats = (
		section: AdminSection,
		options?: { userStatusFilter?: AdminUserStatusFilter },
	) => {
		if (section === "queue" && !isAdmin) return;
		if ((section === "stats" || section === "directory") && isHouseMod) {
			return;
		}
		if (section === "directory") {
			setUserDirectoryStatusFilter(
				options?.userStatusFilter ?? "restricted",
			);
		}
		setActiveSection(section);
	};

	if (isStatsLoading && !stats && !isHouseMod) {
		return <AdminSkeleton />;
	}

	const pendingCount = stats?.pendingVerifications ?? 0;

	const desktopTabs: {
		key: AdminSection;
		label: string;
		icon: typeof FileCheck;
		badge?: number;
		visible: boolean;
		onSelect: () => void;
	}[] = [
		{
			key: "queue",
			label: "VERIFICATIONS",
			icon: FileCheck,
			badge: pendingCount,
			visible: isAdmin,
			onSelect: () => setActiveSection("queue"),
		},
		{
			key: "cases",
			label: "CASES",
			icon: Briefcase,
			visible: canManageCases,
			onSelect: () => setActiveSection("cases"),
		},
		{
			key: "reports",
			label: "REPORTS",
			icon: Flag,
			badge: pendingReportsCount,
			visible: hasAdminCapability(role, "review_reports"),
			onSelect: () => setActiveSection("reports"),
		},
		{
			key: "appeals",
			label: "APPEALS",
			icon: Scale,
			badge: pendingAppealsCount,
			visible: hasAdminCapability(role, "review_appeals"),
			onSelect: () => setActiveSection("appeals"),
		},
		{
			key: "posts",
			label: "POSTS",
			icon: FileText,
			visible: hasAdminCapability(role, "delete_posts"),
			onSelect: () => setActiveSection("posts"),
		},
		{
			key: "audit",
			label: "AUDIT LOG",
			icon: ScrollText,
			visible: hasAdminCapability(role, "view_audit_log"),
			onSelect: () => setActiveSection("audit"),
		},
		{
			key: "stats",
			label: "STATS",
			icon: BarChart3,
			visible: canViewAnalytics,
			onSelect: () => setActiveSection("stats"),
		},
		{
			key: "directory",
			label: "USERS",
			icon: Users,
			visible: canViewUsers,
			onSelect: () => {
				setUserDirectoryStatusFilter("all");
				setActiveSection("directory");
			},
		},
	];

	return (
		<AdminViewModeProvider>
			<View
				className="flex-1 bg-background"
				style={{
					paddingTop: insets.top,
					paddingBottom: insets.bottom,
				}}>
				<ThemedStatusBar />

				<AdminHeader
					onRefresh={() => void handleRefresh()}
					isRefreshing={isManualRefreshing}
					showViewToggle={activeSection !== "stats"}
				/>

				{showDesktopNav ? (
					<View className="border-b-2 border-border bg-card px-6">
						<View className="flex-row flex-wrap items-center gap-1 py-2">
							{desktopTabs
								.filter((tab) => tab.visible)
								.map((tab) => {
									const Icon = tab.icon;
									const isActive = activeSection === tab.key;
									const badgeCount = tab.badge ?? 0;
									return (
										<Pressable
											key={tab.key}
											accessibilityRole="tab"
											accessibilityState={{
												selected: isActive,
											}}
											onPress={tab.onSelect}
											className={`relative cursor-pointer flex-row items-center gap-2 border-2 px-3 py-2 transition-colors ${
												isActive
													? "border-border bg-primary shadow-neo-xs"
													: "border-transparent bg-transparent hover:border-border hover:bg-surface active:bg-secondary"
											}`}>
											{isActive ? (
												<View className="absolute inset-x-0 bottom-0 h-0.5 bg-neo-yellow" />
											) : null}
											<Icon
												size={14}
												color={
													isActive
														? colors.primaryForeground
														: colors.foreground
												}
												strokeWidth={2.5}
											/>
											<Text
												className={`font-bold text-xs tracking-wider uppercase ${
													isActive
														? "text-primary-foreground"
														: "text-foreground"
												}`}>
												{tab.label}
											</Text>
											{badgeCount > 0 ? (
												<View
													className={`border border-border px-1.5 py-0.5 ${
														isActive
															? "bg-destructive"
															: "bg-secondary"
													}`}>
													<Text
														className={`font-bold text-xs leading-none tabular-nums ${
															isActive
																? "text-primary-foreground"
																: "text-foreground"
														}`}>
														{badgeCount}
													</Text>
												</View>
											) : null}
										</Pressable>
									);
								})}
						</View>
					</View>
				) : null}

				<ScrollView
					className="flex-1"
					contentContainerStyle={{ paddingBottom: 40 }}
					showsVerticalScrollIndicator={false}
					refreshControl={
						<RefreshControl
							refreshing={isManualRefreshing}
							onRefresh={() => void handleRefresh()}
							tintColor={colors.foreground}
							colors={[colors.foreground]}
						/>
					}>
					<View
						className={showDesktopNav ? "px-6 pt-5" : "px-4 pt-4"}>
						{!showDesktopNav ? (
							<ScrollView
								horizontal
								showsHorizontalScrollIndicator={false}
								contentContainerStyle={{ gap: 8 }}
								className="pb-3">
								{isAdmin && (
									<NeoButton
										size="sm"
										variant={
											activeSection === "queue"
												? "primary"
												: "outline"
										}
										onPress={() =>
											setActiveSection("queue")
										}
										startContent={
											<FileCheck
												size={14}
												color={
													activeSection === "queue"
														? colors.primaryForeground
														: colors.foreground
												}
												strokeWidth={2.5}
											/>
										}
										endContent={
											pendingCount > 0 ? (
												<View
													className={`rounded-none border border-border px-1.5 py-0.5 ${
														activeSection ===
														"queue"
															? "bg-destructive"
															: "bg-secondary"
													}`}>
													<Text
														className={`font-bold text-xs tabular-nums ${
															activeSection ===
															"queue"
																? "text-primary-foreground"
																: "text-foreground"
														}`}>
														{pendingCount}
													</Text>
												</View>
											) : undefined
										}>
										VERIFICATION QUEUE
									</NeoButton>
								)}

								{canManageCases && (
									<NeoButton
										size="sm"
										variant={
											activeSection === "cases"
												? "primary"
												: "outline"
										}
										onPress={() =>
											setActiveSection("cases")
										}
										startContent={
											<Briefcase
												size={14}
												color={
													activeSection === "cases"
														? colors.primaryForeground
														: colors.foreground
												}
												strokeWidth={2.5}
											/>
										}>
										CASES
									</NeoButton>
								)}

								<NeoButton
									size="sm"
									variant={
										activeSection === "reports"
											? "primary"
											: "outline"
									}
									onPress={() => setActiveSection("reports")}
									startContent={
										<Flag
											size={14}
											color={
												activeSection === "reports"
													? colors.primaryForeground
													: colors.foreground
											}
											strokeWidth={2.5}
										/>
									}
									endContent={
										pendingReportsCount > 0 ? (
											<View
												className={`rounded-none border border-border px-1.5 py-0.5 ${
													activeSection === "reports"
														? "bg-destructive"
														: "bg-secondary"
												}`}>
												<Text
													className={`font-bold text-xs tabular-nums ${
														activeSection ===
														"reports"
															? "text-primary-foreground"
															: "text-foreground"
													}`}>
													{pendingReportsCount}
												</Text>
											</View>
										) : undefined
									}>
									REPORTS
								</NeoButton>

								<NeoButton
									size="sm"
									variant={
										activeSection === "appeals"
											? "primary"
											: "outline"
									}
									onPress={() => setActiveSection("appeals")}
									startContent={
										<Scale
											size={14}
											color={
												activeSection === "appeals"
													? colors.primaryForeground
													: colors.foreground
											}
											strokeWidth={2.5}
										/>
									}
									endContent={
										pendingAppealsCount > 0 ? (
											<View
												className={`rounded-none border border-border px-1.5 py-0.5 ${
													activeSection === "appeals"
														? "bg-destructive"
														: "bg-secondary"
												}`}>
												<Text
													className={`font-bold text-xs tabular-nums ${
														activeSection ===
														"appeals"
															? "text-primary-foreground"
															: "text-foreground"
													}`}>
													{pendingAppealsCount}
												</Text>
											</View>
										) : undefined
									}>
									APPEALS
								</NeoButton>

								<NeoButton
									size="sm"
									variant={
										activeSection === "posts"
											? "primary"
											: "outline"
									}
									onPress={() => setActiveSection("posts")}
									startContent={
										<FileText
											size={14}
											color={
												activeSection === "posts"
													? colors.primaryForeground
													: colors.foreground
											}
											strokeWidth={2.5}
										/>
									}>
									POSTS
								</NeoButton>

								<NeoButton
									size="sm"
									variant={
										activeSection === "audit"
											? "primary"
											: "outline"
									}
									onPress={() => setActiveSection("audit")}
									startContent={
										<ScrollText
											size={14}
											color={
												activeSection === "audit"
													? colors.primaryForeground
													: colors.foreground
											}
											strokeWidth={2.5}
										/>
									}>
									AUDIT LOG
								</NeoButton>

								{!isHouseMod && (
									<NeoButton
										size="sm"
										variant={
											activeSection === "stats"
												? "primary"
												: "outline"
										}
										onPress={() =>
											setActiveSection("stats")
										}
										startContent={
											<BarChart3
												size={14}
												color={
													activeSection === "stats"
														? colors.primaryForeground
														: colors.foreground
												}
												strokeWidth={2.5}
											/>
										}>
										STATS
									</NeoButton>
								)}

								{!isHouseMod && (
									<NeoButton
										size="sm"
										variant={
											activeSection === "directory"
												? "primary"
												: "outline"
										}
										onPress={() => {
											setUserDirectoryStatusFilter("all");
											setActiveSection("directory");
										}}
										startContent={
											<Users
												size={14}
												color={
													activeSection ===
													"directory"
														? colors.primaryForeground
														: colors.foreground
												}
												strokeWidth={2.5}
											/>
										}>
										USER DIRECTORY
									</NeoButton>
								)}
							</ScrollView>
						) : null}

						{activeSection === "cases" && canManageCases && (
							<View className="mt-2 gap-4">
								<View>
									<Text className="font-display text-lg tracking-tight text-foreground uppercase">
										Unified Moderation Cases
									</Text>
									<Text className="mt-0.5 font-mono text-xs text-muted-foreground">
										{isHouseMod
											? "Claim, prioritize, annotate, and resolve cases within your house."
											: "Claim or assign cases, track age & priority, and inspect reports, posts, appeals, and notes together."}
									</Text>
								</View>
								<AdminCasesDesk />
							</View>
						)}

						{activeSection === "reports" && (
							<View className="mt-2 gap-4">
								<View>
									<Text className="font-display text-lg tracking-tight text-foreground uppercase">
										Incident Reports Queue
									</Text>
									<Text className="mt-0.5 font-mono text-xs text-muted-foreground">
										{isHouseMod
											? "Audit reports and manage flagged content within your house."
											: "Inspect incident reports, remove abusive transmissions, and enforce campus conduct standards."}
									</Text>
								</View>
								<AdminReportsQueue />
							</View>
						)}

						{activeSection === "appeals" && (
							<View className="mt-2 gap-4">
								<View>
									<Text className="font-display text-lg tracking-tight text-foreground uppercase">
										Moderation Appeals
									</Text>
									<Text className="mt-0.5 font-mono text-xs text-muted-foreground">
										{isHouseMod
											? "Review member appeals for moderation actions within your house."
											: "Review member appeals, uphold decisions, or lift active restrictions."}
									</Text>
								</View>
								<AdminAppealsQueue />
							</View>
						)}

						{activeSection === "queue" && isAdmin && (
							<View className="mt-2 gap-4">
								<View>
									<Text className="font-display text-lg tracking-tight text-foreground uppercase">
										Verification Queue
									</Text>
									<Text className="mt-0.5 font-mono text-xs text-muted-foreground">
										Inspect submitted ID cards, verify
										credentials, and approve or reject
										submissions.
									</Text>
								</View>
								<AdminVerificationDesk
									adminId={user?.id || ""}
									pendingCount={pendingCount}
								/>
							</View>
						)}

						{activeSection === "posts" && (
							<View className="mt-2 gap-4">
								<View>
									<Text className="font-display text-lg tracking-tight text-foreground uppercase">
										Post Management
									</Text>
									<Text className="mt-0.5 font-mono text-xs text-muted-foreground">
										Inspect, edit, and moderate member posts
										across public and house feeds.
									</Text>
								</View>
								<AdminPostDirectory />
							</View>
						)}

						{activeSection === "audit" && (
							<View className="mt-2 gap-4">
								<View>
									<Text className="font-display text-lg tracking-tight text-foreground uppercase">
										Moderation Audit Log
									</Text>
									<Text className="mt-0.5 font-mono text-xs text-muted-foreground">
										{isHouseMod
											? "Immutable history of moderation actions recorded in your house."
											: "Immutable history of warnings, content removals, restrictions, and appeal decisions."}
									</Text>
								</View>
								<AdminAuditLog />
							</View>
						)}

						{activeSection === "stats" && !isHouseMod && (
							<View className="mt-2 gap-4">
								<View>
									<Text className="font-display text-lg tracking-tight text-foreground uppercase">
										Platform Metrics & Stats
									</Text>
									<Text className="mt-0.5 font-mono text-xs text-muted-foreground">
										Audit metrics for member identity
										verifications and campus network
										accounts.
									</Text>
								</View>
								<AdminStatsGrid
									stats={stats}
									onNavigateSection={handleNavigateFromStats}
								/>
							</View>
						)}

						{activeSection === "directory" && !isHouseMod && (
							<View className="mt-2 gap-4">
								<View>
									<Text className="font-display text-lg tracking-tight text-foreground uppercase">
										User Directory
									</Text>
									<Text className="mt-0.5 font-mono text-xs text-muted-foreground">
										{isAdmin
											? "Search registered member profiles, manage restrictions, and adjust administrator access privileges."
											: "Search registered member profiles and manage temporary posting restrictions."}
									</Text>
								</View>
								<AdminUserDirectory
									key={userDirectoryStatusFilter}
									initialStatusFilter={
										userDirectoryStatusFilter
									}
								/>
							</View>
						)}
					</View>
				</ScrollView>
			</View>
		</AdminViewModeProvider>
	);
}
