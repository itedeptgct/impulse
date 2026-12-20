import { useAuthStore } from "@auth/store";
import { Image as ExpoImage } from "expo-image";
import { router, usePathname } from "expo-router";
import {
	Bell,
	Building2,
	MessageCircle,
	PanelLeftClose,
	PanelLeftOpen,
	Plus,
	Radio,
	Rows2,
	Search,
	Settings,
	Shield,
} from "lucide-react-native";
import { Tour } from "panelui-native";
import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import {
	HawaiiPrismBar,
	ImpulseLogoMark,
	ImpulseWordmark,
} from "@/components/ui";
import { canCreateDispatch } from "@/features/auth/permissions";
import { useDispatchComposerStore } from "@/features/dispatch/store";
import { useMessagesStore } from "@/features/messages/store";
import { useUnreadNotificationCount } from "@/features/notifications";
import { useComposerStore } from "@/features/posts/store";
import { LAYOUT_WIDTHS } from "@/lib/responsive";
import { emitTabReselect, type TabReselectKey } from "@/lib/tab-events";
import { useThemeColors } from "@/theme";

interface DesktopNavSidebarProps {
	compact?: boolean;
	canToggleCollapse?: boolean;
	onToggleCollapse?: () => void;
}

interface NavItem {
	key: string;
	label: string;
	a11yLabel: string;
	href: string;
	icon: typeof Rows2;
	active: boolean;
	barClass: string;
	badgeCount?: number;
	reselectKey?: TabReselectKey;
}

export function DesktopNavSidebar({
	compact = false,
	canToggleCollapse = false,
	onToggleCollapse,
}: DesktopNavSidebarProps) {
	const pathname = usePathname();
	const colors = useThemeColors();
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const openComposer = useComposerStore((state) => state.openComposer);
	const closeComposer = useComposerStore((state) => state.closeComposer);
	const isComposerOpen = useComposerStore((state) => state.isOpen);
	const openDispatchComposer = useDispatchComposerStore(
		(state) => state.openComposer,
	);
	const closeDispatchComposer = useDispatchComposerStore(
		(state) => state.closeComposer,
	);
	const isDispatchComposerOpen = useDispatchComposerStore(
		(state) => state.isOpen,
	);

	const dismissComposers = () => {
		if (isComposerOpen) closeComposer();
		if (isDispatchComposerOpen) closeDispatchComposer();
	};

	const handleOpenSettings = () => {
		dismissComposers();
		router.push("/settings");
	};

	const totalUnreadMessages = useMessagesStore((s) =>
		s.conversations.reduce((acc, c) => acc + c.unread_count, 0),
	);
	const { data: unreadNotifications = 0 } = useUnreadNotificationCount(
		user?.id,
	);

	const role = profile?.role;
	const userGuild = profile?.guild ?? null;
	const isStaff = role === "admin" || role === "mod" || role === "house_mod";
	const canAuthorDispatch =
		canCreateDispatch(role, userGuild, null) ||
		(userGuild ? canCreateDispatch(role, userGuild, userGuild) : false);

	const displayName =
		profile?.display_name ||
		profile?.username ||
		user?.email?.split("@")[0] ||
		"User";
	const handle = profile?.username ? `@${profile.username}` : user?.email;
	const initials = displayName.slice(0, 2).toUpperCase();

	const isAnyComposerOpen = isComposerOpen || isDispatchComposerOpen;
	const isFeedActive =
		(pathname === "/" || pathname === "/index" || pathname === "/(tabs)") &&
		!isAnyComposerOpen;
	const isGuildsActive = pathname.startsWith("/guilds") && !isAnyComposerOpen;
	const isDispatchActive =
		pathname.startsWith("/dispatch") && !isAnyComposerOpen;
	const isMessagesActive =
		pathname.startsWith("/messages") && !isAnyComposerOpen;
	const isSearchActive = pathname.startsWith("/search") && !isAnyComposerOpen;
	const isAlertsActive =
		(pathname.startsWith("/alerts") ||
			pathname.startsWith("/notifications")) &&
		!isAnyComposerOpen;
	const isProfileActive =
		pathname.startsWith("/profile") && !isAnyComposerOpen;
	const isSettingsActive =
		pathname.startsWith("/settings") && !isAnyComposerOpen;
	const isAdminActive = pathname.startsWith("/admin") && !isAnyComposerOpen;

	const navItems: NavItem[] = [
		{
			key: "index",
			label: "FEED",
			a11yLabel: "Feed",
			href: "/(tabs)",
			icon: Rows2,
			active: isFeedActive,
			barClass: "bg-neo-green",
			reselectKey: "index",
		},
		{
			key: "search",
			label: "SEARCH",
			a11yLabel: "Search network",
			href: "/(tabs)/search",
			icon: Search,
			active: isSearchActive,
			barClass: "bg-neo-green",
		},
		{
			key: "alerts",
			label: "ALERTS",
			a11yLabel: "Alerts",
			href: "/(tabs)/alerts",
			icon: Bell,
			active: isAlertsActive,
			barClass: "bg-destructive",
			badgeCount: unreadNotifications,
			reselectKey: "alerts",
		},
		{
			key: "guilds",
			label: "HOUSE",
			a11yLabel: "House",
			href: "/(tabs)/guilds",
			icon: Building2,
			active: isGuildsActive,
			barClass: "bg-neo-green",
		},
		{
			key: "messages",
			label: "MESSAGES",
			a11yLabel: "Messages",
			href: "/(tabs)/messages",
			icon: MessageCircle,
			active: isMessagesActive,
			barClass: "bg-neo-cyan",
			badgeCount: totalUnreadMessages,
			reselectKey: "messages",
		},
		{
			key: "dispatch",
			label: "DISPATCH",
			a11yLabel: "Dispatch announcements",
			href: "/(tabs)/dispatch",
			icon: Radio,
			active: isDispatchActive,
			barClass: "bg-neo-yellow",
			reselectKey: "dispatch",
		},
	];

	if (isStaff) {
		navItems.push({
			key: "admin",
			label: "ADMIN",
			a11yLabel: "Admin console",
			href: "/admin",
			icon: Shield,
			active: isAdminActive,
			barClass: "bg-neo-yellow",
		});
	}

	const handleNavPress = (item: NavItem) => {
		dismissComposers();
		if (item.active && item.reselectKey) {
			emitTabReselect(item.reselectKey);
			return;
		}
		router.navigate(item.href as never);
	};

	const sidebarWidth = compact
		? LAYOUT_WIDTHS.sidebarCompact
		: LAYOUT_WIDTHS.sidebarExpanded;

	return (
		<View
			accessibilityRole="menu"
			accessibilityLabel="Primary navigation"
			style={{ width: sidebarWidth }}
			className="h-full shrink-0 border-r-2 border-border bg-card">
			{/* Brand Header */}
			<View
				className={`border-b-2 border-border bg-background ${
					compact
						? "items-center gap-2 px-2 py-3"
						: "flex-row items-center justify-between px-4 py-3"
				}`}>
				<Pressable
					accessibilityRole="link"
					accessibilityLabel="Impulse home"
					onPress={() => {
						dismissComposers();
						router.navigate("/(tabs)");
					}}
					className={`cursor-pointer active:opacity-80 ${
						compact ? "items-center justify-center" : ""
					}`}>
					{compact ? (
						<ImpulseLogoMark size={40} />
					) : (
						<ImpulseWordmark
							variant="ndot"
							showStellaMark
							stellaSize={28}
							textClassName="font-ndot-caps text-2xl leading-none tracking-tight uppercase"
						/>
					)}
				</Pressable>

				{canToggleCollapse && onToggleCollapse ? (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={
							compact ? "Expand sidebar" : "Collapse sidebar"
						}
						onPress={onToggleCollapse}
						hitSlop={6}
						className="size-8 cursor-pointer items-center justify-center border-2 border-border bg-surface shadow-neo-xs hover:bg-secondary active:translate-x-px active:translate-y-px active:shadow-none">
						{compact ? (
							<PanelLeftOpen
								size={15}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
						) : (
							<PanelLeftClose
								size={15}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
						)}
					</Pressable>
				) : null}
			</View>
			<HawaiiPrismBar />

			{/* Primary Nav + Compose CTA */}
			<ScrollView
				className="flex-1"
				contentContainerStyle={{
					paddingHorizontal: compact ? 10 : 12,
					paddingVertical: 10,
					gap: 4,
				}}
				showsVerticalScrollIndicator={false}>
				{navItems.map((item) => {
					const Icon = item.icon;
					const badge = item.badgeCount ?? 0;
					const navButton = (
						<Pressable
							key={item.key}
							accessibilityRole="link"
							accessibilityLabel={item.a11yLabel}
							accessibilityState={{ selected: item.active }}
							onPress={() => handleNavPress(item)}
							className={`relative cursor-pointer flex-row items-center border-2 transition-colors ${
								compact
									? "h-11 justify-center px-0"
									: "h-10 justify-between px-3"
							} ${
								item.active
									? "border-border bg-primary shadow-neo-xs"
									: "border-transparent bg-transparent hover:border-border hover:bg-surface active:bg-secondary"
							}`}>
							{item.active ? (
								<View
									className={`absolute inset-y-0 left-0 w-1 ${item.barClass}`}
								/>
							) : null}

							<View
								className={`flex-row items-center ${
									compact ? "justify-center" : "gap-3"
								}`}>
								<View className="relative">
									<Icon
										size={18}
										color={
											item.active
												? colors.primaryForeground
												: colors.foreground
										}
										strokeWidth={2.4}
									/>
									{compact && badge > 0 ? (
										<View className="absolute -top-2 -right-2.5 min-w-4 items-center justify-center border border-border bg-destructive px-1">
											<Text className="font-bold text-3xs leading-tight text-primary-foreground tabular-nums">
												{badge > 99 ? "99+" : badge}
											</Text>
										</View>
									) : null}
								</View>

								{!compact ? (
									<Text
										className={`font-ndot text-xs tracking-wider uppercase ${
											item.active
												? "text-primary-foreground"
												: "text-foreground"
										}`}>
										{item.label}
									</Text>
								) : null}
							</View>

							{!compact && badge > 0 ? (
								<View className="min-w-5 items-center justify-center border border-border bg-destructive px-1.5 py-0.5">
									<Text className="font-bold text-2xs leading-none text-primary-foreground tabular-nums">
										{badge > 99 ? "99+" : badge}
									</Text>
								</View>
							) : null}
						</Pressable>
					);

					if (item.key === "guilds") {
						return (
							<Tour.Step
								key={item.key}
								order={2}
								title="YOUR HOUSE"
								description="Take the sorting quiz to join Octagram, Chameleon, or Blue Jays and unlock your House badge.">
								{navButton}
							</Tour.Step>
						);
					}
					if (item.key === "dispatch") {
						return (
							<Tour.Step
								key={item.key}
								order={3}
								title="OFFICIAL DISPATCH"
								description="Read official ITE department announcements, deadlines, and campus events.">
								{navButton}
							</Tour.Step>
						);
					}
					if (item.key === "messages") {
						return (
							<Tour.Step
								key={item.key}
								order={4}
								title="DIRECT & GROUP MESSAGES"
								description="Chat 1-on-1 or spin up project group threads with classmates and faculty.">
								{navButton}
							</Tour.Step>
						);
					}
					return navButton;
				})}

				{/* Compose Action */}
				<View className="mt-2 gap-2 border-t-2 border-border/15 pt-3">
					<Tour.Step
						order={1}
						title="CREATE A POST"
						description="Share code snippets, ask questions, or post campus updates with Markdown.">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Create new post"
							onPress={() => {
								if (isDispatchComposerOpen) {
									closeDispatchComposer();
								}
								openComposer();
							}}
							className={`cursor-pointer flex-row items-center justify-center gap-2 border-2 border-border bg-neo-green shadow-neo-sm hover:opacity-95 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none ${
								compact ? "h-11" : "h-10 px-3.5"
							}`}>
							<Plus
								size={17}
								color={colors.inkOnAccent}
								strokeWidth={3}
							/>
							{!compact ? (
								<Text className="font-bold text-xs tracking-wider text-neo-ink uppercase">
									NEW POST
								</Text>
							) : null}
						</Pressable>
					</Tour.Step>

					{canAuthorDispatch ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Create official dispatch"
							onPress={() => {
								if (isComposerOpen) {
									closeComposer();
								}
								openDispatchComposer();
							}}
							className={`cursor-pointer flex-row items-center justify-center gap-2 border-2 border-border bg-neo-yellow shadow-neo-sm hover:opacity-95 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none ${
								compact ? "h-11" : "h-10 px-3.5"
							}`}>
							{compact ? (
								<Radio
									size={17}
									color={colors.inkOnAccent}
									strokeWidth={2.6}
								/>
							) : (
								<>
									<Plus
										size={17}
										color={colors.inkOnAccent}
										strokeWidth={3}
									/>
									<Text className="font-bold text-xs tracking-wider text-neo-ink uppercase">
										NEW DISPATCH
									</Text>
								</>
							)}
						</Pressable>
					) : null}
				</View>
			</ScrollView>

			{/* User Footer */}
			<Tour.Step
				order={5}
				title="PROFILE & SETTINGS"
				description="Open your user dossier, adjust preferences, or replay this tour anytime in Settings."
				placement="top">
				<View
					className={`border-t-2 border-border bg-background ${
						compact ? "items-center gap-2 p-2.5" : "p-3"
					}`}>
					{compact ? (
						<>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Open your profile"
								accessibilityState={{
									selected: isProfileActive,
								}}
								onPress={() => {
									dismissComposers();
									router.navigate("/(tabs)/profile");
								}}
								className={`size-11 cursor-pointer items-center justify-center overflow-hidden border-2 border-border shadow-neo-xs hover:opacity-90 active:translate-x-px active:translate-y-px active:shadow-none ${
									isProfileActive
										? "bg-neo-green"
										: "bg-primary"
								}`}>
								{profile?.avatar_url?.startsWith("http") ? (
									<ExpoImage
										source={{ uri: profile.avatar_url }}
										style={{
											width: "100%",
											height: "100%",
										}}
										contentFit="cover"
									/>
								) : (
									<Text
										className={`font-bold text-xs ${
											isProfileActive
												? "text-neo-ink"
												: "text-primary-foreground"
										}`}>
										{initials}
									</Text>
								)}
							</Pressable>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Account and settings"
								accessibilityState={{
									selected: isSettingsActive,
								}}
								onPress={handleOpenSettings}
								className={`size-11 cursor-pointer items-center justify-center border-2 border-border shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none ${
									isSettingsActive
										? "bg-primary"
										: "bg-surface hover:bg-secondary"
								}`}>
								<Settings
									size={16}
									color={
										isSettingsActive
											? colors.primaryForeground
											: colors.foreground
									}
									strokeWidth={2.4}
								/>
							</Pressable>
						</>
					) : (
						<View className="flex-row items-stretch border-2 border-border bg-surface shadow-neo-xs">
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Open your profile"
								accessibilityState={{
									selected: isProfileActive,
								}}
								onPress={() => {
									dismissComposers();
									router.navigate("/(tabs)/profile");
								}}
								className={`relative min-w-0 flex-1 cursor-pointer flex-row items-center gap-2.5 p-2 transition-colors ${
									isProfileActive
										? "bg-primary"
										: "hover:bg-secondary active:bg-secondary"
								}`}>
								{isProfileActive ? (
									<View className="absolute inset-y-0 left-0 w-1 bg-neo-green" />
								) : null}
								<View
									className={`size-9 shrink-0 items-center justify-center overflow-hidden border border-border ${
										isProfileActive
											? "bg-neo-green"
											: "bg-primary"
									}`}>
									{profile?.avatar_url?.startsWith("http") ? (
										<ExpoImage
											source={{ uri: profile.avatar_url }}
											style={{
												width: "100%",
												height: "100%",
											}}
											contentFit="cover"
										/>
									) : (
										<Text
											className={`font-bold text-xs ${
												isProfileActive
													? "text-neo-ink"
													: "text-primary-foreground"
											}`}>
											{initials}
										</Text>
									)}
								</View>

								<View className="min-w-0 flex-1">
									<Text
										numberOfLines={1}
										className={`font-bold text-xs ${
											isProfileActive
												? "text-primary-foreground"
												: "text-foreground"
										}`}>
										{displayName}
									</Text>
									{handle ? (
										<Text
											numberOfLines={1}
											className={`font-mono text-2xs ${
												isProfileActive
													? "text-primary-foreground/75"
													: "text-muted-foreground"
											}`}>
											{handle}
										</Text>
									) : null}
								</View>
							</Pressable>

							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Account and settings"
								accessibilityState={{
									selected: isSettingsActive,
								}}
								onPress={handleOpenSettings}
								className={`w-10 shrink-0 cursor-pointer items-center justify-center border-l-2 border-border ${
									isSettingsActive
										? "bg-primary"
										: "bg-card hover:bg-secondary active:bg-secondary"
								}`}>
								<Settings
									size={15}
									color={
										isSettingsActive
											? colors.primaryForeground
											: colors.foreground
									}
									strokeWidth={2.4}
								/>
							</Pressable>
						</View>
					)}

					{!compact ? (
						<View className="mt-2 flex-row flex-wrap items-center gap-x-3 gap-y-1 px-0.5">
							<Pressable
								accessibilityRole="link"
								onPress={() => {
									dismissComposers();
									router.push("/developers");
								}}
								className="cursor-pointer py-0.5 hover:opacity-75">
								<Text className="font-mono text-2xs text-muted-foreground uppercase">
									Credits
								</Text>
							</Pressable>
							<Pressable
								accessibilityRole="link"
								onPress={() => {
									dismissComposers();
									router.push("/legal/terms");
								}}
								className="cursor-pointer py-0.5 hover:opacity-75">
								<Text className="font-mono text-2xs text-muted-foreground uppercase">
									Terms
								</Text>
							</Pressable>
							<Pressable
								accessibilityRole="link"
								onPress={() => {
									dismissComposers();
									router.push("/legal/privacy");
								}}
								className="cursor-pointer py-0.5 hover:opacity-75">
								<Text className="font-mono text-2xs text-muted-foreground uppercase">
									Privacy
								</Text>
							</Pressable>
						</View>
					) : null}
				</View>
			</Tour.Step>
		</View>
	);
}
