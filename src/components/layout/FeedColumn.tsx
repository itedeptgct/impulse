import React from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";

import { LAYOUT_WIDTHS, useResponsiveLayout } from "@/lib/responsive";

interface FeedColumnProps {
	children: React.ReactNode;
	className?: string;
	style?: StyleProp<ViewStyle>;
}

/**
 * Centered, readable column wrapper for feed items, headers, and states.
 * Keeps the parent scroll container full-bleed so scrollbars and wheel/touch
 * gutters stay natural at tablet and desktop widths.
 */
export function FeedColumn({ children, className, style }: FeedColumnProps) {
	const { showDesktopNav } = useResponsiveLayout();

	return (
		<View
			style={[
				{
					width: "100%",
					maxWidth: showDesktopNav
						? undefined
						: LAYOUT_WIDTHS.feedColumn,
					alignSelf: "center",
				},
				style,
			]}
			className={className}>
			{children}
		</View>
	);
}
