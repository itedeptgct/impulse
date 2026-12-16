import {
	Clock,
	FileCheck,
	Flag,
	Lock,
	Scale,
	Shield,
	ShieldAlert,
} from "lucide-react-native";
import { ActivityIndicator, Text, View } from "react-native";

import { MobileSheet, NeoBadge } from "@/components/ui";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import { formatRelativeTime } from "@/lib/date";
import { useThemeColors } from "@/theme";

import {
	useUserSafetySignals,
	useUserSafetyTimeline,
} from "../hooks/useAdminCases";

export interface UserSafetyTimelineModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	userId: string | null;
	username?: string | null;
}

export function UserSafetyTimelineModal({
	open,
	onOpenChange,
	userId,
	username,
}: UserSafetyTimelineModalProps) {
	const colors = useThemeColors();
	const activeUserId = open ? userId : null;
	const { data: timeline = [], isLoading: isTimelineLoading } =
		useUserSafetyTimeline(activeUserId);
	const { data: signals, isLoading: isSignalsLoading } =
		useUserSafetySignals(activeUserId);

	return (
		<MobileSheet
			open={open}
			onOpenChange={onOpenChange}
			size="full"
			title={`SAFETY TIMELINE${username ? ` // @${username.toUpperCase()}` : ""}`}>
			<MobileSheet.Body contentContainerStyle={{ paddingBottom: 28 }}>
				<View className="gap-4">
					{/* Audited Aggregate Safety Signals */}
					<View className="border-2 border-border bg-surface p-3.5 shadow-neo-xs">
						<View className="mb-2 flex-row items-center justify-between gap-2">
							<View className="flex-row items-center gap-1.5">
								<ShieldAlert
									size={15}
									color={colors.destructive}
									strokeWidth={2.4}
								/>
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
									AUDITED SAFETY SIGNALS
								</Text>
							</View>
							<NeoBadge size="sm" variant="outline">
								<View className="flex-row items-center gap-1">
									<Lock
										size={10}
										color={colors.foreground}
										strokeWidth={2.3}
									/>
									<Text className="font-bold text-3xs text-foreground uppercase">
										COUNTS ONLY
									</Text>
								</View>
							</NeoBadge>
						</View>

						<Text className="mb-3 font-mono text-2xs text-muted-foreground">
							Aggregate counts from server-side RPC. Individual
							block relationships remain private and viewing this
							strip is logged.
						</Text>

						{isSignalsLoading ? (
							<ActivityIndicator
								size="small"
								color={colors.foreground}
							/>
						) : signals ? (
							<View className="flex-row flex-wrap gap-2">
								<View className="min-w-28 flex-1 border border-border bg-card p-2.5">
									<Text className="font-mono text-3xs text-muted-foreground uppercase">
										BLOCKED BY (ALL / 30D)
									</Text>
									<Text className="mt-1 font-display text-xl text-foreground tabular-nums">
										{signals.blocked_by_count} /{" "}
										{signals.blocked_by_30d_count}
									</Text>
								</View>
								<View className="min-w-28 flex-1 border border-border bg-card p-2.5">
									<Text className="font-mono text-3xs text-muted-foreground uppercase">
										REPORTS (OPEN / ALL)
									</Text>
									<Text className="mt-1 font-display text-xl text-foreground tabular-nums">
										{signals.open_reports_against_count} /{" "}
										{signals.reports_against_count}
									</Text>
								</View>
								<View className="min-w-28 flex-1 border border-border bg-card p-2.5">
									<Text className="font-mono text-3xs text-muted-foreground uppercase">
										ENFORCEMENTS / APPEALS
									</Text>
									<Text className="mt-1 font-display text-xl text-foreground tabular-nums">
										{signals.actions_count} /{" "}
										{signals.appeals_count}
									</Text>
								</View>
							</View>
						) : (
							<Text className="font-mono text-2xs text-muted-foreground">
								Aggregate safety signals unavailable (apply the
								latest SQL migration to enable).
							</Text>
						)}
					</View>

					{/* Chronological Timeline */}
					<View>
						<Text className="mb-2 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
							CHRONOLOGICAL SAFETY RECORD ({timeline.length})
						</Text>

						{isTimelineLoading ? (
							<View className="items-center py-8">
								<ActivityIndicator
									size="small"
									color={colors.foreground}
								/>
							</View>
						) : timeline.length === 0 ? (
							<View className="items-center border-2 border-border bg-card p-6">
								<Shield
									size={22}
									color={colors.mutedForeground}
									strokeWidth={2.2}
								/>
								<Text className="mt-2 font-bold text-xs text-foreground uppercase">
									NO SAFETY EVENTS FOUND
								</Text>
							</View>
						) : (
							<View className="border-2 border-border bg-card">
								{timeline.map((item, idx) => {
									const Icon =
										item.kind === "report"
											? Flag
											: item.kind === "appeal"
												? Scale
												: item.kind === "verification"
													? FileCheck
													: Shield;
									return (
										<View
											key={item.id}
											className={`gap-1.5 p-3.5 ${
												idx < timeline.length - 1
													? "border-b border-border/30"
													: ""
											}`}>
											<View className="flex-row items-center justify-between gap-2">
												<View className="min-w-0 flex-1 flex-row items-center gap-2">
													<Icon
														size={13}
														color={
															colors.foreground
														}
														strokeWidth={2.4}
													/>
													<Text
														numberOfLines={1}
														className="shrink font-bold text-xs text-foreground uppercase">
														{item.title}
													</Text>
												</View>
												<View className="flex-row items-center gap-1.5">
													<NeoBadge
														size="sm"
														variant="outline">
														{item.badgeLabel}
													</NeoBadge>
													{item.guild ? (
														<GuildBadge
															guildId={item.guild}
															size="sm"
														/>
													) : null}
												</View>
											</View>

											<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
												{item.subtitle}
											</Text>

											<View className="flex-row items-center gap-3">
												<View className="flex-row items-center gap-1">
													<Clock
														size={11}
														color={
															colors.mutedForeground
														}
														strokeWidth={2.2}
													/>
													<Text className="font-mono text-3xs text-muted-foreground">
														{formatRelativeTime(
															item.created_at,
														)}
													</Text>
												</View>
												{item.actorHandle ? (
													<Text className="font-mono text-3xs text-muted-foreground">
														by @{item.actorHandle}
													</Text>
												) : null}
											</View>
										</View>
									);
								})}
							</View>
						)}
					</View>
				</View>
			</MobileSheet.Body>
		</MobileSheet>
	);
}
