import { handleAuthCallbackUrl } from "@auth/api";
import { useAuthStore } from "@auth/store";
import {
	buildCallbackUrlFromParams,
	isAuthCallbackUrl,
	parseAuthCallbackUrl,
} from "@auth/utils/callback-url";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { AlertCircle } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { NeoButton } from "@/components/ui";

export default function AuthCallbackScreen() {
	const linkingUrl = Linking.useLinkingURL();
	const searchParams = useLocalSearchParams();
	const pendingCallbackUrl = useAuthStore(
		(state) => state.pendingCallbackUrl,
	);
	const setPendingCallbackUrl = useAuthStore(
		(state) => state.setPendingCallbackUrl,
	);
	const setSession = useAuthStore((state) => state.setSession);
	const setPasswordRecovery = useAuthStore(
		(state) => state.setPasswordRecovery,
	);

	const [error, setError] = useState<string | null>(null);
	const handledUrlRef = useRef<string | null>(null);
	const isMountedRef = useRef(true);

	const paramCallbackUrl = buildCallbackUrlFromParams(searchParams);
	const resolvedUrl = isAuthCallbackUrl(pendingCallbackUrl)
		? pendingCallbackUrl
		: isAuthCallbackUrl(linkingUrl)
			? linkingUrl
			: paramCallbackUrl;

	useEffect(() => {
		isMountedRef.current = true;
		return () => {
			isMountedRef.current = false;
		};
	}, []);

	useEffect(() => {
		if (resolvedUrl) return;

		const timeoutId = setTimeout(() => {
			if (isMountedRef.current && !handledUrlRef.current) {
				setError(
					"This authentication link is invalid or has expired. Please request a new one.",
				);
			}
		}, 3000);

		return () => {
			clearTimeout(timeoutId);
		};
	}, [resolvedUrl]);

	useEffect(() => {
		if (!resolvedUrl || handledUrlRef.current === resolvedUrl) return;
		handledUrlRef.current = resolvedUrl;
		const targetUrl = resolvedUrl;

		async function processCallback() {
			try {
				const data = await handleAuthCallbackUrl(targetUrl);
				if (!isMountedRef.current) return;

				setPendingCallbackUrl(null);

				const isRecovery =
					data.isRecovery ||
					useAuthStore.getState().isPasswordRecovery;

				if (isRecovery) {
					setPasswordRecovery(true);
				}

				if (data?.session) {
					setSession(data.session);
				}

				if (isRecovery) {
					router.replace("/(auth)/reset-password");
				} else {
					router.replace("/(tabs)");
				}
			} catch (err: unknown) {
				if (!isMountedRef.current) return;
				setPendingCallbackUrl(null);
				const e = err as Error;
				setError(
					e?.message ||
						"This authentication link is invalid or has expired.",
				);
			}
		}

		void processCallback();
	}, [resolvedUrl, setPasswordRecovery, setPendingCallbackUrl, setSession]);

	const isRecoveryUrl = resolvedUrl
		? parseAuthCallbackUrl(resolvedUrl).isRecovery
		: false;

	if (error) {
		return (
			<View className="flex-1 items-center justify-center bg-background px-6">
				<View className="mb-6 size-16 items-center justify-center rounded-none border-2 border-destructive bg-destructive/10">
					<AlertCircle size={32} color="#ff2a00" />
				</View>
				<Text className="text-center font-display text-2xl text-foreground uppercase">
					Authentication Failed
				</Text>
				<Text className="mt-2 text-center font-mono text-xs text-muted-foreground">
					{error}
				</Text>
				<View className="mt-8 w-full max-w-xs">
					<NeoButton
						variant="primary"
						size="lg"
						className="w-full"
						onPress={() => router.replace("/(auth)/sign-in")}>
						RETURN TO SIGN IN
					</NeoButton>
				</View>
			</View>
		);
	}

	return (
		<View className="flex-1 items-center justify-center bg-background px-6">
			<ActivityIndicator size="large" color="#000000" />
			<Text className="mt-4 font-mono text-xs text-muted-foreground uppercase">
				{isRecoveryUrl
					? "Verifying recovery link..."
					: "Completing sign in..."}
			</Text>
		</View>
	);
}
