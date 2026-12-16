import { VerificationSyncErrorView } from "@auth/components/VerificationSyncErrorView";
import { useAuthStore } from "@auth/store";
import { resolveVerificationAccess } from "@auth/utils/verification-gate";
import { router, Stack, usePathname } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { useThemeColors } from "@/theme";

type AuthRedirectTarget =
	| "/(auth)/sign-in"
	| "/(auth)/verification-pending"
	| "/(auth)/verification-rejected"
	| "/(tabs)";

export default function AuthLayout() {
	const session = useAuthStore((state) => state.session);
	const isLoading = useAuthStore((state) => state.isLoading);
	const loadedUserId = useAuthStore((state) => state.loadedUserId);
	const syncError = useAuthStore((state) => state.syncError);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);
	const isPasswordRecovery = useAuthStore(
		(state) => state.isPasswordRecovery,
	);
	const pathname = usePathname();
	const colors = useThemeColors();

	const accessState = resolveVerificationAccess({
		session,
		isLoading,
		loadedUserId,
		syncError,
		profile,
		verification,
	});

	const isBypassRoute = Boolean(
		pathname?.includes("sign-up") ||
		pathname?.includes("reset-password") ||
		pathname === "/legal" ||
		pathname?.startsWith("/legal/") ||
		isPasswordRecovery,
	);

	let redirectTarget: AuthRedirectTarget | null = null;
	if (!isBypassRoute) {
		if (accessState === "unauthenticated") {
			if (
				pathname?.includes("verification-pending") ||
				pathname?.includes("verification-rejected")
			) {
				redirectTarget = "/(auth)/sign-in";
			}
		} else if (accessState === "approved") {
			redirectTarget = "/(tabs)";
		} else if (accessState === "rejected") {
			if (!pathname?.includes("verification-rejected")) {
				redirectTarget = "/(auth)/verification-rejected";
			}
		} else if (accessState === "pending") {
			if (!pathname?.includes("verification-pending")) {
				redirectTarget = "/(auth)/verification-pending";
			}
		}
	}

	useEffect(() => {
		if (!redirectTarget) return;
		router.replace(redirectTarget);
	}, [redirectTarget]);

	const showLoadingOverlay =
		!isBypassRoute &&
		(accessState === "loading" || redirectTarget !== null);
	const showSyncErrorOverlay = !isBypassRoute && accessState === "sync_error";

	return (
		<View
			style={{ flex: 1, backgroundColor: colors.background }}
			className="flex-1 bg-background">
			<Stack
				screenOptions={{
					headerShown: false,
					contentStyle: { backgroundColor: colors.background },
				}}
			/>
			{showLoadingOverlay ? (
				<View
					style={StyleSheet.absoluteFill}
					className="z-50 items-center justify-center bg-background">
					<ActivityIndicator color={colors.foreground} />
				</View>
			) : null}
			{showSyncErrorOverlay ? (
				<View
					style={StyleSheet.absoluteFill}
					className="z-50 bg-background">
					<VerificationSyncErrorView />
				</View>
			) : null}
		</View>
	);
}
