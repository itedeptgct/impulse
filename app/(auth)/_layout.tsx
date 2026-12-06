import { VerificationSyncErrorView } from "@auth/components/VerificationSyncErrorView";
import { useAuthStore } from "@auth/store";
import { resolveVerificationAccess } from "@auth/utils/verification-gate";
import { Redirect, Stack, usePathname } from "expo-router";
import { ActivityIndicator, View } from "react-native";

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

	const accessState = resolveVerificationAccess({
		session,
		isLoading,
		loadedUserId,
		syncError,
		profile,
		verification,
	});

	if (accessState === "loading") {
		return (
			<View className="flex-1 items-center justify-center bg-background">
				<ActivityIndicator color="#000000" />
			</View>
		);
	}

	if (
		pathname?.includes("sign-up") ||
		pathname?.includes("reset-password") ||
		isPasswordRecovery
	) {
		return <Stack screenOptions={{ headerShown: false }} />;
	}

	if (accessState === "unauthenticated") {
		if (
			pathname?.includes("verification-pending") ||
			pathname?.includes("verification-rejected")
		) {
			return <Redirect href="/(auth)/sign-in" />;
		}
		return <Stack screenOptions={{ headerShown: false }} />;
	}

	if (accessState === "sync_error") {
		return <VerificationSyncErrorView />;
	}

	if (accessState === "approved") {
		return <Redirect href="/(tabs)" />;
	}

	if (accessState === "rejected") {
		if (!pathname?.includes("verification-rejected")) {
			return <Redirect href="/(auth)/verification-rejected" />;
		}
		return <Stack screenOptions={{ headerShown: false }} />;
	}

	if (!pathname?.includes("verification-pending")) {
		return <Redirect href="/(auth)/verification-pending" />;
	}

	return <Stack screenOptions={{ headerShown: false }} />;
}
