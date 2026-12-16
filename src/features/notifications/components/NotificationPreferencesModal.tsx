import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import {
	AtSign,
	Bell,
	BellOff,
	CornerDownRight,
	ExternalLink,
	Mail,
	MessageSquare,
	Radio,
	Settings,
	UserPlus,
} from "lucide-react-native";
import { Alert, cn, Item, Skeleton } from "panelui-native";
import React, { useEffect, useState } from "react";
import { AppState, Linking, Platform, Switch, Text, View } from "react-native";

import { MobileSheet, NeoButton } from "@/components/ui";
import {
	useNotificationPreferences,
	useUpdateNotificationPreferences,
} from "@/features/notifications/hooks";
import { registerForPushNotificationsAsync } from "@/features/notifications/push";
import type { NotificationPreferencesPatch } from "@/features/notifications/types";
import { useThemeColors } from "@/theme";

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
		description: "When you, your house, or @everyone are mentioned.",
		icon: AtSign,
	},
	{
		key: "messages_enabled",
		label: "Direct & group messages",
		description: "When you receive new chat messages.",
		icon: Mail,
	},
	{
		key: "dispatches_enabled",
		label: "Official dispatches",
		description: "When campus-wide or house dispatches are broadcast.",
		icon: Radio,
	},
	{
		key: "follows_enabled",
		label: "New followers",
		description: "When someone starts following you.",
		icon: UserPlus,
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
	const colors = useThemeColors();
	const {
		data: preferences,
		isLoading,
		isError,
		refetch,
	} = useNotificationPreferences(userId);
	const updatePreferences = useUpdateNotificationPreferences(userId);
	const [osPermissionStatus, setOsPermissionStatus] =
		useState<Notifications.PermissionStatus | null>(null);

	useEffect(() => {
		if (!open || Platform.OS === "web") return;
		let isCancelled = false;

		const syncPermission = () => {
			void Notifications.getPermissionsAsync()
				.then(({ status }) => {
					if (!isCancelled) {
						setOsPermissionStatus(status);
					}
				})
				.catch(() => {});
		};

		syncPermission();

		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				syncPermission();
			}
		});

		return () => {
			isCancelled = true;
			subscription.remove();
		};
	}, [open]);

	const handleToggle = (key: PreferenceKey, nextValue: boolean) => {
		if (!userId) return;
		triggerHaptic();
		updatePreferences.mutate({ [key]: nextValue });
		if (key === "push_enabled" && nextValue && Platform.OS !== "web") {
			void registerForPushNotificationsAsync(userId).finally(() => {
				void Notifications.getPermissionsAsync()
					.then(({ status }) => {
						setOsPermissionStatus(status);
					})
					.catch(() => {});
			});
		}
	};

	const handleOpenSettings = () => {
		triggerHaptic();
		void Linking.openSettings();
	};

	const pushEnabled = preferences?.push_enabled ?? true;

	return (
		<MobileSheet
			open={open}
			onOpenChange={onOpenChange}
			title="ALERT PREFERENCES"
			subtitle="Control push and in-app alert delivery">
			<MobileSheet.Body className="gap-4 pb-2">
				{isLoading ? (
					<View className="gap-3">
						<View className="flex-row items-center justify-between border-2 border-border bg-card p-3.5 shadow-neo-xs">
							<View className="flex-1 gap-2 pr-4">
								<Skeleton
									label="Loading alert preferences"
									className="h-3.5 w-36"
								/>
								<Skeleton className="h-3 w-52" />
							</View>
							<Skeleton className="h-7 w-12" />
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
										<Skeleton className="h-3.5 w-40" />
										<Skeleton className="h-3 w-48" />
									</View>
									<Skeleton className="h-7 w-12" />
								</View>
							))}
						</View>
					</View>
				) : isError ? (
					<Alert
						variant="destructive"
						className="flex-col items-stretch gap-3 rounded-none border-2 border-destructive bg-destructive-soft p-4 shadow-neo-xs">
						<View className="flex-row items-start gap-2.5">
							<Alert.Indicator
								iconProps={{ size: 18, color: "#ff2a00" }}
							/>
							<Alert.Content>
								<Alert.Title className="font-bold text-xs tracking-wider text-destructive uppercase">
									FAILED TO LOAD PREFERENCES
								</Alert.Title>
								<Alert.Description className="mt-1 font-mono text-xs leading-relaxed text-foreground">
									Unable to sync your alert settings right
									now.
								</Alert.Description>
							</Alert.Content>
						</View>
						<View>
							<NeoButton
								variant="outline"
								size="sm"
								className="self-start bg-surface"
								onPress={() => refetch()}>
								Retry
							</NeoButton>
						</View>
					</Alert>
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
										Push Alerts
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
								accessibilityLabel="Push Alerts"
								onValueChange={(nextValue) =>
									handleToggle("push_enabled", nextValue)
								}
							/>
						</View>

						{Platform.OS !== "web" &&
							osPermissionStatus === "denied" && (
								<Alert
									variant="destructive"
									className="flex-col items-stretch gap-3 rounded-none border-2 border-destructive bg-destructive-soft p-3.5 shadow-neo-xs">
									<View className="flex-row items-start gap-2.5">
										<Alert.Indicator
											iconProps={{
												size: 16,
												color: "#ff2a00",
											}}
										/>
										<Alert.Content className="min-w-0 flex-1">
											<Alert.Title className="font-bold text-xs tracking-wide text-destructive uppercase">
												SYSTEM ALERTS BLOCKED
											</Alert.Title>
											<Alert.Description className="mt-1 font-mono text-2xs leading-relaxed text-foreground">
												Alerts are disabled in your
												device settings. Enable them to
												receive alerts when the app is
												closed.
											</Alert.Description>
										</Alert.Content>
									</View>
									<View>
										<NeoButton
											variant="outline"
											size="sm"
											className="self-start bg-surface"
											onPress={handleOpenSettings}>
											<View className="flex-row items-center gap-1.5">
												<ExternalLink
													size={13}
													color="#000000"
													strokeWidth={2.5}
												/>
												<Text className="font-bold text-xs text-foreground uppercase">
													Open Settings
												</Text>
											</View>
										</NeoButton>
									</View>
								</Alert>
							)}

						{Platform.OS === "android" &&
							osPermissionStatus === "granted" &&
							pushEnabled && (
								<View className="flex-row items-center justify-between gap-3 border-2 border-border bg-surface px-3.5 py-2.5 shadow-neo-xs">
									<View className="min-w-0 flex-1 flex-row items-center gap-2.5">
										<Settings
											size={15}
											color="#4c4546"
											strokeWidth={2.5}
										/>
										<Text className="flex-1 font-mono text-2xs leading-snug text-muted-foreground">
											Delayed background alerts? Allow
											unrestricted battery in App
											Settings.
										</Text>
									</View>
									<NeoButton
										variant="outline"
										size="sm"
										className="bg-card"
										onPress={handleOpenSettings}>
										Settings
									</NeoButton>
								</View>
							)}

						{/* Category Toggles Group */}
						<View className="gap-2">
							<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
								ALERT CATEGORIES
							</Text>
							<Item.Group className="border-2 border-border bg-surface shadow-neo-xs">
								{CATEGORY_ROWS.map((row, idx) => {
									const value =
										preferences?.[row.key] ?? true;
									const Icon = row.icon;
									return (
										<Item
											key={row.key}
											size="sm"
											className={cn(
												"rounded-none px-3.5 py-3",
												idx < CATEGORY_ROWS.length - 1
													? "border-b-2 border-border"
													: undefined,
											)}>
											<Item.Media
												variant="icon"
												className="rounded-none border-2 border-border bg-card">
												<Icon
													size={14}
													color={colors.foreground}
													strokeWidth={2.5}
												/>
											</Item.Media>
											<Item.Content className="min-w-0 flex-1">
												<Item.Title className="font-bold text-xs text-foreground uppercase">
													{row.label}
												</Item.Title>
												<Item.Description className="font-mono text-2xs leading-snug text-muted-foreground">
													{row.description}
												</Item.Description>
											</Item.Content>
											<Item.Actions>
												<Switch
													value={value}
													disabled={!userId}
													trackColor={{
														false: "#d4d4d8",
														true: "#00ff66",
													}}
													thumbColor="#000000"
													accessibilityLabel={
														row.label
													}
													onValueChange={(
														nextValue,
													) =>
														handleToggle(
															row.key,
															nextValue,
														)
													}
												/>
											</Item.Actions>
										</Item>
									);
								})}
							</Item.Group>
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
