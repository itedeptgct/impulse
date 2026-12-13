import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import { ArrowLeft, Bell, Search } from "lucide-react-native";
import { Tour } from "panelui-native";
import React from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useUnreadNotificationCount } from "@/features/notifications";
import { useResponsiveLayout } from "@/lib/responsive";
import { useThemeColors } from "@/theme";

export interface MobileTopBarProps {
	sector: string;
	dotColor?: string;
	showBackButton?: boolean;
	onBackPress?: () => void;
	enableTourSteps?: boolean;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function MobileTopBar({
	sector,
	dotColor = "#00FF66",
	showBackButton = false,
	onBackPress,
	enableTourSteps = false,
}: MobileTopBarProps) {
	const insets = useSafeAreaInsets();
	const { showDesktopNav } = useResponsiveLayout();
	const colors = useThemeColors();
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);

	const displayName =
		profile?.display_name ||
		profile?.username ||
		user?.email?.split("@")[0] ||
		"0xKAI";
	const initials = displayName.slice(0, 2).toUpperCase();

	const upperSector = sector.toUpperCase();
	const isSearchActive = upperSector === "SEARCH";
	const isNotificationsActive = upperSector === "NOTIFICATIONS";
	const isProfileActive =
		upperSector === "PROFILE" || upperSector === "DOSSIER";

	const { data: unreadCount = 0 } = useUnreadNotificationCount(user?.id);

	const handleBack = () => {
		triggerHaptic();
		if (onBackPress) {
			onBackPress();
			return;
		}
		if (router.canGoBack()) router.back();
		else router.replace("/(tabs)");
	};

	if (showDesktopNav) {
		return (
			<View className="z-30 border-b-2 border-border bg-background px-5 py-3.5">
				<View className="flex-row items-center gap-3">
					{showBackButton ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Go back"
							hitSlop={8}
							onPress={handleBack}
							className="size-9 cursor-pointer items-center justify-center border-2 border-border bg-surface shadow-neo-xs hover:bg-secondary active:translate-x-px active:translate-y-px active:shadow-none">
							<ArrowLeft
								size={16}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
					) : null}

					<View className="flex-row items-center gap-2.5">
						<View
							style={{ backgroundColor: dotColor }}
							className="size-2.5 border border-border"
						/>
						<Text className="font-display text-2xl leading-none tracking-tight text-foreground uppercase">
							{sector}
						</Text>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			style={{ paddingTop: Math.max(insets.top, 8) }}
			className="z-30 bg-background">
			<View className="flex-row items-center justify-between border-b-2 border-border bg-background px-4 py-2.5">
				<View className="flex-row items-center gap-2.5">
					{showBackButton && (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Go back"
							hitSlop={8}
							onPress={handleBack}
							className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
							<ArrowLeft
								size={16}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
					)}

					<Pressable
						onPress={() => {
							triggerHaptic();
							router.navigate("/(tabs)");
						}}
						className="flex-row items-baseline active:opacity-80">
						<Text className="font-display text-2xl leading-none tracking-tight text-foreground uppercase">
							IMPULSE
						</Text>
						<Text
							style={{ color: dotColor }}
							className="font-display text-2xl leading-none">
							.
						</Text>
						<Text className="font-display text-2xl leading-none tracking-tight text-foreground uppercase">
							{sector}
						</Text>
					</Pressable>
				</View>

				{(() => {
					const actionCluster = (
						<>
							{user?.id && (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Open notifications"
									hitSlop={6}
									onPress={() => {
										triggerHaptic();
										router.push("/notifications" as any);
									}}
									className={`relative size-9 items-center justify-center border-2 border-border shadow-neo-xs active:translate-x-px active:translate-y-px ${
										isNotificationsActive
											? "bg-primary"
											: "bg-surface"
									}`}>
									<Bell
										size={15}
										color={
											isNotificationsActive
												? colors.primaryForeground
												: colors.foreground
										}
										strokeWidth={2.5}
									/>
									{unreadCount > 0 && (
										<View className="absolute -top-1.5 -right-1.5 min-w-4 items-center justify-center border border-border bg-primary px-1 py-px">
											<Text className="font-bold text-2xs leading-none text-primary-foreground">
												{unreadCount > 99
													? "99+"
													: unreadCount}
											</Text>
										</View>
									)}
								</Pressable>
							)}

							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Search network"
								hitSlop={6}
								onPress={() => {
									triggerHaptic();
									router.push("/(tabs)/search");
								}}
								className={`size-9 items-center justify-center border-2 border-border shadow-neo-xs active:translate-x-px active:translate-y-px ${
									isSearchActive ? "bg-primary" : "bg-surface"
								}`}>
								<Search
									size={15}
									color={
										isSearchActive
											? colors.primaryForeground
											: colors.foreground
									}
									strokeWidth={2.5}
								/>
							</Pressable>

							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Open operator profile"
								hitSlop={6}
								onPress={() => {
									triggerHaptic();
									router.push("/(tabs)/profile");
								}}
								className={`relative size-9 items-center justify-center border-2 border-border shadow-neo-xs active:translate-x-px active:translate-y-px ${
									isProfileActive
										? "bg-neo-green"
										: "bg-primary"
								}`}>
								{profile?.avatar_url?.startsWith("http") ? (
									<ExpoImage
										source={{ uri: profile.avatar_url }}
										style={{
											width: "100%",
											height: "100%",
										}}
										contentFit="cover"
									/>
								) : (
									<Text
										className={`font-bold text-xs ${
											isProfileActive
												? "text-neo-ink"
												: "text-primary-foreground"
										}`}>
										{initials}
									</Text>
								)}
							</Pressable>
						</>
					);

					if (enableTourSteps) {
						return (
							<Tour.Step
								order={5}
								title="ALERTS, SEARCH & PROFILE"
								description="Check notifications, search the network, or open your profile and replay this tour anytime in Settings."
								placement="bottom"
								className="flex-row items-center gap-2">
								{actionCluster}
							</Tour.Step>
						);
					}

					return (
						<View className="flex-row items-center gap-2">
							{actionCluster}
						</View>
					);
				})()}
			</View>
		</View>
	);
}
