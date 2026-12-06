import { useEffect, useId, useRef } from "react";
import { Platform } from "react-native";

interface EscapeHandlerEntry {
	id: string;
	onDismiss: () => void;
}

const activeEscapeHandlers: EscapeHandlerEntry[] = [];
let isListenerAttached = false;

function handleWindowKeyDown(event: KeyboardEvent) {
	if (event.key !== "Escape" || event.defaultPrevented) {
		return;
	}

	const topEntry = activeEscapeHandlers[activeEscapeHandlers.length - 1];
	if (!topEntry) {
		return;
	}

	event.preventDefault();
	event.stopPropagation();
	topEntry.onDismiss();
}

function syncWindowListener() {
	if (typeof window === "undefined") {
		return;
	}

	if (activeEscapeHandlers.length > 0 && !isListenerAttached) {
		window.addEventListener("keydown", handleWindowKeyDown);
		isListenerAttached = true;
	} else if (activeEscapeHandlers.length === 0 && isListenerAttached) {
		window.removeEventListener("keydown", handleWindowKeyDown);
		isListenerAttached = false;
	}
}

/**
 * Dismisses the topmost open web dialog when the Escape key is pressed.
 * Uses a LIFO stack so nested overlays (such as an alert dialog over a dialog)
 * close one layer at a time.
 */
export function useDialogEscapeDismiss(
	enabled: boolean,
	onDismiss: () => void,
): void {
	const id = useId();
	const onDismissRef = useRef(onDismiss);

	useEffect(() => {
		onDismissRef.current = onDismiss;
	}, [onDismiss]);

	useEffect(() => {
		if (Platform.OS !== "web" || !enabled) {
			return;
		}

		const entry: EscapeHandlerEntry = {
			id,
			onDismiss: () => onDismissRef.current(),
		};

		activeEscapeHandlers.push(entry);
		syncWindowListener();

		return () => {
			const index = activeEscapeHandlers.findIndex(
				(item) => item.id === id,
			);
			if (index !== -1) {
				activeEscapeHandlers.splice(index, 1);
			}
			syncWindowListener();
		};
	}, [enabled, id]);
}
