import React, { useCallback, useEffect, useRef, useState } from "react";
import {
	type LayoutChangeEvent,
	Platform,
	View,
	type ViewProps,
} from "react-native";

import { computeKeyboardOverlap, useKeyboardState } from "@/lib/keyboard";

export interface KeyboardAvoidingContainerProps extends ViewProps {
	children: React.ReactNode;
	/** Set false to temporarily disable bottom padding avoidance. */
	enabled?: boolean;
	className?: string;
}

/**
 * Reliable cross-platform keyboard avoidance container.
 * Measures its own window bottom edge so OS-resized windows (`adjustResize`)
 * are never double-padded while edge-to-edge Android, iOS, and `<Modal>` windows
 * always clear the software keyboard.
 */
export function KeyboardAvoidingContainer({
	children,
	enabled = true,
	className = "flex-1",
	style,
	onLayout,
	...rest
}: KeyboardAvoidingContainerProps) {
	const containerRef = useRef<View>(null);
	const keyboard = useKeyboardState(enabled);
	const [containerBottomY, setContainerBottomY] = useState(0);

	const measureContainer = useCallback(() => {
		if (Platform.OS === "web" || !enabled) return;
		containerRef.current?.measureInWindow((_x, y, _width, height) => {
			if (height > 0) {
				setContainerBottomY(y + height);
			}
		});
	}, [enabled]);

	useEffect(() => {
		if (!enabled || Platform.OS === "web") return;
		measureContainer();
	}, [enabled, keyboard.height, keyboard.isVisible, measureContainer]);

	const handleLayout = useCallback(
		(event: LayoutChangeEvent) => {
			measureContainer();
			onLayout?.(event);
		},
		[measureContainer, onLayout],
	);

	const overlap =
		enabled && Platform.OS !== "web"
			? computeKeyboardOverlap({
					containerBottomY,
					keyboardScreenY: keyboard.screenY,
					keyboardHeight: keyboard.height,
				})
			: 0;

	return (
		<View
			ref={containerRef}
			onLayout={handleLayout}
			className={className}
			style={[{ paddingBottom: overlap }, style]}
			{...rest}>
			{children}
		</View>
	);
}
