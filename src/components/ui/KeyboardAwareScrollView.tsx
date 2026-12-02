import React, { useCallback, useRef } from "react";
import {
	type GestureResponderEvent,
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	ScrollView,
	type ScrollViewProps,
	type StyleProp,
	type ViewStyle,
} from "react-native";

import {
	KeyboardAwareScrollContext,
	resolveScrollableTarget,
	useKeyboardAutoScroll,
} from "@/lib/keyboard";

import { KeyboardAvoidingContainer } from "./KeyboardAvoidingContainer";

export interface KeyboardAwareScrollViewProps extends ScrollViewProps {
	/** Wrap the scroll view in `KeyboardAvoidingContainer` (default true). */
	avoidKeyboard?: boolean;
	/** Extra clearance below the active input's bottom edge (default 24). */
	extraScrollHeight?: number;
	containerClassName?: string;
	containerStyle?: StyleProp<ViewStyle>;
}

/**
 * ScrollView that keeps focused inputs and growing multiline text boxes visible
 * above the software keyboard while typing.
 */
export const KeyboardAwareScrollView = React.forwardRef<
	ScrollView,
	KeyboardAwareScrollViewProps
>(function KeyboardAwareScrollView(
	{
		avoidKeyboard = true,
		extraScrollHeight = 24,
		containerClassName = "flex-1",
		containerStyle,
		keyboardShouldPersistTaps = "handled",
		scrollEventThrottle = 16,
		onScroll,
		onContentSizeChange,
		onTouchEndCapture,
		children,
		...rest
	},
	forwardedRef,
) {
	const internalScrollRef = useRef<ScrollView>(null);
	const scrollOffsetYRef = useRef(0);

	const setScrollRef = useCallback(
		(node: ScrollView | null) => {
			internalScrollRef.current = node;
			if (typeof forwardedRef === "function") {
				forwardedRef(node);
			} else if (forwardedRef) {
				forwardedRef.current = node;
			}
		},
		[forwardedRef],
	);

	const measureViewport = useCallback(
		(onMeasure: (topY: number, height: number) => void) => {
			resolveScrollableTarget(
				internalScrollRef.current,
			)?.measureInWindow?.((_x, y, _width, height) => {
				onMeasure(y, height);
			});
		},
		[],
	);

	const scrollToY = useCallback((y: number, animated = true) => {
		internalScrollRef.current?.scrollTo({ y, animated });
	}, []);

	const {
		contextValue,
		handleContentSizeChange: handleAutoScrollContentSizeChange,
		handleTouchEndCapture: handleAutoScrollTouchEndCapture,
	} = useKeyboardAutoScroll({
		scrollOffsetYRef,
		measureViewport,
		scrollToY,
		extraScrollHeight,
	});

	const handleScroll = useCallback(
		(event: NativeSyntheticEvent<NativeScrollEvent>) => {
			scrollOffsetYRef.current = event.nativeEvent.contentOffset.y;
			onScroll?.(event);
		},
		[onScroll],
	);

	const handleContentSizeChange = useCallback(
		(width: number, height: number) => {
			handleAutoScrollContentSizeChange(width, height);
			onContentSizeChange?.(width, height);
		},
		[handleAutoScrollContentSizeChange, onContentSizeChange],
	);

	const handleTouchEndCapture = useCallback(
		(event: GestureResponderEvent) => {
			handleAutoScrollTouchEndCapture();
			onTouchEndCapture?.(event);
		},
		[handleAutoScrollTouchEndCapture, onTouchEndCapture],
	);

	const scrollNode = (
		<KeyboardAwareScrollContext.Provider value={contextValue}>
			<ScrollView
				ref={setScrollRef}
				keyboardShouldPersistTaps={keyboardShouldPersistTaps}
				scrollEventThrottle={scrollEventThrottle}
				onScroll={handleScroll}
				onContentSizeChange={handleContentSizeChange}
				onTouchEndCapture={handleTouchEndCapture}
				{...rest}>
				{children}
			</ScrollView>
		</KeyboardAwareScrollContext.Provider>
	);

	if (!avoidKeyboard) {
		return scrollNode;
	}

	return (
		<KeyboardAvoidingContainer
			className={containerClassName}
			style={containerStyle}>
			{scrollNode}
		</KeyboardAvoidingContainer>
	);
});
