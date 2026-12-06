import { useAuthStore } from "@auth/store";
import { resolveVerificationAccess } from "@auth/utils/verification-gate";
import { usePathname } from "expo-router";
import React from "react";
import { View } from "react-native";

import {
	isStandaloneWebRoute,
	isWideWebRoute,
	LAYOUT_WIDTHS,
	useResponsiveLayout,
} from "@/lib/responsive";

import { DesktopNavSidebar } from "./DesktopNavSidebar";

interface WebAppShellProps {
	children: React.ReactNode;
}

/**
 * Responsive web application frame.
 * - Native (iOS/Android) and phone-sized browsers (< 768px): renders children full-bleed.
 * - Tablet (768px - 1023px) & Desktop (>= 1024px) web for authenticated app routes:
 *   mounts the persistent left navigation rail/sidebar and constrains content width sensibly.
 */
export function WebAppShell({ children }: WebAppShellProps) {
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

	const maxWidth = isWideWebRoute(pathname)
		? LAYOUT_WIDTHS.contentWide
		: LAYOUT_WIDTHS.contentStandard;

	return (
		<View className="flex-1 flex-row bg-neo-surface">
			<DesktopNavSidebar compact={isTabletWeb} />
			<View className="min-w-0 flex-1 items-center bg-neo-surface">
				<View
					style={{ maxWidth }}
					className={`w-full flex-1 bg-background ${
						isWideWeb ? "border-x-2 border-border" : ""
					}`}>
					{children}
				</View>
			</View>
		</View>
	);
}
