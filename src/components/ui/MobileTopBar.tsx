import { signOut } from "@auth/api";
import { UserRoleBadge } from "@auth/components/UserRoleBadge";
import { useAuthStore } from "@auth/store";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	ArrowLeft,
	Bookmark,
	ChevronRight,
	LogOut,
	Search,
	Settings,
	Shield,
} from "lucide-react-native";
import { Drawer, Tour } from "panelui-native";
import React, { useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HawaiiPrismBar, ImpulseWordmark } from "@/components/ui/ImpulseBrand";
import { getGuildInfo } from "@/features/guilds/constants";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";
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
	const queryClient = useQueryClient();
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);

	const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState(false);
	const [confirmSignOut, setConfirmSignOut] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);

	const displayName =
		profile?.display_name ||
		profile?.username ||
		user?.email?.split("@")[0] ||
		"0xKAI";
	const initials = displayName.slice(0, 2).toUpperCase();
	const role = profile?.role || "user";
	const isStaff = role === "admin" || role === "mod" || role === "house_mod";
	const guildData = getGuildInfo(profile?.guild);

	const upperSector = sector.toUpperCase();
	const isFeedScreen = upperSector === "FEED";
	const isSearchActive = upperSector === "SEARCH";
	const isProfileActive =
		upperSector === "PROFILE" || upperSector === "DOSSIER";

	const handleBack = () => {
		triggerHaptic();
		if (onBackPress) {
			onBackPress();
			return;
		}
		if (router.canGoBack()) router.back();
		else router.replace("/(tabs)");
	};

	const navigateFromDrawer = (href: string) => {
		triggerHaptic();
		setIsProfileDrawerOpen(false);
		setConfirmSignOut(false);
		router.push(href as any);
	};

	const handleSignOutPress = async () => {
		triggerHaptic();
		if (!confirmSignOut) {
			setConfirmSignOut(true);
			return;
		}
		if (isSigningOut) return;
		setIsSigningOut(true);
		try {
			await signOut();
			queryClient.clear();
			setIsProfileDrawerOpen(false);
			setConfirmSignOut(false);
			router.replace("/(auth)/sign-in");
		} catch (error: unknown) {
			const err = error as Error;
			toast.error(err.message || "Failed to sign out.");
		} finally {
			setIsSigningOut(false);
		}
	};

	// easter egg, make a 0.1% chance that the name of the user sidebar is Ley's Amazing Sidebar
	const [sideBarTitle] = useState(() =>
		Math.random() < 0.001 ? "Ley's Amazing Sidebar" : "Profile",
	);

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

	const drawerLinks = [
		{
			key: "saved",
			label: "SAVED POSTS",
			icon: Bookmark,
			onPress: () => navigateFromDrawer("/(tabs)/profile?tab=saved"),
		},
		...(isStaff
			? [
					{
						key: "admin",
						label: "ADMIN CONSOLE",
						icon: Shield,
						onPress: () => navigateFromDrawer("/admin"),
					},
				]
			: []),
		{
			key: "settings",
			label: "SETTINGS",
			icon: Settings,
			onPress: () => navigateFromDrawer("/settings"),
		},
	];

	const profileTrigger = (
		<Drawer
			open={isProfileDrawerOpen}
			onOpenChange={(nextOpen) => {
				setIsProfileDrawerOpen(nextOpen);
				if (!nextOpen) {
					setConfirmSignOut(false);
				}
			}}>
			<Drawer.Trigger>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Open profile menu"
					hitSlop={6}
					onPress={() => {
						triggerHaptic();
					}}
					className={`relative size-9 items-center justify-center border-2 border-border shadow-neo-xs active:translate-x-px active:translate-y-px ${
						isProfileActive || isProfileDrawerOpen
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
								isProfileActive || isProfileDrawerOpen
									? "text-neo-ink"
									: "text-primary-foreground"
							}`}>
							{initials}
						</Text>
					)}
				</Pressable>
			</Drawer.Trigger>

			<Drawer.Content
				side="end"
				size="md"
				className="rounded-none border-s-2 border-border bg-background">
				<Drawer.Header
					title={sideBarTitle}
					description={
						profile?.username ? `@${profile.username}` : displayName
					}
					className="border-b-2 border-border pb-3"
				/>

				<Drawer.Body className="py-4">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="View your profile"
						onPress={() => navigateFromDrawer("/(tabs)/profile")}
						className="mb-4 cursor-pointer border-2 border-border bg-card p-3 shadow-neo-xs active:translate-x-px active:translate-y-px active:bg-secondary active:shadow-none">
						<View className="flex-row items-center gap-3">
							<View className="size-12 shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-primary">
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
									<Text className="font-bold text-sm text-primary-foreground">
										{initials}
									</Text>
								)}
							</View>
							<View className="min-w-0 flex-1">
								<Text
									numberOfLines={1}
									className="font-ndot-caps text-lg leading-none text-foreground uppercase">
									{displayName}
								</Text>
								<Text
									numberOfLines={1}
									className="mt-1 font-mono text-2xs text-muted-foreground">
									@
									{profile?.username ||
										user?.email?.split("@")[0] ||
										"user"}
								</Text>
							</View>
							<ChevronRight
								size={16}
								color={colors.mutedForeground}
								strokeWidth={2.4}
							/>
						</View>

						<View className="mt-3 flex-row flex-wrap items-center gap-1.5">
							<UserRoleBadge
								role={profile?.role}
								accountType={profile?.account_type}
								isVerified={verification?.status === "approved"}
								guild={
									profile?.role === "house_mod"
										? profile.guild
										: undefined
								}
								size="sm"
							/>
							{guildData ? (
								<View className="border border-border bg-surface px-2 py-0.5">
									<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
										{guildData.houseSymbol} ·{" "}
										{guildData.name}
									</Text>
								</View>
							) : null}
						</View>
					</Pressable>

					<Text className="mb-2 font-mono text-2xs tracking-widest text-muted-foreground uppercase">
						NAVIGATION
					</Text>
					<View className="border-2 border-border bg-surface shadow-neo-xs">
						{drawerLinks.map((item, idx) => {
							const Icon = item.icon;
							return (
								<Pressable
									key={item.key}
									accessibilityRole="button"
									accessibilityLabel={item.label}
									onPress={item.onPress}
									className={`min-h-12 flex-row items-center justify-between px-3.5 py-3 active:bg-secondary ${
										idx < drawerLinks.length - 1
											? "border-b-2 border-border"
											: ""
									}`}>
									<View className="flex-row items-center gap-3">
										<Icon
											size={16}
											color={colors.foreground}
											strokeWidth={2.4}
										/>
										<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
											{item.label}
										</Text>
									</View>
									<ChevronRight
										size={15}
										color={colors.mutedForeground}
										strokeWidth={2.4}
									/>
								</Pressable>
							);
						})}
					</View>
				</Drawer.Body>

				<Drawer.Footer className="border-t-2 border-border pt-3">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={
							confirmSignOut ? "Confirm sign out" : "Sign out"
						}
						disabled={isSigningOut}
						onPress={() => void handleSignOutPress()}
						className={`h-11 w-full flex-row items-center justify-center gap-2 border-2 border-destructive shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none ${
							confirmSignOut ? "bg-destructive" : "bg-surface"
						}`}>
						{isSigningOut ? (
							<ActivityIndicator
								size="small"
								color={
									confirmSignOut
										? colors.destructiveForeground
										: colors.destructive
								}
							/>
						) : (
							<>
								<LogOut
									size={15}
									color={
										confirmSignOut
											? colors.destructiveForeground
											: colors.destructive
									}
									strokeWidth={2.5}
								/>
								<Text
									className={`font-bold text-xs tracking-wider uppercase ${
										confirmSignOut
											? "text-destructive-solid-foreground"
											: "text-destructive"
									}`}>
									{confirmSignOut
										? "CONFIRM SIGN OUT"
										: "SIGN OUT"}
								</Text>
							</>
						)}
					</Pressable>
				</Drawer.Footer>
			</Drawer.Content>
		</Drawer>
	);

	const actionCluster = (
		<>
			{!isFeedScreen && (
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
			)}

			{profileTrigger}
		</>
	);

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
						className="flex-row items-center active:opacity-80">
						<ImpulseWordmark
							variant="display"
							showStellaMark
							stellaSize={26}
							suffix={sector}
							dotColor={dotColor}
							textClassName="font-display text-2xl leading-none tracking-tight uppercase"
						/>
					</Pressable>
				</View>

				{enableTourSteps ? (
					<Tour.Step
						order={5}
						title="PROFILE & MENU"
						description="Open your profile drawer for your profile, saved posts, and Settings. Replay this tour anytime in Settings."
						placement="bottom"
						className="flex-row items-center gap-2">
						{actionCluster}
					</Tour.Step>
				) : (
					<View className="flex-row items-center gap-2">
						{actionCluster}
					</View>
				)}
			</View>
			<HawaiiPrismBar />
		</View>
	);
}
