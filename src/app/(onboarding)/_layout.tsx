import { VerificationSyncErrorView } from "@auth/components/VerificationSyncErrorView";
import { useAuthStore } from "@auth/store";
import { resolveVerificationAccess } from "@auth/utils/verification-gate";
import { Redirect, Stack } from "expo-router";
import { ActivityIndicator, View } from "react-native";

import { useThemeColors } from "@/theme";

export default function OnboardingLayout() {
	const colors = useThemeColors();
	const session = useAuthStore((state) => state.session);
	const isLoading = useAuthStore((state) => state.isLoading);
	const loadedUserId = useAuthStore((state) => state.loadedUserId);
	const syncError = useAuthStore((state) => state.syncError);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);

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
			<View
				style={{ flex: 1, backgroundColor: colors.background }}
				className="flex-1 items-center justify-center bg-background">
				<ActivityIndicator color={colors.foreground} />
			</View>
		);
	}

	if (accessState === "sync_error") {
		return <VerificationSyncErrorView />;
	}

	if (accessState === "approved") {
		return <Redirect href="/(tabs)" />;
	}

	if (accessState === "pending") {
		return <Redirect href="/(auth)/verification-pending" />;
	}

	if (accessState === "rejected") {
		return <Redirect href="/(auth)/verification-rejected" />;
	}

	return (
		<Stack
			screenOptions={{
				headerShown: false,
				contentStyle: { backgroundColor: colors.background },
			}}
		/>
	);
}
