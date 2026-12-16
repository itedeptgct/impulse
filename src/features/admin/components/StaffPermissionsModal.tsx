import { useAuthStore } from "@auth/store";
import { AlertTriangle, Check, Lock, Shield, X } from "lucide-react-native";
import { Text, View } from "react-native";

import { MobileSheet, NeoBadge } from "@/components/ui";
import { getGuildInfo } from "@/features/guilds/constants";
import { useThemeColors } from "@/theme";

import {
	type PermissionScope,
	STAFF_PERMISSION_MATRIX,
	type StaffRole,
} from "../permissions";

export interface StaffPermissionsModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

const ROLE_COLUMNS: Array<{ key: StaffRole; label: string }> = [
	{ key: "admin", label: "ADMIN" },
	{ key: "mod", label: "MOD" },
	{ key: "house_mod", label: "HOUSE MOD" },
];

const CATEGORIES = [
	"VERIFICATION & IDENTITY",
	"MODERATION & CASES",
	"USERS & SYSTEM",
] as const;

function ScopeCell({
	allowed,
	scope,
	isHighlightedColumn,
}: {
	allowed: boolean;
	scope: PermissionScope;
	isHighlightedColumn: boolean;
}) {
	const colors = useThemeColors();

	return (
		<View
			className={`w-20 items-center justify-center border-l border-border/30 px-1.5 py-2 ${
				isHighlightedColumn ? "bg-neo-yellow/15" : ""
			}`}>
			{!allowed ? (
				<X size={13} color={colors.mutedForeground} strokeWidth={2.3} />
			) : scope === "house" ? (
				<View className="border border-border bg-secondary px-1.5 py-0.5">
					<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
						HOUSE
					</Text>
				</View>
			) : (
				<View className="flex-row items-center gap-0.5 border border-border bg-neo-green px-1.5 py-0.5">
					<Check
						size={10}
						color={colors.inkOnAccent}
						strokeWidth={3}
					/>
					<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
						ALL
					</Text>
				</View>
			)}
		</View>
	);
}

export function StaffPermissionsModal({
	open,
	onOpenChange,
}: StaffPermissionsModalProps) {
	const colors = useThemeColors();
	const profile = useAuthStore((s) => s.profile);
	const currentRole = profile?.role;
	const guildInfo = getGuildInfo(profile?.guild);

	return (
		<MobileSheet
			open={open}
			onOpenChange={onOpenChange}
			size="full"
			title="STAFF PERMISSION MATRIX">
			<MobileSheet.Body contentContainerStyle={{ paddingBottom: 28 }}>
				<View className="mb-4 flex-row flex-wrap items-center justify-between gap-2 border-2 border-border bg-surface p-3 shadow-neo-xs">
					<View className="flex-row items-center gap-2">
						<Shield
							size={16}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
						<View>
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								ACTIVE ROLE:{" "}
								{(currentRole || "user").toUpperCase()}
							</Text>
							<Text className="font-mono text-2xs text-muted-foreground">
								{currentRole === "house_mod"
									? `Scoped to ${guildInfo?.name || "Unassigned House"}`
									: "Campus-wide moderation scope"}
							</Text>
						</View>
					</View>

					<NeoBadge variant="outline" size="sm">
						<View className="flex-row items-center gap-1">
							<Lock
								size={10}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
							<Text className="font-bold text-3xs text-foreground uppercase">
								AUDITED
							</Text>
						</View>
					</NeoBadge>
				</View>

				<View className="mb-3 flex-row items-center gap-2 border border-border/40 bg-card px-3 py-2">
					<AlertTriangle
						size={13}
						color={colors.destructive}
						strokeWidth={2.4}
					/>
					<Text className="flex-1 font-mono text-2xs text-muted-foreground">
						Destructive actions require confirmation and write an
						entry to the audit log.
					</Text>
				</View>

				{CATEGORIES.map((category) => {
					const items = STAFF_PERMISSION_MATRIX.filter(
						(c) => c.category === category,
					);

					return (
						<View
							key={category}
							className="mb-4 border-2 border-border bg-card shadow-neo-xs">
							<View className="flex-row items-center border-b-2 border-border bg-surface">
								<Text className="flex-1 px-3 py-2 font-bold text-2xs tracking-wider text-foreground uppercase">
									{category}
								</Text>
								{ROLE_COLUMNS.map((col) => (
									<View
										key={col.key}
										className={`w-20 items-center border-l border-border/40 px-1 py-2 ${
											currentRole === col.key
												? "bg-neo-yellow/25"
												: ""
										}`}>
										<Text
											numberOfLines={1}
											className="font-bold text-3xs tracking-wider text-foreground uppercase">
											{col.label}
										</Text>
									</View>
								))}
							</View>

							{items.map((item, idx) => (
								<View
									key={item.key}
									className={`flex-row items-stretch ${
										idx < items.length - 1
											? "border-b border-border/25"
											: ""
									}`}>
									<View className="min-w-0 flex-1 justify-center px-3 py-2">
										<View className="flex-row items-center gap-1.5">
											<Text className="shrink font-mono text-xs text-foreground">
												{item.label}
											</Text>
											{item.destructive ? (
												<View className="border border-destructive bg-destructive/10 px-1 py-0.5">
													<Text className="font-bold text-3xs text-destructive uppercase">
														CONFIRM
													</Text>
												</View>
											) : null}
										</View>
									</View>

									{ROLE_COLUMNS.map((col) => {
										const perm = item.roles[col.key];
										return (
											<ScopeCell
												key={col.key}
												allowed={perm.allowed}
												scope={perm.scope}
												isHighlightedColumn={
													currentRole === col.key
												}
											/>
										);
									})}
								</View>
							))}
						</View>
					);
				})}
			</MobileSheet.Body>
		</MobileSheet>
	);
}
