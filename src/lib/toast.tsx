import * as Haptics from "expo-haptics";
import {
	toast as panelToast,
	type ToastHandle,
	type ToastVariant as PanelToastVariant,
} from "panelui-native";
import { Dimensions, Platform } from "react-native";

import { ImpulseToastView } from "@/components/ui/ImpulseToastView";

export type ToastVariant = "success" | "error" | "info";

interface ToastOptions {
	title?: string;
	durationMs?: number;
}

const DEFAULT_DURATIONS: Record<ToastVariant, number> = {
	success: 3000,
	info: 3000,
	error: 4000,
};

const PANEL_VARIANTS: Record<ToastVariant, PanelToastVariant> = {
	success: "success",
	error: "destructive",
	info: "info",
};

function triggerToastHaptic(variant: ToastVariant) {
	if (Platform.OS === "web") return;
	if (variant === "success") {
		void Haptics.notificationAsync(
			Haptics.NotificationFeedbackType.Success,
		).catch(() => {});
	} else if (variant === "error") {
		void Haptics.notificationAsync(
			Haptics.NotificationFeedbackType.Error,
		).catch(() => {});
	} else {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
			() => {},
		);
	}
}

function showToast(
	variant: ToastVariant,
	message: string,
	options?: ToastOptions,
): string {
	triggerToastHaptic(variant);

	const duration = options?.durationMs ?? DEFAULT_DURATIONS[variant];
	const isWideViewport = Dimensions.get("window").width >= 768;
	const title = options?.title;

	return panelToast.show({
		variant: PANEL_VARIANTS[variant],
		placement: isWideViewport ? "bottom" : "top",
		duration,
		component: (handle: ToastHandle) => (
			<ImpulseToastView
				variant={variant}
				message={message}
				title={title}
				isWideViewport={isWideViewport}
				handle={handle}
			/>
		),
	});
}

export const toast = {
	success: (message: string, title?: string) =>
		showToast("success", message, { title }),
	error: (message: string, title?: string) =>
		showToast("error", message, { title }),
	info: (message: string, title?: string) =>
		showToast("info", message, { title }),
	dismiss: (id: string) => panelToast.hide(id),
	clear: () => panelToast.hideAll(),
};
