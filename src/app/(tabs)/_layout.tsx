import { VerificationSyncErrorView } from "@auth/components/VerificationSyncErrorView";
import { useAuthStore } from "@auth/store";
import {
	getPostAuthRoute,
	resolveVerificationAccess,
} from "@auth/utils/verification-gate";
import * as Haptics from "expo-haptics";
import { Redirect, Tabs, router, usePathname } from "expo-router";
import {
	Bell,
	Building2,
	MessageCircle,
	Radio,
	Rows2,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo } from "react";
import {
	ActivityIndicator,
	Platform,
	useWindowDimensions,
	View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FloatingTabBar, type FloatingTabBarItem } from "@/components/layout";
import { WipNoticeDialog } from "@/components/ui";
import { fetchConversations } from "@/features/messages/api";
import { useMessagesStore } from "@/features/messages/store";
import { useUnreadNotificationCount } from "@/features/notifications";
import { useOnboardingStore } from "@/features/onboarding/store";
import { useBookmarksStore } from "@/features/posts/bookmarks";
import { useComposerStore } from "@/features/posts/store";
import { useResponsiveLayout } from "@/lib/responsive";
import { emitTabReselect, type TabReselectKey } from "@/lib/tab-events";
import { useThemeColors } from "@/theme";

const triggerTabHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

const TAB_ORDER = [
	"guilds",
	"dispatch",
	"index",
	"alerts",
	"messages",
] as const;

export default function TabsLayout() {
	const session = useAuthStore((state) => state.session);
	const isLoading = useAuthStore((state) => state.isLoading);
	const loadedUserId = useAuthStore((state) => state.loadedUserId);
	const syncError = useAuthStore((state) => state.syncError);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);
	const isPasswordRecovery = useAuthStore(
		(state) => state.isPasswordRecovery,
	);
	const sessionExpiredMessage = useAuthStore(
		(state) => state.sessionExpiredMessage,
	);
	const hydratedUserId = useOnboardingStore((state) => state.hydratedUserId);
	const tourOpen = useOnboardingStore((state) => state.tourOpen);
	const pendingAutoStartTour = useOnboardingStore(
		(state) => state.pendingAutoStartTour,
	);
	const hydrateForUser = useOnboardingStore((state) => state.hydrateForUser);

	const accessState = resolveVerificationAccess({
		session,
		isLoading,
		loadedUserId,
		syncError,
		profile,
		verification,
	});
	const isApproved = accessState === "approved";
	const insets = useSafeAreaInsets();
	const pathname = usePathname();
	const { width: screenWidth } = useWindowDimensions();
	const { showDesktopNav } = useResponsiveLayout();
	const colors = useThemeColors();

	const isComposerOpen = useComposerStore((state) => state.isOpen);

	const totalUnreadCount = useMessagesStore((s) =>
		s.conversations.reduce((acc, c) => acc + c.unread_count, 0),
	);
	const { data: unreadAlertsCount = 0 } = useUnreadNotificationCount(
		isApproved ? session?.user?.id : undefined,
	);

	useEffect(() => {
		const uid = session?.user?.id;
		if (!uid || !isApproved) return;
		void hydrateForUser(uid);
		void fetchConversations(uid)
			.then((data) => useMessagesStore.getState().setConversations(data))
			.catch(() => {});
		void useBookmarksStore.getState().loadBookmarks(uid);
	}, [session?.user?.id, isApproved, hydrateForUser]);

	// I present you
	// the worst gesture detection code in the history of mankind
	// but it works and I don't care enough to fix it
	// sponsored by tyrone from cebu
	const currentRoute = pathname.includes("guilds")
		? "guilds"
		: pathname.includes("dispatch")
			? "dispatch"
			: pathname.includes("alerts")
				? "alerts"
				: pathname.includes("messages")
					? "messages"
					: pathname.includes("search")
						? "search"
						: pathname.includes("profile")
							? "profile"
							: "index";

	const currentIndex = TAB_ORDER.indexOf(
		currentRoute as (typeof TAB_ORDER)[number],
	);
	const dragX = useSharedValue(0);
	const swipeProgress = useSharedValue(0);
	const currentIndexSV = useSharedValue(currentIndex);
	const isComposerOpenSV = useSharedValue(isComposerOpen);
	const screenWidthSV = useSharedValue(screenWidth);
	const didCommitSV = useSharedValue(false);

	useEffect(() => {
		currentIndexSV.set(currentIndex);
	}, [currentIndex, currentIndexSV]);

	useEffect(() => {
		isComposerOpenSV.set(isComposerOpen);
	}, [isComposerOpen, isComposerOpenSV]);

	useEffect(() => {
		screenWidthSV.set(screenWidth);
	}, [screenWidth, screenWidthSV]);

	const commitTabSwitch = useCallback((targetIndex: number) => {
		const targetRoute = TAB_ORDER[targetIndex];
		if (!targetRoute) return;
		triggerTabHaptic();
		router.navigate(
			targetRoute === "index"
				? "/(tabs)"
				: (`/(tabs)/${targetRoute}` as any),
		);
	}, []);

	const panGesture = useMemo(() => {
		return Gesture.Pan()
			.enabled(Platform.OS !== "web" && !showDesktopNav)
			.activeOffsetX([-20, 20])
			.failOffsetY([-14, 14])
			.cancelsTouchesInView(false)
			.onBegin(() => {
				"worklet";
				didCommitSV.set(false);
			})
			.onUpdate((e) => {
				"worklet";
				const idx = currentIndexSV.value;
				if (isComposerOpenSV.value || idx === -1) return;
				const width = Math.max(1, screenWidthSV.value);
				const tx = e.translationX;
				const atStartEdge = idx === 0 && tx > 0;
				const atEndEdge = idx === TAB_ORDER.length - 1 && tx < 0;

				if (atStartEdge || atEndEdge) {
					const damped = Math.max(-48, Math.min(48, tx * 0.22));
					dragX.set(damped);
					swipeProgress.set(0);
				} else {
					const maxOffset = width * 0.45;
					const clampedOffset = Math.max(
						-maxOffset,
						Math.min(maxOffset, tx * 0.65),
					);
					dragX.set(clampedOffset);
					const rawProgress = -tx / (width * 0.55);
					swipeProgress.set(Math.max(-1, Math.min(1, rawProgress)));
				}
			})
			.onEnd((e) => {
				"worklet";
				const idx = currentIndexSV.value;
				if (isComposerOpenSV.value || idx === -1) return;
				const width = Math.max(1, screenWidthSV.value);
				const tx = e.translationX;
				const vx = e.velocityX;
				const passedThreshold =
					Math.abs(tx) > width * 0.2 || Math.abs(vx) > 420;

				const wantsNext = tx < 0 || (tx === 0 && vx < -420);
				const wantsPrev = tx > 0 || (tx === 0 && vx > 420);

				if (
					passedThreshold &&
					wantsNext &&
					idx < TAB_ORDER.length - 1
				) {
					didCommitSV.set(true);
					dragX.set(44);
					dragX.set(
						withSpring(0, {
							damping: 26,
							stiffness: 320,
							mass: 0.7,
						}),
					);
					swipeProgress.set(withTiming(0, { duration: 140 }));
					runOnJS(commitTabSwitch)(idx + 1);
				} else if (passedThreshold && wantsPrev && idx > 0) {
					didCommitSV.set(true);
					dragX.set(-44);
					dragX.set(
						withSpring(0, {
							damping: 26,
							stiffness: 320,
							mass: 0.7,
						}),
					);
					swipeProgress.set(withTiming(0, { duration: 140 }));
					runOnJS(commitTabSwitch)(idx - 1);
				}
			})
			.onFinalize(() => {
				"worklet";
				if (!didCommitSV.value) {
					dragX.set(
						withSpring(0, {
							damping: 24,
							stiffness: 340,
							mass: 0.65,
						}),
					);
					swipeProgress.set(
						withSpring(0, {
							damping: 24,
							stiffness: 340,
							mass: 0.65,
						}),
					);
				}
				didCommitSV.set(false);
			});
	}, [
		commitTabSwitch,
		currentIndexSV,
		didCommitSV,
		dragX,
		isComposerOpenSV,
		screenWidthSV,
		showDesktopNav,
		swipeProgress,
	]);

	const animatedSceneStyle = useAnimatedStyle(() => ({
		transform: [{ translateX: dragX.value }],
	}));

	const handleTabBarPress = useCallback((key: string, isActive: boolean) => {
		triggerTabHaptic();
		if (
			isActive &&
			(key === "index" ||
				key === "dispatch" ||
				key === "alerts" ||
				key === "messages")
		) {
			emitTabReselect(key as TabReselectKey);
			return;
		}
		router.navigate(
			key === "index" ? "/(tabs)" : (`/(tabs)/${key}` as any),
		);
	}, []);

	if (accessState === "loading") {
		return (
			<View className="flex-1 items-center justify-center bg-background">
				<ActivityIndicator color={colors.foreground} size="large" />
			</View>
		);
	}

	if (accessState === "unauthenticated") {
		return <Redirect href="/(onboarding)/onboarding" />;
	}

	if (isPasswordRecovery) {
		return <Redirect href="/(auth)/reset-password" />;
	}

	if (accessState === "sync_error") {
		return <VerificationSyncErrorView />;
	}

	if (accessState === "pending" || accessState === "rejected") {
		return <Redirect href={getPostAuthRoute(accessState)} />;
	}

	const userId = session?.user?.id;

	const tabBarItems: FloatingTabBarItem[] = [
		{
			key: "guilds",
			label: "Houses",
			a11yLabel: "Houses tab",
			icon: Building2,
			active: currentRoute === "guilds" && !isComposerOpen,
			onPress: () =>
				handleTabBarPress(
					"guilds",
					currentRoute === "guilds" && !isComposerOpen,
				),
			tourStep: {
				order: 2,
				title: "YOUR HOUSE",
				description:
					"Take the sorting quiz to join Octagram, Chameleon, or Blue Jays and unlock your House badge.",
			},
		},
		{
			key: "dispatch",
			label: "Dispatch",
			a11yLabel: "Dispatch announcements tab",
			icon: Radio,
			active: currentRoute === "dispatch" && !isComposerOpen,
			onPress: () =>
				handleTabBarPress(
					"dispatch",
					currentRoute === "dispatch" && !isComposerOpen,
				),
			tourStep: {
				order: 3,
				title: "OFFICIAL DISPATCH",
				description:
					"Read official ITE department announcements, deadlines, and campus events.",
			},
		},
		{
			key: "index",
			label: "Feed",
			a11yLabel: "Feed tab",
			icon: Rows2,
			active: currentRoute === "index" && !isComposerOpen,
			onPress: () =>
				handleTabBarPress(
					"index",
					currentRoute === "index" && !isComposerOpen,
				),
		},
		{
			key: "alerts",
			label: "Alerts",
			a11yLabel: "Alerts tab",
			icon: Bell,
			active: currentRoute === "alerts" && !isComposerOpen,
			badgeCount: unreadAlertsCount,
			onPress: () =>
				handleTabBarPress(
					"alerts",
					currentRoute === "alerts" && !isComposerOpen,
				),
		},
		{
			key: "messages",
			label: "Messages",
			a11yLabel: "Messages tab",
			icon: MessageCircle,
			active: currentRoute === "messages" && !isComposerOpen,
			badgeCount: totalUnreadCount,
			onPress: () =>
				handleTabBarPress(
					"messages",
					currentRoute === "messages" && !isComposerOpen,
				),
			tourStep: {
				order: 4,
				title: "DIRECT & GROUP MESSAGES",
				description:
					"Chat 1-on-1 or spin up project group threads with classmates and faculty.",
			},
		},
	];

	return (
		<>
			<GestureDetector gesture={panGesture}>
				<View
					style={{
						flex: 1,
						backgroundColor: colors.background,
						overflow: "hidden",
					}}
					className="flex-1 bg-background">
					<Animated.View style={[{ flex: 1 }, animatedSceneStyle]}>
						<Tabs
							initialRouteName="index"
							backBehavior="history"
							tabBar={() => null}
							screenOptions={{
								headerShown: false,
								animation: "none",
								sceneStyle: {
									backgroundColor: colors.background,
								},
							}}>
							<Tabs.Screen name="guilds" />
							<Tabs.Screen name="dispatch" />
							<Tabs.Screen name="index" />
							<Tabs.Screen name="alerts" />
							<Tabs.Screen name="messages" />
							<Tabs.Screen
								name="search"
								options={{ href: null }}
							/>
							<Tabs.Screen
								name="profile"
								options={{ href: null }}
							/>
						</Tabs>
					</Animated.View>

					{!showDesktopNav && (
						<FloatingTabBar
							items={tabBarItems}
							bottomInset={insets.bottom}
							swipeProgress={swipeProgress}
						/>
					)}
				</View>
			</GestureDetector>

			<WipNoticeDialog
				suppressed={
					Boolean(sessionExpiredMessage) ||
					tourOpen ||
					pendingAutoStartTour ||
					(Boolean(userId) && hydratedUserId !== userId)
				}
			/>
		</>
	);
}
