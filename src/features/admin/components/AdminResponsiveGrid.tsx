import React from "react";
import { Platform, View, type ViewProps } from "react-native";

import { useResponsiveLayout } from "@/lib/responsive";

import {
	type AdminViewMode,
	useAdminViewMode,
} from "../hooks/useAdminViewMode";

interface AdminResponsiveGridProps extends ViewProps {
	children: React.ReactNode;
	/** Explicit fixed column count on desktop web. Omit to auto-fill responsive columns (minmax 320px). */
	desktopColumns?: 2 | 3 | 4;
	/** Gap in pixels on grid layouts. Defaults to 14. */
	desktopGap?: number;
	/** Optional view mode override; defaults to AdminViewModeContext. */
	viewMode?: AdminViewMode;
}

/**
 * Renders an adaptive grid (auto-fill on wide web, 2-col on native tablet, stack on phone)
 * or a unified bordered list container when AdminViewMode is `"list"`.
 */
export function AdminResponsiveGrid({
	children,
	desktopColumns,
	desktopGap = 14,
	viewMode: viewModeOverride,
	className,
	style,
	...rest
}: AdminResponsiveGridProps) {
	const { isWideViewport } = useResponsiveLayout();
	const { viewMode: contextViewMode } = useAdminViewMode();
	const effectiveMode = viewModeOverride ?? contextViewMode;

	if (effectiveMode === "list") {
		return (
			<View
				{...rest}
				className={
					className ??
					"overflow-hidden border-2 border-border bg-card shadow-neo-sm"
				}
				style={style}>
				{children}
			</View>
		);
	}

	if (Platform.OS === "web" && isWideViewport) {
		const gridTemplateColumns = desktopColumns
			? `repeat(${desktopColumns}, minmax(0, 1fr))`
			: "repeat(auto-fill, minmax(320px, 1fr))";

		return (
			<View
				{...rest}
				className={className}
				style={[
					{
						display: "grid",
						gridTemplateColumns,
						gap: desktopGap,
						alignItems: "stretch",
					} as any,
					style,
				]}>
				{children}
			</View>
		);
	}

	if (Platform.OS !== "web" && isWideViewport) {
		const items = React.Children.toArray(children);
		const rows: React.ReactNode[][] = [];
		for (let i = 0; i < items.length; i += 2) {
			rows.push(items.slice(i, i + 2));
		}

		return (
			<View {...rest} className={className ?? "gap-3.5"} style={style}>
				{rows.map((pair, rowIndex) => (
					<View
						key={rowIndex}
						className="flex-row items-stretch gap-3.5">
						<View className="min-w-0 flex-1">{pair[0]}</View>
						<View className="min-w-0 flex-1">
							{pair[1] ?? null}
						</View>
					</View>
				))}
			</View>
		);
	}

	return (
		<View {...rest} className={className ?? "gap-3"} style={style}>
			{children}
		</View>
	);
}
