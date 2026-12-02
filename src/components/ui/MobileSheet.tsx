import { BottomSheet, type BottomSheetBodyProps } from "panelui-native";
import React, { type ComponentRef, useCallback, useRef } from "react";
import {
	type GestureResponderEvent,
	Platform,
	type ScrollView,
	Text,
	useWindowDimensions,
} from "react-native";
import type Animated from "react-native-reanimated";
import {
	runOnJS,
	useAnimatedScrollHandler,
	useComposedEventHandler,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	computeKeyboardOverlap,
	KeyboardAwareScrollContext,
	resolveScrollableTarget,
	useKeyboardAutoScroll,
	useKeyboardState,
} from "@/lib/keyboard";

export interface MobileSheetProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title?: string;
	subtitle?: string;
	children: React.ReactNode;
	size?: "auto" | "half" | "full";
	showClose?: boolean;
	className?: string;
}

type BottomSheetBodyRef = ComponentRef<typeof Animated.ScrollView>;

const MobileSheetBody = React.forwardRef<ScrollView, BottomSheetBodyProps>(
	function MobileSheetBody(
		{
			keyboardShouldPersistTaps = "handled",
			onScroll,
			onContentSizeChange,
			onTouchEndCapture,
			children,
			...rest
		},
		forwardedRef,
	) {
		const bodyRef = useRef<ScrollView | null>(null);
		const scrollOffsetYRef = useRef(0);

		const setBodyRef = useCallback(
			(node: ScrollView | null) => {
				bodyRef.current = node;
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
				resolveScrollableTarget(bodyRef.current)?.measureInWindow?.(
					(_x, y, _w, height) => {
						onMeasure(y, height);
					},
				);
			},
			[],
		);

		const scrollToY = useCallback((y: number, animated = true) => {
			resolveScrollableTarget(bodyRef.current)?.scrollTo?.({
				y,
				animated,
			});
		}, []);

		const syncScrollOffset = useCallback((y: number) => {
			scrollOffsetYRef.current = y;
		}, []);

		const scrollHandler = useAnimatedScrollHandler((event) => {
			runOnJS(syncScrollOffset)(event.contentOffset.y);
		});

		const composedScroll = useComposedEventHandler([
			scrollHandler,
			(onScroll as typeof scrollHandler | undefined) ?? null,
		]);

		const {
			contextValue,
			handleContentSizeChange: handleAutoScrollContentSizeChange,
			handleTouchEndCapture: handleAutoScrollTouchEndCapture,
		} = useKeyboardAutoScroll({
			scrollOffsetYRef,
			measureViewport,
			scrollToY,
			extraScrollHeight: 20,
		});

		const handleContentSizeChange = useCallback(
			(width: number, height: number) => {
				handleAutoScrollContentSizeChange(width, height);
				if (typeof onContentSizeChange === "function") {
					onContentSizeChange(width, height);
				}
			},
			[handleAutoScrollContentSizeChange, onContentSizeChange],
		);

		const handleTouchEndCapture = useCallback(
			(event: GestureResponderEvent) => {
				handleAutoScrollTouchEndCapture();
				if (typeof onTouchEndCapture === "function") {
					onTouchEndCapture(event);
				}
			},
			[handleAutoScrollTouchEndCapture, onTouchEndCapture],
		);

		return (
			<KeyboardAwareScrollContext.Provider value={contextValue}>
				<BottomSheet.Body
					ref={setBodyRef as React.Ref<BottomSheetBodyRef>}
					keyboardShouldPersistTaps={keyboardShouldPersistTaps}
					onScroll={composedScroll}
					onContentSizeChange={handleContentSizeChange}
					onTouchEndCapture={handleTouchEndCapture}
					{...rest}>
					{children}
				</BottomSheet.Body>
			</KeyboardAwareScrollContext.Provider>
		);
	},
);

export function MobileSheet({
	open,
	onOpenChange,
	title,
	subtitle,
	children,
	size = "auto",
	showClose = true,
	className,
}: MobileSheetProps) {
	const keyboard = useKeyboardState(open);
	const { height: windowHeight } = useWindowDimensions();
	const insets = useSafeAreaInsets();

	const keyboardOverlap =
		open && Platform.OS !== "web" && keyboard.isVisible
			? computeKeyboardOverlap({
					containerBottomY: windowHeight,
					keyboardScreenY: keyboard.screenY,
					keyboardHeight: keyboard.height,
				})
			: 0;

	const visibleBottomY =
		keyboard.screenY > 0
			? keyboard.screenY
			: windowHeight - keyboardOverlap;

	const contentStyle =
		open && keyboard.isVisible
			? {
					marginBottom: keyboardOverlap,
					paddingBottom: 12,
					maxHeight: Math.max(220, visibleBottomY - insets.top - 16),
				}
			: {
					paddingBottom: insets.bottom + 16,
				};

	return (
		<BottomSheet open={open} onOpenChange={onOpenChange}>
			<BottomSheet.Content
				size={size}
				showClose={showClose}
				showGrabber={true}
				style={contentStyle}
				className={`w-full self-center rounded-none border-x-2 border-t-2 border-border bg-background px-4 pt-1 shadow-neo-lg md:max-w-lg ${
					className || ""
				}`}>
				{(title || subtitle) && (
					<BottomSheet.Header className="mb-3.5 border-b-2 border-border pb-3">
						{title && (
							<Text className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
								{title}
							</Text>
						)}
						{subtitle && (
							<Text className="mt-1 font-mono text-xs leading-relaxed text-muted-foreground">
								{subtitle}
							</Text>
						)}
					</BottomSheet.Header>
				)}
				{children}
			</BottomSheet.Content>
		</BottomSheet>
	);
}

MobileSheet.Body = MobileSheetBody;
MobileSheet.Footer = BottomSheet.Footer;
