import { signOut } from "@auth/api";
import { useAuthStore } from "@auth/store";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { AlertTriangle, LogOut, RefreshCw } from "lucide-react-native";
import { useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NeoButton } from "@/components/ui";
import { LAYOUT_WIDTHS } from "@/lib/responsive";
import { ThemedStatusBar, useThemeColors } from "@/theme";

export function VerificationSyncErrorView() {
	const colors = useThemeColors();
	const insets = useSafeAreaInsets();
	const queryClient = useQueryClient();
	const syncError = useAuthStore((state) => state.syncError);
	const refreshUserData = useAuthStore((state) => state.refreshUserData);
	const clearSession = useAuthStore((state) => state.clearSession);

	const [isRetrying, setIsRetrying] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);

	const handleRetry = async () => {
		if (Platform.OS !== "web") {
			void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
				() => {},
			);
		}
		setIsRetrying(true);
		try {
			await refreshUserData();
		} finally {
			setIsRetrying(false);
		}
	};

	const handleSignOut = async () => {
		setIsSigningOut(true);
		try {
			await signOut();
			queryClient.clear();
			clearSession();
			router.replace("/(onboarding)/onboarding");
		} catch {
			clearSession();
			router.replace("/(onboarding)/onboarding");
		} finally {
			setIsSigningOut(false);
		}
	};

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<ScrollView
				contentContainerStyle={{
					flexGrow: 1,
					justifyContent: "center",
					paddingTop: Math.max(insets.top, 16) + 12,
					paddingBottom: Math.max(insets.bottom, 16) + 20,
					paddingHorizontal: 20,
					maxWidth: LAYOUT_WIDTHS.authCard,
					width: "100%",
					alignSelf: "center",
				}}
				showsVerticalScrollIndicator={false}>
				<View className="border-2 border-border bg-card p-6 shadow-neo">
					<View className="mb-4 size-14 items-center justify-center border-2 border-destructive bg-destructive-subtle shadow-neo-xs">
						<AlertTriangle
							size={26}
							color="#ff2a00"
							strokeWidth={2.4}
						/>
					</View>

					<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
						UNABLE TO VERIFY ACCESS
					</Text>

					<Text className="mt-3 font-mono text-xs leading-relaxed text-muted-foreground">
						{syncError ||
							"We could not verify your account status right now. Check your connection and try again."}
					</Text>

					<View className="mt-6 gap-3">
						<NeoButton
							variant="primary"
							size="lg"
							className="h-13 w-full"
							loading={isRetrying}
							disabled={isRetrying || isSigningOut}
							onPress={() => void handleRetry()}
							startContent={
								<RefreshCw
									size={16}
									color={colors.primaryForeground}
									strokeWidth={2.4}
								/>
							}>
							RETRY SYNC
						</NeoButton>

						<NeoButton
							variant="outline"
							size="lg"
							className="h-12 w-full bg-surface"
							loading={isSigningOut}
							disabled={isRetrying || isSigningOut}
							onPress={() => void handleSignOut()}
							startContent={
								<LogOut
									size={16}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
							}>
							SIGN OUT
						</NeoButton>
					</View>
				</View>
			</ScrollView>
		</View>
	);
}
