import { VerificationSyncErrorView } from "@auth/components/VerificationSyncErrorView";
import { useAuthStore } from "@auth/store";
import {
	getPostAuthRoute,
	resolveVerificationAccess,
} from "@auth/utils/verification-gate";
import * as Haptics from "expo-haptics";
import { Redirect, Tabs, router, usePathname } from "expo-router";
import { Bell, Building2, Radio, Rows2, Terminal } from "lucide-react-native";
import React, { useEffect, useMemo } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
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

	const panGesture = useMemo(() => {
		return Gesture.Pan()
			.enabled(Platform.OS !== "web")
			.runOnJS(true)
			.activeOffsetX([-25, 25])
			.failOffsetY([-15, 15])
			.cancelsTouchesInView(false)
			.onEnd((e) => {
				if (isComposerOpen) return;
				const currentIndex = TAB_ORDER.indexOf(currentRoute as any);
				if (currentIndex === -1) return;

				const isSwipeLeft =
					e.translationX < -50 ||
					(e.translationX < -20 && e.velocityX < -400);
				const isSwipeRight =
					e.translationX > 50 ||
					(e.translationX > 20 && e.velocityX > 400);

				if (isSwipeLeft && currentIndex < TAB_ORDER.length - 1) {
					const nextRoute = TAB_ORDER[currentIndex + 1];
					triggerTabHaptic();
					router.navigate(
						nextRoute === "index"
							? "/(tabs)"
							: (`/(tabs)/${nextRoute}` as any),
					);
				} else if (isSwipeRight && currentIndex > 0) {
					const prevRoute = TAB_ORDER[currentIndex - 1];
					triggerTabHaptic();
					router.navigate(
						prevRoute === "index"
							? "/(tabs)"
							: (`/(tabs)/${prevRoute}` as any),
					);
				}
			});
	}, [currentRoute, isComposerOpen]);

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

	return (
		<>
			<GestureDetector gesture={panGesture}>
				<View className="flex-1">
					<Tabs
						initialRouteName="index"
						backBehavior="history"
						tabBar={({ state, navigation }) => {
							if (showDesktopNav) {
								return null;
							}
							const activeTabRoute =
								state.routes[state.index]?.name;

							const handleTabPress = (
								key: string,
								isActive: boolean,
							) => {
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
								navigation.navigate(key);
							};

							const items: FloatingTabBarItem[] = [
								{
									key: "guilds",
									label: "Houses",
									a11yLabel: "Houses tab",
									icon: Building2,
									active:
										activeTabRoute === "guilds" &&
										!isComposerOpen,
									onPress: () =>
										handleTabPress(
											"guilds",
											activeTabRoute === "guilds" &&
												!isComposerOpen,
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
									active:
										activeTabRoute === "dispatch" &&
										!isComposerOpen,
									onPress: () =>
										handleTabPress(
											"dispatch",
											activeTabRoute === "dispatch" &&
												!isComposerOpen,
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
									active:
										activeTabRoute === "index" &&
										!isComposerOpen,
									onPress: () =>
										handleTabPress(
											"index",
											activeTabRoute === "index" &&
												!isComposerOpen,
										),
								},
								{
									key: "alerts",
									label: "Alerts",
									a11yLabel: "Alerts tab",
									icon: Bell,
									active:
										activeTabRoute === "alerts" &&
										!isComposerOpen,
									badgeCount: unreadAlertsCount,
									onPress: () =>
										handleTabPress(
											"alerts",
											activeTabRoute === "alerts" &&
												!isComposerOpen,
										),
								},
								{
									key: "messages",
									label: "Messages",
									a11yLabel: "Messages tab",
									icon: Terminal,
									active:
										activeTabRoute === "messages" &&
										!isComposerOpen,
									badgeCount: totalUnreadCount,
									onPress: () =>
										handleTabPress(
											"messages",
											activeTabRoute === "messages" &&
												!isComposerOpen,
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
								<FloatingTabBar
									items={items}
									bottomInset={insets.bottom}
								/>
							);
						}}
						screenOptions={{
							headerShown: false,
							animation: "shift",
						}}>
						<Tabs.Screen name="guilds" />
						<Tabs.Screen name="dispatch" />
						<Tabs.Screen name="index" />
						<Tabs.Screen name="alerts" />
						<Tabs.Screen name="messages" />
						<Tabs.Screen name="search" options={{ href: null }} />
						<Tabs.Screen name="profile" options={{ href: null }} />
					</Tabs>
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
