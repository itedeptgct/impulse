import * as Haptics from "expo-haptics";
import {
	AlertCircle,
	AtSign,
	Bell,
	BellOff,
	CornerDownRight,
	Mail,
	MessageSquare,
} from "lucide-react-native";
import React from "react";
import { Platform, Switch, Text, View } from "react-native";

import { MobileSheet, NeoButton } from "@/components/ui";
import {
	useNotificationPreferences,
	useUpdateNotificationPreferences,
} from "@/features/notifications/hooks";
import type { NotificationPreferencesPatch } from "@/features/notifications/types";

export interface NotificationPreferencesModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	userId?: string | null;
}

type PreferenceKey = keyof NotificationPreferencesPatch;

interface CategoryRowConfig {
	key: Exclude<PreferenceKey, "push_enabled">;
	label: string;
	description: string;
	icon: React.ComponentType<{
		size?: number;
		color?: string;
		strokeWidth?: number;
	}>;
}

const CATEGORY_ROWS: CategoryRowConfig[] = [
	{
		key: "comments_enabled",
		label: "Comments on your posts",
		description: "When someone comments on a post you created.",
		icon: MessageSquare,
	},
	{
		key: "replies_enabled",
		label: "Replies to your comments",
		description: "When someone replies directly to your comment.",
		icon: CornerDownRight,
	},
	{
		key: "mentions_enabled",
		label: "@Mentions",
		description: "When another student mentions your @username.",
		icon: AtSign,
	},
	{
		key: "messages_enabled",
		label: "Direct & group messages",
		description: "When you receive new chat messages.",
		icon: Mail,
	},
];

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.selectionAsync().catch(() => {});
	}
};

export function NotificationPreferencesModal({
	open,
	onOpenChange,
	userId,
}: NotificationPreferencesModalProps) {
	const {
		data: preferences,
		isLoading,
		isError,
		refetch,
	} = useNotificationPreferences(userId);
	const updatePreferences = useUpdateNotificationPreferences(userId);

	const handleToggle = (key: PreferenceKey, nextValue: boolean) => {
		if (!userId) return;
		triggerHaptic();
		updatePreferences.mutate({ [key]: nextValue });
	};

	const pushEnabled = preferences?.push_enabled ?? true;

	return (
		<MobileSheet
			open={open}
			onOpenChange={onOpenChange}
			title="NOTIFICATION PREFERENCES"
			subtitle="Control push and in-app alert delivery">
			<MobileSheet.Body className="gap-4 pb-2">
				{isLoading ? (
					<View className="gap-3">
						<View className="flex-row items-center justify-between border-2 border-border bg-card p-3.5 shadow-neo-xs">
							<View className="flex-1 gap-2 pr-4">
								<View className="h-3.5 w-36 bg-skeleton" />
								<View className="h-3 w-52 bg-skeleton" />
							</View>
							<View className="h-7 w-12 bg-skeleton" />
						</View>
						<View className="border-2 border-border bg-surface">
							{[0, 1, 2, 3].map((idx) => (
								<View
									key={idx}
									className={`flex-row items-center justify-between p-3.5 ${
										idx < 3
											? "border-b-2 border-border"
											: ""
									}`}>
									<View className="flex-1 gap-2 pr-4">
										<View className="h-3.5 w-40 bg-skeleton" />
										<View className="h-3 w-48 bg-skeleton" />
									</View>
									<View className="h-7 w-12 bg-skeleton" />
								</View>
							))}
						</View>
					</View>
				) : isError ? (
					<View className="border-2 border-destructive bg-destructive/10 p-4 shadow-neo-xs">
						<View className="flex-row items-start gap-2.5">
							<AlertCircle
								size={18}
								color="#ff2a00"
								strokeWidth={2.5}
							/>
							<View className="flex-1">
								<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
									FAILED TO LOAD PREFERENCES
								</Text>
								<Text className="mt-1 font-mono text-xs leading-relaxed text-foreground">
									Unable to sync your notification settings
									right now.
								</Text>
							</View>
						</View>
						<View className="mt-3.5">
							<NeoButton
								variant="outline"
								size="sm"
								className="bg-surface"
								onPress={() => refetch()}>
								Retry
							</NeoButton>
						</View>
					</View>
				) : (
					<View className="gap-4">
						{/* Master Push Switch Card */}
						<View className="flex-row items-center justify-between gap-3 border-2 border-border bg-card p-3.5 shadow-neo-sm">
							<View className="flex-1 flex-row items-center gap-3">
								<View
									className={`size-10 shrink-0 items-center justify-center border-2 border-border ${
										pushEnabled
											? "bg-neo-green"
											: "bg-secondary"
									}`}>
									{pushEnabled ? (
										<Bell
											size={17}
											color="#000000"
											strokeWidth={2.5}
										/>
									) : (
										<BellOff
											size={17}
											color="#4c4546"
											strokeWidth={2.5}
										/>
									)}
								</View>
								<View className="min-w-0 flex-1">
									<Text className="font-bold text-xs tracking-wide text-foreground uppercase">
										Push Notifications
									</Text>
									<Text className="mt-0.5 font-mono text-xs leading-snug text-muted-foreground">
										{pushEnabled
											? "Device push alerts are active."
											: "Device push alerts are paused."}
									</Text>
								</View>
							</View>
							<Switch
								value={pushEnabled}
								disabled={!userId}
								trackColor={{
									false: "#d4d4d8",
									true: "#00ff66",
								}}
								thumbColor="#000000"
								accessibilityLabel="Push Notifications"
								onValueChange={(nextValue) =>
									handleToggle("push_enabled", nextValue)
								}
							/>
						</View>

						{/* Category Toggles Group */}
						<View className="gap-2">
							<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
								ALERT CATEGORIES
							</Text>
							<View className="border-2 border-border bg-surface shadow-neo-xs">
								{CATEGORY_ROWS.map((row, idx) => {
									const value =
										preferences?.[row.key] ?? true;
									const Icon = row.icon;
									return (
										<View
											key={row.key}
											className={`flex-row items-center justify-between gap-3 px-3.5 py-3 ${
												idx < CATEGORY_ROWS.length - 1
													? "border-b-2 border-border"
													: ""
											}`}>
											<View className="flex-1 flex-row items-center gap-3">
												<View className="size-8 shrink-0 items-center justify-center border-2 border-border bg-card">
													<Icon
														size={14}
														color="#000000"
														strokeWidth={2.5}
													/>
												</View>
												<View className="min-w-0 flex-1">
													<Text className="font-bold text-xs text-foreground uppercase">
														{row.label}
													</Text>
													<Text className="mt-0.5 font-mono text-2xs leading-snug text-muted-foreground">
														{row.description}
													</Text>
												</View>
											</View>
											<Switch
												value={value}
												disabled={!userId}
												trackColor={{
													false: "#d4d4d8",
													true: "#00ff66",
												}}
												thumbColor="#000000"
												accessibilityLabel={row.label}
												onValueChange={(nextValue) =>
													handleToggle(
														row.key,
														nextValue,
													)
												}
											/>
										</View>
									);
								})}
							</View>
						</View>
					</View>
				)}
			</MobileSheet.Body>

			<MobileSheet.Footer className="border-t-2 border-border pt-3 pb-2">
				<NeoButton
					variant="primary"
					size="md"
					className="w-full"
					onPress={() => onOpenChange(false)}>
					Done
				</NeoButton>
			</MobileSheet.Footer>
		</MobileSheet>
	);
}
