import React from "react";
import { View } from "react-native";
import {
	SafeAreaProvider,
	useSafeAreaInsets,
} from "react-native-safe-area-context";

import { useKeyboardState } from "@/lib/keyboard";
import { useThemeColors } from "@/theme";

export interface ModalSurfaceProps {
	children: React.ReactNode;
	overlay?: React.ReactNode;
	edges?: ("top" | "bottom")[];
	backgroundColor?: string;
	collapseBottomInsetWhenKeyboardOpen?: boolean;
	className?: string;
}

function ModalSafeAreaFrame({
	children,
	edges = ["top", "bottom"],
	backgroundColor,
	collapseBottomInsetWhenKeyboardOpen = true,
	className = "flex-1 bg-background",
}: Omit<ModalSurfaceProps, "overlay">) {
	const colors = useThemeColors();
	const insets = useSafeAreaInsets();
	const { isVisible: isKeyboardVisible } = useKeyboardState(
		collapseBottomInsetWhenKeyboardOpen,
	);
	const resolvedBackgroundColor = backgroundColor ?? colors.background;

	const paddingTop = edges.includes("top") ? insets.top : 0;
	const paddingBottom = edges.includes("bottom")
		? collapseBottomInsetWhenKeyboardOpen && isKeyboardVisible
			? 0
			: insets.bottom
		: 0;

	return (
		<View
			style={{
				flex: 1,
				backgroundColor: resolvedBackgroundColor,
				paddingTop,
				paddingBottom,
			}}
			className={className}>
			{children}
		</View>
	);
}

/**
 * Wraps React Native `<Modal>` content in a fresh `SafeAreaProvider` so Android's
 * separate Modal dialog window measures its own status bar and 3-button navigation bar
 * insets instead of clipping or relying on the root window's insets.
 */
export function ModalSurface({ overlay, ...frameProps }: ModalSurfaceProps) {
	return (
		<SafeAreaProvider>
			<ModalSafeAreaFrame {...frameProps} />
			{overlay}
		</SafeAreaProvider>
	);
}
