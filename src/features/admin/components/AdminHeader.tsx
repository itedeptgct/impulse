import { signOut } from "@auth/api";
import { useAuthStore } from "@auth/store";
import { router } from "expo-router";
import { ArrowLeft, RefreshCw } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";

import { MobileAlertSheet, NeoButton } from "@/components/ui";
import { useResponsiveLayout } from "@/lib/responsive";

interface AdminHeaderProps {
	onRefresh?: () => void;
	isRefreshing?: boolean;
}

export function AdminHeader({
	onRefresh,
	isRefreshing = false,
}: AdminHeaderProps) {
	const clearSession = useAuthStore((state) => state.clearSession);
	const { showDesktopNav } = useResponsiveLayout();

	const [isSignOutOpen, setIsSignOutOpen] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);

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
							accessibilityLabel="Return to Student Portal">
							<ArrowLeft
								size={16}
								color="#000000"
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
											isRefreshing ? "#ff2a00" : "#000000"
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
									color={isRefreshing ? "#ff2a00" : "#000000"}
									className={
										isRefreshing ? "animate-spin" : ""
									}
								/>
							)}
						</NeoButton>
					) : null}
				</View>
			</View>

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
