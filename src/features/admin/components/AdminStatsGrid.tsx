import {
	CheckCircle2,
	Clock,
	FileText,
	Flag,
	Lock,
	Scale,
	Users,
	XCircle,
} from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { NeoCard } from "@/components/ui";

import type { AdminStats, AdminUserStatusFilter } from "../types";

export type AdminSection =
	| "queue"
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

export function AdminStatsGrid({
	stats,
	onNavigateSection,
}: AdminStatsGridProps) {
	const totalUsers = stats?.totalUsers ?? 0;
	const totalPosts = stats?.totalPosts ?? 0;
	const pending = stats?.pendingVerifications ?? 0;
	const approved = stats?.approvedVerifications ?? 0;
	const rejected = stats?.rejectedVerifications ?? 0;
	const openReports = stats?.openReports ?? 0;
	const pendingAppeals = stats?.pendingAppeals ?? 0;
	const activeRestrictions = stats?.activeRestrictions ?? 0;

	return (
		<View className="flex-row flex-wrap gap-3">
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Pending Review: ${pending}. Open Verification Queue`}
				disabled={!onNavigateSection}
				onPress={() => onNavigateSection?.("queue")}
				className="min-w-[45%] flex-1 active:opacity-85">
				<NeoCard
					className={`flex-1 p-4 ${
						pending > 0
							? "border-2 border-border bg-card shadow-neo-sm"
							: "border-border bg-card"
					}`}>
					<View className="flex-row items-center justify-between">
						<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
							Pending Review
						</Text>
						<View className="size-7 items-center justify-center rounded-none border-2 border-border bg-muted">
							<Clock
								size={14}
								color="#ff2a00"
								strokeWidth={2.5}
							/>
						</View>
					</View>
					<Text
						className={`mt-2 font-display text-3xl tabular-nums ${
							pending > 0 ? "text-destructive" : "text-foreground"
						}`}>
						{pending}
					</Text>
					<Text className="mt-1 font-mono text-[11px] text-muted-foreground">
						{pending > 0 ? "Requires review" : "Queue all clear"}
					</Text>
				</NeoCard>
			</Pressable>

			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Open Reports: ${openReports}. Open Incident Reports Queue`}
				disabled={!onNavigateSection}
				onPress={() => onNavigateSection?.("reports")}
				className="min-w-[45%] flex-1 active:opacity-85">
				<NeoCard
					className={`flex-1 p-4 ${
						openReports > 0
							? "border-2 border-border bg-card shadow-neo-sm"
							: "border-border bg-card"
					}`}>
					<View className="flex-row items-center justify-between">
						<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
							Open Reports
						</Text>
						<View className="size-7 items-center justify-center rounded-none border-2 border-border bg-muted">
							<Flag size={14} color="#ff2a00" strokeWidth={2.5} />
						</View>
					</View>
					<Text
						className={`mt-2 font-display text-3xl tabular-nums ${
							openReports > 0
								? "text-destructive"
								: "text-foreground"
						}`}>
						{openReports}
					</Text>
					<Text className="mt-1 font-mono text-[11px] text-muted-foreground">
						{openReports > 0
							? "Needs moderation"
							: "No open reports"}
					</Text>
				</NeoCard>
			</Pressable>

			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Pending Appeals: ${pendingAppeals}. Open Moderation Appeals`}
				disabled={!onNavigateSection}
				onPress={() => onNavigateSection?.("appeals")}
				className="min-w-[45%] flex-1 active:opacity-85">
				<NeoCard
					className={`flex-1 p-4 ${
						pendingAppeals > 0
							? "border-2 border-border bg-card shadow-neo-sm"
							: "border-border bg-card"
					}`}>
					<View className="flex-row items-center justify-between">
						<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
							Pending Appeals
						</Text>
						<View className="size-7 items-center justify-center rounded-none border-2 border-border bg-muted">
							<Scale
								size={14}
								color="#ff2a00"
								strokeWidth={2.5}
							/>
						</View>
					</View>
					<Text
						className={`mt-2 font-display text-3xl tabular-nums ${
							pendingAppeals > 0
								? "text-destructive"
								: "text-foreground"
						}`}>
						{pendingAppeals}
					</Text>
					<Text className="mt-1 font-mono text-[11px] text-muted-foreground">
						{pendingAppeals > 0
							? "Awaiting decision"
							: "No pending appeals"}
					</Text>
				</NeoCard>
			</Pressable>

			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Active Restrictions: ${activeRestrictions}. Open Restricted Users Directory`}
				disabled={!onNavigateSection}
				onPress={() =>
					onNavigateSection?.("directory", {
						userStatusFilter: "restricted",
					})
				}
				className="min-w-[45%] flex-1 active:opacity-85">
				<NeoCard
					className={`flex-1 p-4 ${
						activeRestrictions > 0
							? "border-2 border-border bg-card shadow-neo-sm"
							: "border-border bg-card"
					}`}>
					<View className="flex-row items-center justify-between">
						<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
							Active Restrictions
						</Text>
						<View className="size-7 items-center justify-center rounded-none border-2 border-destructive bg-destructive/10">
							<Lock size={14} color="#ff2a00" strokeWidth={2.5} />
						</View>
					</View>
					<Text
						className={`mt-2 font-display text-3xl tabular-nums ${
							activeRestrictions > 0
								? "text-destructive"
								: "text-foreground"
						}`}>
						{activeRestrictions}
					</Text>
					<Text className="mt-1 font-mono text-[11px] text-muted-foreground">
						{activeRestrictions > 0
							? "Tap to view restricted"
							: "No active restrictions"}
					</Text>
				</NeoCard>
			</Pressable>

			<NeoCard className="min-w-[45%] flex-1 border-border bg-card p-4">
				<View className="flex-row items-center justify-between">
					<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
						Total Users
					</Text>
					<View className="size-7 items-center justify-center rounded-none border-2 border-border bg-muted">
						<Users size={14} color="#000000" strokeWidth={2.5} />
					</View>
				</View>
				<Text className="mt-2 font-display text-3xl text-foreground tabular-nums">
					{totalUsers}
				</Text>
				<Text className="mt-1 font-mono text-[11px] text-muted-foreground">
					Registered accounts
				</Text>
			</NeoCard>

			<NeoCard className="min-w-[45%] flex-1 border-border bg-card p-4">
				<View className="flex-row items-center justify-between">
					<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
						Approved
					</Text>
					<View className="size-7 items-center justify-center rounded-none border-2 border-border bg-muted">
						<CheckCircle2
							size={14}
							color="#000000"
							strokeWidth={2.5}
						/>
					</View>
				</View>
				<Text className="mt-2 font-display text-3xl text-foreground tabular-nums">
					{approved}
				</Text>
				<Text className="mt-1 font-mono text-[11px] text-muted-foreground">
					Verified student IDs
				</Text>
			</NeoCard>

			<NeoCard className="min-w-[45%] flex-1 border-border bg-card p-4">
				<View className="flex-row items-center justify-between">
					<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
						Rejected
					</Text>
					<View className="size-7 items-center justify-center rounded-none border-2 border-destructive bg-destructive/10">
						<XCircle size={14} color="#ff2a00" strokeWidth={2.5} />
					</View>
				</View>
				<Text className="mt-2 font-display text-3xl text-foreground tabular-nums">
					{rejected}
				</Text>
				<Text className="mt-1 font-mono text-[11px] text-muted-foreground">
					Needs resubmission
				</Text>
			</NeoCard>

			<NeoCard className="min-w-[45%] flex-1 border-border bg-card p-4">
				<View className="flex-row items-center justify-between">
					<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
						Posts
					</Text>
					<View className="size-7 items-center justify-center rounded-none border-2 border-border bg-muted">
						<FileText size={14} color="#000000" strokeWidth={2.5} />
					</View>
				</View>
				<Text className="mt-2 font-display text-3xl text-foreground tabular-nums">
					{totalPosts}
				</Text>
				<Text className="mt-1 font-mono text-[11px] text-muted-foreground">
					Published across campus
				</Text>
			</NeoCard>
		</View>
	);
}
