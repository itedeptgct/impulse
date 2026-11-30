import React from "react";
import { Platform, View, type ViewProps } from "react-native";

import { useResponsiveLayout } from "@/lib/responsive";

interface AdminResponsiveGridProps extends ViewProps {
	children: React.ReactNode;
	/** Number of columns on desktop web (>= 1024px). Defaults to 2. */
	desktopColumns?: 2 | 3 | 4;
	/** Gap in pixels on desktop web grid. Defaults to 14. */
	desktopGap?: number;
}

/**
 * Renders a CSS Grid on desktop web (>= 1024px) and a standard vertical stack
 * on phone/tablet viewports and native iOS/Android (safe for Yoga).
 */
export function AdminResponsiveGrid({
	children,
	desktopColumns = 2,
	desktopGap = 14,
	className,
	style,
	...rest
}: AdminResponsiveGridProps) {
	const { isDesktopWeb } = useResponsiveLayout();

	if (Platform.OS === "web" && isDesktopWeb) {
		return (
			<View
				{...rest}
				className={className}
				style={[
					{
						display: "grid",
						gridTemplateColumns: `repeat(${desktopColumns}, minmax(0, 1fr))`,
						gap: desktopGap,
						alignItems: "stretch",
					} as any,
					style,
				]}>
				{children}
			</View>
		);
	}

	return (
		<View {...rest} className={className ?? "gap-3"} style={style}>
			{children}
		</View>
	);
}
