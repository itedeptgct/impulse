import { handleAuthCallbackUrl, syncPrivateProfileEmail } from "@auth/api";
import { useAuthStore } from "@auth/store";
import {
	buildCallbackUrlFromParams,
	isAuthCallbackUrl,
	parseAuthCallbackUrl,
} from "@auth/utils/callback-url";
import * as Haptics from "expo-haptics";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { AlertCircle, ArrowRight, Mail, MailCheck } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	ScrollView,
	Text,
	View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ImpulseWordmark, NeoButton } from "@/components/ui";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

type CallbackOutcome =
	| {
			kind: "email_changed";
			newEmail: string | null;
			hasSession: boolean;
	  }
	| {
			kind: "email_change_pending";
			message: string;
			hasSession: boolean;
	  };

function triggerNotificationHaptic(type: "success" | "error") {
	if (Platform.OS === "web") return;
	const hapticType =
		type === "success"
			? Haptics.NotificationFeedbackType.Success
			: Haptics.NotificationFeedbackType.Error;
	void Haptics.notificationAsync(hapticType).catch(() => {});
}

export default function AuthCallbackScreen() {
	const colors = useThemeColors();
	const insets = useSafeAreaInsets();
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
	const session = useAuthStore((state) => state.session);

	const [error, setError] = useState<string | null>(null);
	const [outcome, setOutcome] = useState<CallbackOutcome | null>(null);
	const handledUrlRef = useRef<string | null>(null);
	const isMountedRef = useRef(true);

	const webWindowUrl =
		Platform.OS === "web" && typeof window !== "undefined"
			? window.location.href
			: null;
	const paramCallbackUrl = buildCallbackUrlFromParams(searchParams);
	const resolvedUrl = isAuthCallbackUrl(pendingCallbackUrl)
		? pendingCallbackUrl
		: isAuthCallbackUrl(linkingUrl)
			? linkingUrl
			: isAuthCallbackUrl(webWindowUrl)
				? webWindowUrl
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
				triggerNotificationHaptic("error");
				setError(
					"This verification link is invalid or has expired. Please request a new one.",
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
			const previousState = useAuthStore.getState();
			const previousUserId = previousState.user?.id ?? null;
			const previousEmail = (
				previousState.user?.email ||
				previousState.profile?.email ||
				""
			)
				.trim()
				.toLowerCase();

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
					return;
				}

				const nextUser = data?.session?.user ?? null;
				const nextEmail = (nextUser?.email || "").trim().toLowerCase();
				const emailChangedByDiff = Boolean(
					previousUserId &&
					nextUser?.id === previousUserId &&
					previousEmail &&
					nextEmail &&
					nextEmail !== previousEmail,
				);

				if (data.message && data.isEmailChange && !emailChangedByDiff) {
					triggerNotificationHaptic("success");
					setOutcome({
						kind: "email_change_pending",
						message: data.message,
						hasSession: Boolean(
							data.session || useAuthStore.getState().session,
						),
					});
					return;
				}

				if (data.isEmailChange || emailChangedByDiff) {
					if (nextUser?.id && nextEmail) {
						await syncPrivateProfileEmail(nextUser.id, nextEmail);
						await useAuthStore.getState().refreshUserData();
					}
					if (!isMountedRef.current) return;
					triggerNotificationHaptic("success");
					toast.success(
						nextEmail
							? `Email updated to ${nextEmail}.`
							: "Your email address has been updated.",
						"Email Updated",
					);
					setOutcome({
						kind: "email_changed",
						newEmail: nextUser?.email ?? null,
						hasSession: Boolean(
							data.session || useAuthStore.getState().session,
						),
					});
					return;
				}

				router.replace("/(tabs)");
			} catch (err: unknown) {
				if (!isMountedRef.current) return;
				setPendingCallbackUrl(null);
				const e = err as Error;
				triggerNotificationHaptic("error");
				setError(
					e?.message ||
						"This verification link is invalid or has expired.",
				);
			}
		}

		void processCallback();
	}, [resolvedUrl, setPasswordRecovery, setPendingCallbackUrl, setSession]);

	const parsedResolved = resolvedUrl
		? parseAuthCallbackUrl(resolvedUrl)
		: null;
	const isRecoveryUrl = parsedResolved?.isRecovery ?? false;
	const isEmailChangeUrl = parsedResolved?.isEmailChange ?? false;

	const continueHref =
		outcome?.hasSession || session ? "/(tabs)" : "/(auth)/sign-in";
	const continueLabel =
		outcome?.hasSession || session
			? "CONTINUE TO IMPULSE"
			: "RETURN TO SIGN IN";

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<ScrollView
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: Math.max(insets.top, 12) + 8,
					paddingBottom: Math.max(insets.bottom, 16) + 20,
					paddingHorizontal: 20,
					maxWidth: 460,
					width: "100%",
					alignSelf: "center",
				}}
				showsVerticalScrollIndicator={false}>
				<View className="flex-row items-center justify-end pb-6">
					<ImpulseWordmark
						variant="ndot"
						showStellaMark
						stellaSize={26}
						textClassName="font-ndot-caps text-xl tracking-tight uppercase"
					/>
				</View>

				{error ? (
					<Animated.View
						entering={FadeInDown.duration(200)}
						className="my-auto border-2 border-border bg-card p-6 shadow-neo">
						<View className="mb-4 size-14 items-center justify-center border-2 border-destructive bg-destructive/10 shadow-neo-sm">
							<AlertCircle
								size={28}
								color="#ff2a00"
								strokeWidth={2.4}
							/>
						</View>
						<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
							VERIFICATION FAILED
						</Text>
						<Text className="mt-3 font-mono text-xs leading-relaxed text-muted-foreground">
							{error}
						</Text>
						<View className="mt-6">
							<NeoButton
								variant="primary"
								size="lg"
								className="h-13 w-full"
								onPress={() =>
									router.replace(
										session ? "/(tabs)" : "/(auth)/sign-in",
									)
								}>
								{session
									? "RETURN TO IMPULSE"
									: "RETURN TO SIGN IN"}
							</NeoButton>
						</View>
					</Animated.View>
				) : outcome?.kind === "email_changed" ? (
					<Animated.View
						entering={FadeInDown.duration(220)}
						className="my-auto border-2 border-border bg-card p-6 shadow-neo">
						<View className="mb-4 size-14 items-center justify-center border-2 border-border bg-neo-green shadow-neo-sm">
							<MailCheck
								size={28}
								color="#000000"
								strokeWidth={2.4}
							/>
						</View>
						<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
							EMAIL UPDATED
						</Text>
						<Text className="mt-3 font-mono text-xs leading-relaxed text-muted-foreground">
							Your email address is verified and active. Use this
							address the next time you sign in to Impulse.
						</Text>

						<View className="mt-5 border-2 border-border bg-surface">
							{outcome.newEmail ? (
								<View className="border-b-2 border-border px-3.5 py-2.5">
									<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
										ACTIVE EMAIL
									</Text>
									<Text
										numberOfLines={1}
										className="mt-0.5 font-bold text-xs text-foreground">
										{outcome.newEmail}
									</Text>
								</View>
							) : null}
							<View className="flex-row items-center justify-between px-3.5 py-2.5">
								<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
									STATUS
								</Text>
								<Text className="font-bold text-2xs tracking-widest text-neo-green-dark uppercase">
									VERIFIED
								</Text>
							</View>
						</View>

						<View className="mt-6">
							<NeoButton
								variant="primary"
								size="lg"
								className="h-13 w-full"
								onPress={() => router.replace(continueHref)}
								endContent={
									<ArrowRight
										size={18}
										color={colors.primaryForeground}
										strokeWidth={2.5}
									/>
								}>
								{continueLabel}
							</NeoButton>
						</View>
					</Animated.View>
				) : outcome?.kind === "email_change_pending" ? (
					<Animated.View
						entering={FadeInDown.duration(220)}
						className="my-auto border-2 border-border bg-card p-6 shadow-neo">
						<View className="mb-4 size-14 items-center justify-center border-2 border-border bg-neo-yellow shadow-neo-sm">
							<Mail size={28} color="#000000" strokeWidth={2.4} />
						</View>
						<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
							ONE MORE STEP
						</Text>
						<Text className="mt-3 font-mono text-xs leading-relaxed text-muted-foreground">
							{outcome.message}
						</Text>
						<Text className="mt-2 font-mono text-xs leading-relaxed text-muted-foreground">
							Open the confirmation link sent to your other email
							address to finish switching your account email.
						</Text>
						<View className="mt-6">
							<NeoButton
								variant="primary"
								size="lg"
								className="h-13 w-full"
								onPress={() => router.replace(continueHref)}
								endContent={
									<ArrowRight
										size={18}
										color={colors.primaryForeground}
										strokeWidth={2.5}
									/>
								}>
								{continueLabel}
							</NeoButton>
						</View>
					</Animated.View>
				) : (
					<View className="my-auto items-center border-2 border-border bg-card p-6 shadow-neo">
						<ActivityIndicator
							size="large"
							color={colors.foreground}
						/>
						<Text className="mt-4 text-center font-bold text-xs tracking-widest text-foreground uppercase">
							{isRecoveryUrl
								? "VERIFYING RECOVERY LINK..."
								: isEmailChangeUrl
									? "CONFIRMING EMAIL CHANGE..."
									: "COMPLETING VERIFICATION..."}
						</Text>
						<Text className="mt-1.5 text-center font-mono text-xs text-muted-foreground">
							Hold on while we secure your account.
						</Text>
					</View>
				)}
			</ScrollView>
		</View>
	);
}
