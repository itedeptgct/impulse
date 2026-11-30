import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import { Redirect, Tabs, router, usePathname } from "expo-router";
import { Building2, Radio, Rows2, Terminal } from "lucide-react-native";
import React, { useMemo } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { WipNoticeDialog } from "@/components/ui";
import { fetchConversations } from "@/features/messages/api";
import { useMessagesStore } from "@/features/messages/store";
import { useBookmarksStore } from "@/features/posts/bookmarks";
import { PostComposerModal } from "@/features/posts/components/PostComposerModal";
import { invalidateFeedCaches } from "@/features/posts/queries";
import { useComposerStore } from "@/features/posts/store";
import { OtaUpdateBanner } from "@/features/updates";
import { emitTabReselect, type TabReselectKey } from "@/lib/tab-events";

const triggerTabHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

const TAB_ORDER = ["index", "guilds", "dispatch", "messages"] as const;

export default function TabsLayout() {
	const session = useAuthStore((state) => state.session);
	const isLoading = useAuthStore((state) => state.isLoading);
	const isPasswordRecovery = useAuthStore(
		(state) => state.isPasswordRecovery,
	);
	const sessionExpiredMessage = useAuthStore(
		(state) => state.sessionExpiredMessage,
	);
	const insets = useSafeAreaInsets();
	const pathname = usePathname();

	const isComposerOpen = useComposerStore((state) => state.isOpen);
	const composerInitialTray = useComposerStore((state) => state.initialTray);
	const closeComposer = useComposerStore((state) => state.closeComposer);

	const totalUnreadCount = useMessagesStore((s) =>
		s.conversations.reduce((acc, c) => acc + c.unread_count, 0),
	);

	React.useEffect(() => {
		const uid = session?.user?.id;
		if (!uid) return;
		void fetchConversations(uid)
			.then((data) => useMessagesStore.getState().setConversations(data))
			.catch(() => {});
		void useBookmarksStore.getState().loadBookmarks(uid);
	}, [session?.user?.id]);

	// I present you
	// the worst gesture detection code in the history of mankind
	// but it works and I don't care enough to fix it
	// sponsored by tyrone from cebu
	const currentRoute = pathname.includes("guilds")
		? "guilds"
		: pathname.includes("dispatch")
			? "dispatch"
			: pathname.includes("messages")
				? "messages"
				: pathname.includes("search")
					? "search"
					: pathname.includes("profile")
						? "profile"
						: "index";

	const panGesture = useMemo(() => {
		return Gesture.Pan()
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

	if (isLoading) {
		return (
			<View className="flex-1 items-center justify-center bg-background">
				<ActivityIndicator color="#000000" size="large" />
			</View>
		);
	}

	if (!session) {
		return <Redirect href="/(onboarding)/onboarding" />;
	}

	if (isPasswordRecovery) {
		return <Redirect href="/(auth)/reset-password" />;
	}

	return (
		<>
			<GestureDetector gesture={panGesture}>
				<View className="flex-1">
					<Tabs
						backBehavior="history"
						tabBar={({ state, navigation }) => {
							const activeTabRoute =
								state.routes[state.index]?.name;
							const items = [
								{
									key: "index",
									label: "FEED",
									a11yLabel: "Feed tab",
									role: "tab" as const,
									icon: Rows2,
									active:
										activeTabRoute === "index" &&
										!isComposerOpen,
									barClass: "bg-neo-green",
									pressClass: "active:bg-secondary",
									onPress: () => navigation.navigate("index"),
								},
								{
									key: "guilds",
									label: "Houses",
									a11yLabel: "Guilds tab",
									role: "tab" as const,
									icon: Building2,
									active:
										activeTabRoute === "guilds" &&
										!isComposerOpen,
									barClass: "bg-neo-green",
									pressClass: "active:bg-secondary",
									onPress: () =>
										navigation.navigate("guilds"),
								},
								{
									key: "dispatch",
									label: "DISPATCH",
									a11yLabel: "Dispatch announcements tab",
									role: "tab" as const,
									icon: Radio,
									active:
										activeTabRoute === "dispatch" &&
										!isComposerOpen,
									barClass: "bg-neo-yellow",
									pressClass: "active:bg-secondary",
									onPress: () =>
										navigation.navigate("dispatch"),
								},
								{
									key: "messages",
									label: "MESSAGES",
									a11yLabel: "Dispatch messages tab",
									role: "tab" as const,
									icon: Terminal,
									active:
										activeTabRoute === "messages" &&
										!isComposerOpen,
									barClass: "bg-neo-cyan",
									pressClass: "active:bg-secondary",
									onPress: () =>
										navigation.navigate("messages"),
								},
							];

							return (
								<View>
									<OtaUpdateBanner />
									<View
										style={{
											paddingBottom:
												insets.bottom > 0
													? insets.bottom
													: 6,
											backgroundColor: "#FAF9F5",
										}}
										className="border-t-2 border-border bg-background shadow-neo-top-sm">
										<View className="flex-row">
											{items.map((item, idx) => {
												const Icon = item.icon;
												return (
													<Pressable
														key={item.key}
														accessibilityRole={
															item.role
														}
														accessibilityState={
															item.role === "tab"
																? {
																		selected:
																			item.active,
																	}
																: undefined
														}
														accessibilityLabel={
															item.a11yLabel
														}
														onPress={() => {
															triggerTabHaptic();
															if (
																item.active &&
																(item.key ===
																	"index" ||
																	item.key ===
																		"dispatch" ||
																	item.key ===
																		"messages")
															) {
																emitTabReselect(
																	item.key as TabReselectKey,
																);
																return;
															}
															item.onPress();
														}}
														className={`relative min-h-14 flex-1 items-center justify-center py-2.5 ${
															idx <
															items.length - 1
																? "border-r-2 border-border"
																: ""
														} ${
															item.active
																? "bg-primary"
																: `bg-background ${item.pressClass}`
														}`}>
														{item.active && (
															<View
																className={`absolute inset-x-0 top-0 h-1 ${item.barClass}`}
															/>
														)}
														<View className="relative">
															<Icon
																size={18}
																color={
																	item.active
																		? "#FAF9F5"
																		: "#000000"
																}
																strokeWidth={
																	2.5
																}
															/>
															{item.key ===
																"messages" &&
															totalUnreadCount >
																0 ? (
																<View className="absolute -top-1.5 -right-2.5 min-w-4 items-center justify-center rounded-full border border-border bg-destructive px-1">
																	<Text className="font-mono text-2xs text-primary-foreground">
																		{totalUnreadCount >
																		99
																			? "99+"
																			: totalUnreadCount}
																	</Text>
																</View>
															) : null}
														</View>
														<Text
															className={`mt-1 font-ndot text-[10px] tracking-wider uppercase ${
																item.active
																	? "text-primary-foreground"
																	: "text-foreground"
															}`}>
															{item.label}
														</Text>
													</Pressable>
												);
											})}
										</View>
									</View>
								</View>
							);
						}}
						screenOptions={{
							headerShown: false,
							animation: "shift",
						}}>
						<Tabs.Screen name="index" />
						<Tabs.Screen name="guilds" />
						<Tabs.Screen name="dispatch" />
						<Tabs.Screen name="messages" />
						<Tabs.Screen name="search" options={{ href: null }} />
						<Tabs.Screen name="profile" options={{ href: null }} />
					</Tabs>
				</View>
			</GestureDetector>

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

			<WipNoticeDialog suppressed={Boolean(sessionExpiredMessage)} />
		</>
	);
}
