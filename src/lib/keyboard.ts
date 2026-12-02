import React, {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	Keyboard,
	type KeyboardEvent,
	Platform,
	TextInput,
} from "react-native";

import {
	computeAutoScrollTargetY,
	computeKeyboardOverlap,
	type AutoScrollTargetParams,
	type KeyboardOverlapParams,
} from "./keyboard-math";

export {
	computeAutoScrollTargetY,
	computeKeyboardOverlap,
	type AutoScrollTargetParams,
	type KeyboardOverlapParams,
};

export interface KeyboardState {
	height: number;
	screenY: number;
	isVisible: boolean;
}

const CLOSED_STATE: KeyboardState = {
	height: 0,
	screenY: 0,
	isVisible: false,
};

/**
 * Subscribes to software keyboard frame & visibility changes on native platforms.
 * Returns zeroed state on web or when `enabled` is false.
 */
export function useKeyboardState(enabled = true): KeyboardState {
	const [state, setState] = useState<KeyboardState>(CLOSED_STATE);

	useEffect(() => {
		if (!enabled || Platform.OS === "web") {
			return;
		}

		const handleShow = (event: KeyboardEvent) => {
			const height = event.endCoordinates?.height ?? 0;
			const screenY = event.endCoordinates?.screenY ?? 0;
			setState({
				height,
				screenY,
				isVisible: height > 0,
			});
		};

		const handleHide = () => {
			setState(CLOSED_STATE);
		};

		if (Platform.OS === "ios") {
			const willShowSub = Keyboard.addListener(
				"keyboardWillShow",
				handleShow,
			);
			const willChangeSub = Keyboard.addListener(
				"keyboardWillChangeFrame",
				handleShow,
			);
			const willHideSub = Keyboard.addListener(
				"keyboardWillHide",
				handleHide,
			);
			return () => {
				willShowSub.remove();
				willChangeSub.remove();
				willHideSub.remove();
				setState(CLOSED_STATE);
			};
		}

		const didShowSub = Keyboard.addListener("keyboardDidShow", handleShow);
		const didHideSub = Keyboard.addListener("keyboardDidHide", handleHide);
		return () => {
			didShowSub.remove();
			didHideSub.remove();
			setState(CLOSED_STATE);
		};
	}, [enabled]);

	if (!enabled || Platform.OS === "web") {
		return CLOSED_STATE;
	}

	return state;
}

export type KeyboardScrollMode = "focus" | "growth";

export interface KeyboardAwareScrollContextValue {
	scrollFocusedIntoView: (mode?: KeyboardScrollMode) => void;
}

export const KeyboardAwareScrollContext =
	createContext<KeyboardAwareScrollContextValue | null>(null);

export function useKeyboardAwareScroll(): KeyboardAwareScrollContextValue | null {
	return useContext(KeyboardAwareScrollContext);
}

export interface ScrollableTarget {
	measureInWindow?: (
		cb: (x: number, y: number, w: number, h: number) => void,
	) => void;
	scrollTo?: (options: { y?: number; animated?: boolean }) => void;
	getNode?: () => ScrollableTarget | null;
}

export function resolveScrollableTarget(
	node: unknown,
): ScrollableTarget | null {
	const target = node as ScrollableTarget | null;
	return target?.getNode?.() ?? target;
}

interface UseKeyboardAutoScrollParams {
	scrollOffsetYRef: React.RefObject<number>;
	measureViewport: (
		onMeasure: (topY: number, height: number) => void,
	) => void;
	scrollToY: (y: number, animated?: boolean) => void;
	extraScrollHeight?: number;
	enabled?: boolean;
}

/**
 * Shared orchestration for scrolling the currently focused `TextInput`
 * (including growing multiline inputs) into view above the software keyboard.
 */
export function useKeyboardAutoScroll({
	scrollOffsetYRef,
	measureViewport,
	scrollToY,
	extraScrollHeight = 24,
	enabled = true,
}: UseKeyboardAutoScrollParams) {
	const keyboard = useKeyboardState(enabled);
	const prevContentHeightRef = useRef(0);
	const lastFocusedRef = useRef<unknown>(null);
	const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

	const clearScheduled = useCallback(() => {
		for (const timer of timersRef.current) {
			clearTimeout(timer);
		}
		timersRef.current = [];
	}, []);

	useEffect(() => clearScheduled, [clearScheduled]);

	const scrollFocusedIntoView = useCallback(
		(mode: KeyboardScrollMode = "focus") => {
			if (!enabled || Platform.OS === "web") return;
			const focused = TextInput.State.currentlyFocusedInput();
			if (!focused || typeof focused.measureInWindow !== "function") {
				return;
			}
			lastFocusedRef.current = focused;

			measureViewport((viewportTop, viewportHeight) => {
				if (viewportHeight <= 0) return;
				focused.measureInWindow((_ix, inputTop, _iw, inputHeight) => {
					if (inputHeight <= 0) return;
					const targetY = computeAutoScrollTargetY({
						currentScrollY: scrollOffsetYRef.current,
						inputTopY: inputTop,
						inputBottomY: inputTop + inputHeight,
						viewportTopY: viewportTop,
						viewportBottomY: viewportTop + viewportHeight,
						extraBottomPadding: extraScrollHeight,
						mode,
					});
					if (targetY !== null) {
						scrollToY(targetY, true);
					}
				});
			});
		},
		[
			enabled,
			extraScrollHeight,
			measureViewport,
			scrollOffsetYRef,
			scrollToY,
		],
	);

	const scheduleScroll = useCallback(
		(delays: number[], mode: KeyboardScrollMode = "focus") => {
			clearScheduled();
			for (const delay of delays) {
				timersRef.current.push(
					setTimeout(() => {
						scrollFocusedIntoView(mode);
					}, delay),
				);
			}
		},
		[clearScheduled, scrollFocusedIntoView],
	);

	useEffect(() => {
		if (!enabled || Platform.OS === "web" || !keyboard.isVisible) {
			if (!keyboard.isVisible) {
				lastFocusedRef.current = null;
			}
			return;
		}
		scheduleScroll(Platform.OS === "ios" ? [40, 160] : [60, 180], "focus");
		return clearScheduled;
	}, [
		clearScheduled,
		enabled,
		keyboard.height,
		keyboard.isVisible,
		scheduleScroll,
	]);

	const handleContentSizeChange = useCallback(
		(_width: number, height: number) => {
			const prevHeight = prevContentHeightRef.current;
			prevContentHeightRef.current = height;
			if (
				enabled &&
				Platform.OS !== "web" &&
				keyboard.isVisible &&
				prevHeight > 0 &&
				height > prevHeight + 1
			) {
				scheduleScroll([16], "growth");
			}
		},
		[enabled, keyboard.isVisible, scheduleScroll],
	);

	const handleTouchEndCapture = useCallback(() => {
		if (!enabled || Platform.OS === "web" || !keyboard.isVisible) return;
		timersRef.current.push(
			setTimeout(() => {
				const focused = TextInput.State.currentlyFocusedInput();
				if (focused && focused !== lastFocusedRef.current) {
					lastFocusedRef.current = focused;
					scrollFocusedIntoView("focus");
				}
			}, 80),
		);
	}, [enabled, keyboard.isVisible, scrollFocusedIntoView]);

	const contextValue = useMemo<KeyboardAwareScrollContextValue>(
		() => ({ scrollFocusedIntoView }),
		[scrollFocusedIntoView],
	);

	return {
		contextValue,
		scrollFocusedIntoView,
		handleContentSizeChange,
		handleTouchEndCapture,
	};
}
