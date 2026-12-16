import { signOut } from "@auth/api";
import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import {
	ArrowLeft,
	LayoutGrid,
	List,
	RefreshCw,
	Shield,
} from "lucide-react-native";
import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { MobileAlertSheet, NeoButton } from "@/components/ui";
import { useResponsiveLayout } from "@/lib/responsive";
import { useThemeColors } from "@/theme";

import { useAdminViewMode } from "../hooks/useAdminViewMode";
import { StaffPermissionsModal } from "./StaffPermissionsModal";

interface AdminHeaderProps {
	onRefresh?: () => void;
	isRefreshing?: boolean;
	showViewToggle?: boolean;
}

export function AdminHeader({
	onRefresh,
	isRefreshing = false,
	showViewToggle = false,
}: AdminHeaderProps) {
	const clearSession = useAuthStore((state) => state.clearSession);
	const { showDesktopNav } = useResponsiveLayout();
	const { viewMode, setViewMode } = useAdminViewMode();
	const colors = useThemeColors();

	const [isSignOutOpen, setIsSignOutOpen] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);
	const [isPermissionsOpen, setIsPermissionsOpen] = useState(false);

	const handleSignOut = async () => {
		setIsSigningOut(true);
		try {
			await signOut();
			clearSession();
			setIsSignOutOpen(false);
			router.replace("/(onboarding)/onboarding");
		} finally {
			setIsSigningOut(false);
		}
	};

	return (
		<View className="border-b-2 border-border bg-background">
			<View
				className={`flex-row items-center justify-between ${
					showDesktopNav ? "px-6 py-3.5" : "bg-card px-4 py-3"
				}`}>
				<View className="flex-row items-center gap-2.5">
					{!showDesktopNav ? (
						<NeoButton
							size="sm"
							variant="outline"
							className="size-9 px-0"
							onPress={() => router.replace("/(tabs)")}
							accessibilityLabel="Return to Campus Feed">
							<ArrowLeft
								size={16}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</NeoButton>
					) : (
						<View className="size-2.5 border border-border bg-neo-yellow" />
					)}

					<View className="flex-col">
						<Text
							className={
								showDesktopNav
									? "font-display text-2xl leading-none tracking-tight text-foreground uppercase"
									: "font-ndot-caps text-base tracking-tight text-foreground uppercase sm:text-lg"
							}>
							Admin Moderation
						</Text>
					</View>
				</View>

				<View className="flex-row items-center gap-2">
					{showViewToggle ? (
						<View
							accessibilityRole="tablist"
							className="flex-row border-2 border-border bg-surface shadow-neo-xs">
							<Pressable
								accessibilityRole="tab"
								accessibilityLabel="Grid view"
								accessibilityState={{
									selected: viewMode === "grid",
								}}
								onPress={() => {
									if (Platform.OS !== "web") {
										void Haptics.impactAsync(
											Haptics.ImpactFeedbackStyle.Light,
										).catch(() => {});
									}
									setViewMode("grid");
								}}
								className={`size-8 cursor-pointer items-center justify-center border-r-2 border-border ${
									viewMode === "grid"
										? "bg-primary"
										: "bg-surface active:bg-secondary"
								}`}>
								<LayoutGrid
									size={14}
									color={
										viewMode === "grid"
											? colors.primaryForeground
											: colors.foreground
									}
									strokeWidth={2.4}
								/>
							</Pressable>
							<Pressable
								accessibilityRole="tab"
								accessibilityLabel="List view"
								accessibilityState={{
									selected: viewMode === "list",
								}}
								onPress={() => {
									if (Platform.OS !== "web") {
										void Haptics.impactAsync(
											Haptics.ImpactFeedbackStyle.Light,
										).catch(() => {});
									}
									setViewMode("list");
								}}
								className={`size-8 cursor-pointer items-center justify-center ${
									viewMode === "list"
										? "bg-primary"
										: "bg-surface active:bg-secondary"
								}`}>
								<List
									size={14}
									color={
										viewMode === "list"
											? colors.primaryForeground
											: colors.foreground
									}
									strokeWidth={2.4}
								/>
							</Pressable>
						</View>
					) : null}

					{onRefresh ? (
						<NeoButton
							size="sm"
							variant="outline"
							className={showDesktopNav ? "px-3" : "size-9 px-0"}
							onPress={onRefresh}
							disabled={isRefreshing}
							accessibilityLabel="Refresh Data"
							startContent={
								showDesktopNav ? (
									<RefreshCw
										size={14}
										color={
											isRefreshing
												? colors.destructive
												: colors.foreground
										}
										className={
											isRefreshing ? "animate-spin" : ""
										}
									/>
								) : undefined
							}>
							{showDesktopNav ? (
								"REFRESH"
							) : (
								<RefreshCw
									size={14}
									color={
										isRefreshing
											? colors.destructive
											: colors.foreground
									}
									className={
										isRefreshing ? "animate-spin" : ""
									}
								/>
							)}
						</NeoButton>
					) : null}

					<NeoButton
						size="sm"
						variant="outline"
						className={showDesktopNav ? "px-3" : "size-9 px-0"}
						onPress={() => setIsPermissionsOpen(true)}
						accessibilityLabel="View Staff Permissions Matrix"
						startContent={
							showDesktopNav ? (
								<Shield
									size={14}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
							) : undefined
						}>
						{showDesktopNav ? (
							"PERMISSIONS"
						) : (
							<Shield
								size={14}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
						)}
					</NeoButton>
				</View>
			</View>

			<StaffPermissionsModal
				open={isPermissionsOpen}
				onOpenChange={setIsPermissionsOpen}
			/>

			<MobileAlertSheet
				open={isSignOutOpen}
				onOpenChange={setIsSignOutOpen}
				title="Sign Out"
				type="warning"
				description="Are you sure you want to end your Impulse Admin session?"
				actions={[
					{
						label: "Sign Out",
						onPress: handleSignOut,
						variant: "destructive",
						loading: isSigningOut,
					},
					{
						label: "Cancel",
						onPress: () => setIsSignOutOpen(false),
						variant: "outline",
					},
				]}
			/>
		</View>
	);
}
