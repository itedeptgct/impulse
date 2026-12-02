export interface KeyboardOverlapParams {
	containerBottomY: number;
	keyboardScreenY: number;
	keyboardHeight: number;
}

export interface AutoScrollTargetParams {
	currentScrollY: number;
	inputTopY: number;
	inputBottomY: number;
	viewportTopY: number;
	viewportBottomY: number;
	extraBottomPadding?: number;
	mode?: "focus" | "growth";
}

/**
 * Computes how much bottom padding a container needs to clear the software keyboard.
 * When `containerBottomY` and `keyboardScreenY` are both measured in window coordinates,
 * any OS-level resize (`adjustResize`) is naturally reflected in `containerBottomY`,
 * preventing double-padding.
 */
export function computeKeyboardOverlap({
	containerBottomY,
	keyboardScreenY,
	keyboardHeight,
}: KeyboardOverlapParams): number {
	if (keyboardHeight <= 0) {
		return 0;
	}

	if (containerBottomY > 0 && keyboardScreenY > 0) {
		return Math.max(0, Math.round(containerBottomY - keyboardScreenY));
	}

	return Math.max(0, Math.round(keyboardHeight));
}

/**
 * Computes the next vertical scroll offset needed to keep the active text box
 * (especially the bottom typing line of a growing multiline input) visible above
 * the keyboard inside a scrollable viewport. Returns `null` if no scroll is needed.
 */
export function computeAutoScrollTargetY({
	currentScrollY,
	inputTopY,
	inputBottomY,
	viewportTopY,
	viewportBottomY,
	extraBottomPadding = 24,
	mode = "focus",
}: AutoScrollTargetParams): number | null {
	const safeBottom = viewportBottomY - extraBottomPadding;
	const safeTop = viewportTopY + 12;

	if (inputBottomY > safeBottom) {
		return Math.max(
			0,
			Math.round(currentScrollY + (inputBottomY - safeBottom)),
		);
	}

	if (mode === "focus" && inputTopY < safeTop) {
		return Math.max(0, Math.round(currentScrollY - (safeTop - inputTopY)));
	}

	return null;
}
