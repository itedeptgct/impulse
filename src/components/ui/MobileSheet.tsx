import { X } from "lucide-react-native";
import {
	BottomSheet,
	type BottomSheetBodyProps,
	cn,
	Dialog,
} from "panelui-native";
import React, { type ComponentRef, useCallback, useMemo, useRef } from "react";
import {
	type GestureResponderEvent,
	Platform,
	Pressable,
	type ScrollView,
	Text,
	View,
	type ViewStyle,
} from "react-native";
import Animated, {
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
import { useResponsiveLayout } from "@/lib/responsive";
import { useThemeColors } from "@/theme";

import { useDialogEscapeDismiss } from "./useDialogEscapeDismiss";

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

interface MobileSheetContextValue {
	presentation: "sheet" | "dialog";
	isSized: boolean;
}

const MobileSheetContext = React.createContext<MobileSheetContextValue>({
	presentation: "sheet",
	isSized: false,
});

type BottomSheetBodyRef = ComponentRef<typeof Animated.ScrollView>;

const MobileSheetBody = React.forwardRef<ScrollView, BottomSheetBodyProps>(
	function MobileSheetBody(
		{
			className,
			showsVerticalScrollIndicator,
			keyboardShouldPersistTaps = "handled",
			onScroll,
			onContentSizeChange,
			onTouchEndCapture,
			children,
			...rest
		},
		forwardedRef,
	) {
		const { presentation, isSized } = React.useContext(MobileSheetContext);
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

		if (presentation === "dialog") {
			return (
				<KeyboardAwareScrollContext.Provider value={contextValue}>
					<Animated.ScrollView
						ref={setBodyRef as React.Ref<BottomSheetBodyRef>}
						scrollEventThrottle={16}
						showsVerticalScrollIndicator={
							showsVerticalScrollIndicator ??
							Platform.OS === "web"
						}
						keyboardShouldPersistTaps={keyboardShouldPersistTaps}
						onScroll={composedScroll}
						onContentSizeChange={handleContentSizeChange}
						onTouchEndCapture={handleTouchEndCapture}
						className={cn(
							"min-h-0",
							isSized ? "flex-1" : "shrink grow-0",
							className,
						)}
						{...rest}>
						{children}
					</Animated.ScrollView>
				</KeyboardAwareScrollContext.Provider>
			);
		}

		return (
			<KeyboardAwareScrollContext.Provider value={contextValue}>
				<BottomSheet.Body
					ref={setBodyRef as React.Ref<BottomSheetBodyRef>}
					className={className}
					showsVerticalScrollIndicator={showsVerticalScrollIndicator}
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

function MobileSheetFooter({
	className,
	...props
}: React.ComponentProps<typeof BottomSheet.Footer>) {
	const { presentation } = React.useContext(MobileSheetContext);

	if (presentation === "dialog") {
		return (
			<View
				className={cn(
					"mt-3 shrink-0 gap-2 border-t-2 border-border pt-3.5",
					className,
				)}
				{...props}
			/>
		);
	}

	return <BottomSheet.Footer className={className} {...props} />;
}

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
	const { isWideViewport, height: windowHeight } = useResponsiveLayout();
	const insets = useSafeAreaInsets();
	const colors = useThemeColors();
	const isDialog = isWideViewport;

	useDialogEscapeDismiss(open && isDialog, () => onOpenChange(false));

	const sheetContextValue = useMemo<MobileSheetContextValue>(
		() => ({
			presentation: isDialog ? "dialog" : "sheet",
			isSized: size !== "auto",
		}),
		[isDialog, size],
	);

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

	if (isDialog) {
		const dialogVerticalMargin =
			Math.max(insets.top, 24) + Math.max(insets.bottom, 24);
		const baseMaxHeight = Math.max(
			320,
			Math.min(
				windowHeight - dialogVerticalMargin,
				Math.round(windowHeight * 0.88),
			),
		);
		const dialogMaxHeight =
			open && Platform.OS !== "web" && keyboard.isVisible
				? Math.max(220, visibleBottomY - insets.top - 32)
				: baseMaxHeight;

		const dialogStyle: ViewStyle = {
			maxWidth: size === "full" ? 576 : 512,
			...(size === "full"
				? {
						height: Math.min(dialogMaxHeight, 760),
						maxHeight: dialogMaxHeight,
					}
				: size === "half"
					? {
							height: Math.min(
								Math.round(windowHeight * 0.6),
								dialogMaxHeight,
							),
							maxHeight: dialogMaxHeight,
						}
					: { maxHeight: dialogMaxHeight }),
			...(open &&
			Platform.OS !== "web" &&
			keyboard.isVisible &&
			keyboardOverlap > 0
				? { marginBottom: keyboardOverlap }
				: null),
		};

		const closeButton = showClose ? (
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Close dialog"
				hitSlop={8}
				onPress={() => onOpenChange(false)}
				className="size-8 shrink-0 cursor-pointer items-center justify-center border-2 border-border bg-surface shadow-neo-xs hover:bg-secondary active:translate-x-px active:translate-y-px active:shadow-none">
				<X size={15} color={colors.foreground} strokeWidth={2.6} />
			</Pressable>
		) : null;

		return (
			<Dialog open={open} onOpenChange={onOpenChange}>
				<Dialog.Content
					style={dialogStyle}
					className={cn(
						"w-full gap-0 rounded-none border-2 border-border bg-background p-5 shadow-neo-lg",
						size === "full" ? "max-w-xl" : "max-w-lg",
						className,
					)}>
					{/* Re-provide inside Dialog.Content because PanelUI portals content to PortalHost. */}
					<MobileSheetContext.Provider value={sheetContextValue}>
						{title || subtitle ? (
							<View className="mb-4 shrink-0 flex-row items-start justify-between gap-3 border-b-2 border-border pb-3.5">
								<View className="min-w-0 flex-1">
									{title && (
										<Text
											accessibilityRole="header"
											className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
											{title}
										</Text>
									)}
									{subtitle && (
										<Text className="mt-1 font-mono text-xs leading-relaxed text-muted-foreground">
											{subtitle}
										</Text>
									)}
								</View>
								{closeButton}
							</View>
						) : closeButton ? (
							<View className="mb-2 shrink-0 flex-row justify-end">
								{closeButton}
							</View>
						) : null}
						{children}
					</MobileSheetContext.Provider>
				</Dialog.Content>
			</Dialog>
		);
	}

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
				className={cn(
					"w-full self-center rounded-none border-x-2 border-t-2 border-border bg-background px-4 pt-1 shadow-neo-lg",
					className,
				)}>
				<MobileSheetContext.Provider value={sheetContextValue}>
					{(title || subtitle) && (
						<BottomSheet.Header className="mb-3.5 border-b-2 border-border pb-3">
							{title && (
								<Text
									accessibilityRole="header"
									className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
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
				</MobileSheetContext.Provider>
			</BottomSheet.Content>
		</BottomSheet>
	);
}

MobileSheet.Body = MobileSheetBody;
MobileSheet.Footer = MobileSheetFooter;
