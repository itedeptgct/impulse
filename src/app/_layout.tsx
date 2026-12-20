import { VerificationSyncErrorView } from "@auth/components/VerificationSyncErrorView";
import { useAuthStore } from "@auth/store";
import { isAuthCallbackUrl } from "@auth/utils/callback-url";
import {
	getPostAuthRoute,
	isRouteAllowedWhileUnverified,
	resolveVerificationAccess,
} from "@auth/utils/verification-gate";
import { Anton_400Regular } from "@expo-google-fonts/anton";
import {
	CourierPrime_400Regular,
	CourierPrime_400Regular_Italic,
	CourierPrime_700Bold,
	CourierPrime_700Bold_Italic,
} from "@expo-google-fonts/courier-prime";
import {
	JetBrainsMono_400Regular,
	JetBrainsMono_400Regular_Italic,
} from "@expo-google-fonts/jetbrains-mono";
import {
	isSupabaseConfigured,
	supabase,
	supabaseConfigError,
} from "@lib/supabase";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import {
	DarkTheme,
	DefaultTheme,
	router,
	Stack,
	type Theme,
	ThemeProvider,
	usePathname,
} from "expo-router";
import { AlertTriangle } from "lucide-react-native";
import { PanelUIProvider } from "panelui-native";
import { useEffect, useMemo, useRef } from "react";
import {
	ActivityIndicator,
	Platform,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { WebAppShell } from "@/components/layout";
import { MobileAlertSheet, NeoCard } from "@/components/ui";
import { DispatchComposerModal } from "@/features/dispatch/components/DispatchComposerModal";
import { useDispatchComposerStore } from "@/features/dispatch/store";
import {
	useNotificationRealtime,
	resolveNotificationRoute,
	registerForPushNotificationsAsync,
	setupNotificationResponseListener,
	setupPushTokenRefreshListener,
} from "@/features/notifications";
import { WorkspaceTourProvider } from "@/features/onboarding/components/WorkspaceTourProvider";
import { useOnboardingStore } from "@/features/onboarding/store";
import { PostComposerModal } from "@/features/posts/components/PostComposerModal";
import { invalidateFeedCaches } from "@/features/posts/queries";
import { useComposerStore } from "@/features/posts/store";
import { useGlobalPresence } from "@/features/presence";
import { useSocialStore } from "@/features/social";
import { useUpdatePreferencesStore } from "@/features/updates";
import { queryClient } from "@/lib/queryClient";
import { isStandaloneWebRoute, useResponsiveLayout } from "@/lib/responsive";

import "@theme/global.css";

import { ThemedStatusBar, useThemeColors, useThemeStore } from "@/theme";

// oxlint-disable-next-line react/only-export-components
export const unstable_settings = {
	anchor: "(tabs)",
	initialRouteName: "(tabs)",
};

function NotificationRealtimeSync({ userId }: { userId?: string | null }) {
	useNotificationRealtime(userId);
	return null;
}

export default function RootLayout() {
	const user = useAuthStore((state) => state.user);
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
	const { showDesktopNav } = useResponsiveLayout();
	const userId = user?.id;

	const accessState = resolveVerificationAccess({
		session,
		isLoading,
		loadedUserId,
		syncError,
		profile,
		verification,
	});
	const isApproved = accessState === "approved";
	const isComposerOpen = useComposerStore((state) => state.isOpen);
	const composerInitialTray = useComposerStore((state) => state.initialTray);
	const closeComposer = useComposerStore((state) => state.closeComposer);
	const isDispatchComposerOpen = useDispatchComposerStore(
		(state) => state.isOpen,
	);
	const closeDispatchComposer = useDispatchComposerStore(
		(state) => state.closeComposer,
	);
	const setLastCreatedDispatch = useDispatchComposerStore(
		(state) => state.setLastCreated,
	);
	const sessionExpiredMessage = useAuthStore(
		(state) => state.sessionExpiredMessage,
	);
	const dismissSessionExpired = useAuthStore(
		(state) => state.dismissSessionExpired,
	);
	const lastHandledResponseIdRef = useRef<string | null>(null);
	const themeColors = useThemeColors();
	const navigationTheme = useMemo<Theme>(() => {
		const base = themeColors.isDark ? DarkTheme : DefaultTheme;
		return {
			...base,
			dark: themeColors.isDark,
			colors: {
				...base.colors,
				primary: themeColors.primary,
				background: themeColors.background,
				card: themeColors.surface,
				text: themeColors.foreground,
				border: themeColors.border,
				notification: themeColors.accent,
			},
		};
	}, [themeColors]);

	useEffect(() => {
		if (Platform.OS !== "web" || typeof document === "undefined") return;
		document.documentElement.style.backgroundColor = themeColors.background;
		document.body.style.backgroundColor = themeColors.background;
	}, [themeColors.background]);

	useGlobalPresence(isApproved);

	useEffect(() => {
		if (!userId) {
			useOnboardingStore.getState().reset();
			useSocialStore.getState().reset();
		} else if (isApproved) {
			void useSocialStore.getState().loadSocialState(userId);
		}
	}, [userId, isApproved]);

	useEffect(() => {
		if (isPasswordRecovery || !session) return;
		if (accessState !== "pending" && accessState !== "rejected") return;
		if (isRouteAllowedWhileUnverified(pathname)) return;
		router.replace(getPostAuthRoute(accessState));
	}, [accessState, isPasswordRecovery, pathname, session]);

	useEffect(() => {
		const captureCallbackUrl = (incomingUrl: string | null | undefined) => {
			if (isAuthCallbackUrl(incomingUrl)) {
				useAuthStore.getState().setPendingCallbackUrl(incomingUrl!);
			}
		};

		captureCallbackUrl(Linking.getLinkingURL());
		void Linking.getInitialURL().then(captureCallbackUrl);

		const subscription = Linking.addEventListener("url", ({ url }) => {
			captureCallbackUrl(url);
		});

		return () => {
			subscription.remove();
		};
	}, []);

	useEffect(() => {
		if (!userId || !isApproved) return;
		void registerForPushNotificationsAsync(userId);
		return setupPushTokenRefreshListener(userId);
	}, [userId, isApproved]);

	useEffect(() => {
		if (!userId || !isApproved || Platform.OS === "web") return;

		let isMounted = true;
		void Notifications.getLastNotificationResponseAsync().then(
			(response) => {
				if (!isMounted || !response) return;
				const responseId = response.notification.request.identifier;
				if (
					responseId &&
					lastHandledResponseIdRef.current === responseId
				) {
					return;
				}
				if (responseId) {
					lastHandledResponseIdRef.current = responseId;
				}
				const targetRoute = resolveNotificationRoute(
					response.notification.request.content.data,
				);
				if (targetRoute) {
					router.push(targetRoute as never);
				}
			},
		);

		return () => {
			isMounted = false;
		};
	}, [userId, isApproved]);

	useEffect(() => {
		if (!isApproved) return;
		return setupNotificationResponseListener((path, response) => {
			const responseId = response?.notification?.request?.identifier;
			if (responseId && lastHandledResponseIdRef.current === responseId) {
				return;
			}
			if (responseId) {
				lastHandledResponseIdRef.current = responseId;
			}
			router.push(path as never);
		});
	}, [isApproved]);

	useEffect(() => {
		if (sessionExpiredMessage) {
			queryClient.clear();
		}
	}, [sessionExpiredMessage]);

	const [fontsLoaded] = useFonts({
		Anton_400Regular,
		CourierPrime_400Regular,
		CourierPrime_400Regular_Italic,
		CourierPrime_700Bold,
		CourierPrime_700Bold_Italic,
		JetBrainsMono_400Regular,
		JetBrainsMono_400Regular_Italic,
		Ndot57: require("../../assets/fonts/Ndot57-Regular.otf"),
		Ndot57Caps: require("../../assets/fonts/Ndot57Caps-Regular.otf"),
	});

	useEffect(() => {
		void useThemeStore.getState().hydrate();
		void useUpdatePreferencesStore.getState().hydrate();

		if (!isSupabaseConfigured) {
			return;
		}

		const syncUserData = (userId: string | undefined) => {
			if (!userId) return;
			void useAuthStore.getState().syncUserData(userId);
		};

		void supabase.auth.getSession().then(({ data: { session } }) => {
			useAuthStore.getState().setSession(session);
			syncUserData(session?.user?.id);
		});

		const {
			data: { subscription },
		} = supabase.auth.onAuthStateChange((event, session) => {
			if (event === "PASSWORD_RECOVERY") {
				useAuthStore.getState().setPasswordRecovery(true);
			}
			useAuthStore.getState().setSession(session);
			syncUserData(session?.user?.id);
		});

		return () => {
			subscription.unsubscribe();
		};
	}, []);

	if (!fontsLoaded) {
		return (
			<View
				style={{ flex: 1, backgroundColor: themeColors.background }}
				className="flex-1 items-center justify-center bg-background">
				<ActivityIndicator color={themeColors.foreground} />
			</View>
		);
	}

	if (!isSupabaseConfigured) {
		return (
			<View className="flex-1 items-center justify-center bg-background px-6">
				<ThemedStatusBar />
				<NeoCard className="w-full max-w-md items-center p-6 text-center shadow-neo">
					<View className="mb-4 border-2 border-border bg-destructive p-3 shadow-neo-sm">
						<AlertTriangle
							size={32}
							color={themeColors.destructiveForeground}
							strokeWidth={2.5}
						/>
					</View>
					<Text className="font-display text-2xl tracking-tight text-foreground uppercase">
						CONFIGURATION REQUIRED
					</Text>
					<Text className="mt-3 text-center font-mono text-xs leading-relaxed text-foreground">
						{supabaseConfigError}
					</Text>
					<View className="mt-4 w-full border-t border-border/20 pt-4">
						<Text className="text-center font-mono text-2xs leading-relaxed text-muted-foreground">
							Please add the required variables to your .env file
							and restart the development server.
						</Text>
					</View>
				</NeoCard>
			</View>
		);
	}

	const showUnverifiedVeil =
		Boolean(session) &&
		!isPasswordRecovery &&
		!isRouteAllowedWhileUnverified(pathname) &&
		!isApproved;

	const isDesktopShellActive =
		showDesktopNav &&
		isApproved &&
		!isPasswordRecovery &&
		!isStandaloneWebRoute(pathname);

	const inlineComposer =
		isDesktopShellActive && session ? (
			isComposerOpen ? (
				<PostComposerModal
					inline
					visible={isComposerOpen}
					initialTray={composerInitialTray}
					onClose={closeComposer}
					onCreated={() => {
						void invalidateFeedCaches();
						closeComposer();
						router.replace("/(tabs)");
					}}
				/>
			) : isDispatchComposerOpen ? (
				<DispatchComposerModal
					inline
					visible={isDispatchComposerOpen}
					onClose={closeDispatchComposer}
					onCreated={(newDispatch) => {
						setLastCreatedDispatch(newDispatch);
						closeDispatchComposer();
						router.navigate("/(tabs)/dispatch");
					}}
				/>
			) : null
		) : null;

	return (
		<GestureHandlerRootView
			style={{ flex: 1, backgroundColor: themeColors.background }}>
			<ThemedStatusBar />
			<SafeAreaProvider>
				<QueryClientProvider client={queryClient}>
					<PanelUIProvider>
						<NotificationRealtimeSync
							userId={isApproved ? user?.id : null}
						/>
						<WorkspaceTourProvider>
							<ThemeProvider value={navigationTheme}>
								<WebAppShell inlineComposer={inlineComposer}>
									<Stack
										screenOptions={{
											headerShown: false,
											contentStyle: {
												backgroundColor:
													themeColors.background,
											},
										}}>
										<Stack.Screen
											name="(tabs)"
											options={{ headerShown: false }}
										/>
										<Stack.Screen
											name="post/[id]"
											options={{ headerShown: false }}
										/>
										<Stack.Screen
											name="u/[username]"
											options={{ headerShown: false }}
										/>
										<Stack.Screen
											name="legal/terms"
											options={{ headerShown: false }}
										/>
										<Stack.Screen
											name="legal/privacy"
											options={{ headerShown: false }}
										/>
										<Stack.Screen
											name="developers"
											options={{ headerShown: false }}
										/>
										<Stack.Screen
											name="settings"
											options={{ headerShown: false }}
										/>
										<Stack.Screen
											name="messages/[id]"
											options={{ headerShown: false }}
										/>
										<Stack.Screen
											name="messages/new"
											options={{
												presentation: "modal",
												headerShown: false,
											}}
										/>
									</Stack>
								</WebAppShell>
							</ThemeProvider>
						</WorkspaceTourProvider>
						{showUnverifiedVeil ? (
							<View
								style={StyleSheet.absoluteFill}
								className="z-50 bg-background">
								{accessState === "sync_error" ? (
									<VerificationSyncErrorView />
								) : (
									<View className="flex-1 items-center justify-center bg-background">
										<ActivityIndicator
											color={themeColors.foreground}
											size="large"
										/>
									</View>
								)}
							</View>
						) : null}
						{session && isApproved && !isDesktopShellActive ? (
							<>
								<PostComposerModal
									visible={isComposerOpen}
									initialTray={composerInitialTray}
									onClose={closeComposer}
									onCreated={() => {
										void invalidateFeedCaches();
										closeComposer();
										router.replace("/(tabs)");
									}}
								/>
								<DispatchComposerModal
									visible={isDispatchComposerOpen}
									onClose={closeDispatchComposer}
									onCreated={(newDispatch) => {
										setLastCreatedDispatch(newDispatch);
										closeDispatchComposer();
										router.navigate("/(tabs)/dispatch");
									}}
								/>
							</>
						) : null}
						<MobileAlertSheet
							open={Boolean(sessionExpiredMessage)}
							onOpenChange={(open) => {
								if (!open) {
									dismissSessionExpired();
								}
							}}
							title="Session Expired"
							description={sessionExpiredMessage ?? undefined}
							type="warning"
							actions={[
								{
									label: "SIGN IN",
									variant: "primary",
									onPress: () => {
										dismissSessionExpired();
										router.replace("/(auth)/sign-in");
									},
								},
								{
									label: "Dismiss",
									variant: "outline",
									onPress: () => {
										dismissSessionExpired();
									},
								},
							]}
						/>
					</PanelUIProvider>
				</QueryClientProvider>
			</SafeAreaProvider>
		</GestureHandlerRootView>
	);
}
