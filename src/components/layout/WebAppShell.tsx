import { useAuthStore } from "@auth/store";
import { resolveVerificationAccess } from "@auth/utils/verification-gate";
import { usePathname } from "expo-router";
import React from "react";
import { View } from "react-native";

import {
	isStandaloneWebRoute,
	isWorkspaceWebRoute,
	useResponsiveLayout,
} from "@/lib/responsive";

import { useDesktopNavStore } from "./desktop-nav-store";
import { DesktopNavSidebar } from "./DesktopNavSidebar";
import { DesktopRightRail } from "./DesktopRightRail";

interface WebAppShellProps {
	children: React.ReactNode;
	inlineComposer?: React.ReactNode;
}

/**
 * Responsive web application frame.
 * - Native (iOS/Android) and phone-sized browsers (< 768px): renders children full-bleed.
 * - Tablet (768px - 1023px) & Desktop (>= 1024px) web for authenticated app routes:
 *   mounts the persistent left navigation rail/sidebar and constrains content width sensibly.
 */
export function WebAppShell({ children, inlineComposer }: WebAppShellProps) {
	const pathname = usePathname();
	const session = useAuthStore((state) => state.session);
	const isLoading = useAuthStore((state) => state.isLoading);
	const loadedUserId = useAuthStore((state) => state.loadedUserId);
	const syncError = useAuthStore((state) => state.syncError);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);
	const isPasswordRecovery = useAuthStore(
		(state) => state.isPasswordRecovery,
	);
	const { showDesktopNav, isTabletWeb, isWideWeb } = useResponsiveLayout();
	const isCollapsed = useDesktopNavStore((state) => state.isCollapsed);
	const toggleCollapsed = useDesktopNavStore(
		(state) => state.toggleCollapsed,
	);

	const accessState = resolveVerificationAccess({
		session,
		isLoading,
		loadedUserId,
		syncError,
		profile,
		verification,
	});

	const shouldShowShell =
		showDesktopNav &&
		accessState === "approved" &&
		!isPasswordRecovery &&
		!isStandaloneWebRoute(pathname);

	if (!shouldShowShell) {
		return <>{children}</>;
	}

	const isWorkspace = isWorkspaceWebRoute(pathname);
	const showRightRail = isWideWeb && !isWorkspace;

	return (
		<View className="flex-1 flex-row bg-background">
			<DesktopNavSidebar
				compact={isTabletWeb || isCollapsed}
				canToggleCollapse={!isTabletWeb}
				onToggleCollapse={toggleCollapsed}
			/>
			<View className="min-w-0 flex-1 bg-background">
				<View
					style={inlineComposer ? { display: "none" } : { flex: 1 }}>
					{children}
				</View>
				{inlineComposer ?? null}
			</View>
			{showRightRail ? <DesktopRightRail /> : null}
		</View>
	);
}
