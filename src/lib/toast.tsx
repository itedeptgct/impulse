import * as Haptics from "expo-haptics";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react-native";
import {
	Toast,
	toast as panelToast,
	type ToastHandle,
	type ToastVariant as PanelToastVariant,
} from "panelui-native";
import { Dimensions, Platform, Pressable, View } from "react-native";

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

const VARIANT_META: Record<
	ToastVariant,
	{
		panelVariant: PanelToastVariant;
		accentClass: string;
		iconColor: string;
		defaultLabel: string;
		Icon: typeof Info;
	}
> = {
	success: {
		panelVariant: "success",
		accentClass: "bg-neo-green",
		iconColor: "#000000",
		defaultLabel: "OK",
		Icon: CheckCircle2,
	},
	error: {
		panelVariant: "destructive",
		accentClass: "bg-destructive",
		iconColor: "#ff2a00",
		defaultLabel: "ERROR",
		Icon: AlertCircle,
	},
	info: {
		panelVariant: "info",
		accentClass: "bg-neo-yellow",
		iconColor: "#000000",
		defaultLabel: "INFO",
		Icon: Info,
	},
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

	const meta = VARIANT_META[variant];
	const duration = options?.durationMs ?? DEFAULT_DURATIONS[variant];
	const isWideViewport = Dimensions.get("window").width >= 768;
	const title = options?.title;

	return panelToast.show({
		variant: meta.panelVariant,
		placement: isWideViewport ? "bottom" : "top",
		duration,
		component: (handle: ToastHandle) => {
			const { Icon } = meta;
			return (
				<Toast
					variant={meta.panelVariant}
					onHide={handle.hide}
					accessibilityLabel={`${title ?? meta.defaultLabel}: ${message}`}
					className={
						isWideViewport
							? "w-full max-w-sm items-stretch gap-0 self-end rounded-none border-2 border-border bg-surface p-0 shadow-neo-sm"
							: "w-full items-stretch gap-0 self-center rounded-none border-2 border-border bg-surface p-0 shadow-neo-sm"
					}>
					<View className={`w-1.5 ${meta.accentClass}`} />
					<Pressable
						onPress={handle.hide}
						className="flex-1 cursor-pointer flex-row items-center gap-2.5 px-3 py-2.5 active:bg-secondary/50">
						<Icon
							size={16}
							color={meta.iconColor}
							strokeWidth={2.5}
						/>
						<Toast.Content className="min-w-0 flex-1 gap-0">
							{title ? (
								<Toast.Title
									numberOfLines={1}
									className="font-bold text-2xs tracking-wider text-foreground uppercase">
									{title}
								</Toast.Title>
							) : null}
							<Toast.Description
								numberOfLines={2}
								className="font-mono text-xs leading-snug text-foreground">
								{message}
							</Toast.Description>
						</Toast.Content>
					</Pressable>
					<View className="justify-center pr-2.5">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Dismiss notification"
							hitSlop={8}
							onPress={handle.hide}
							className="cursor-pointer border border-border bg-card p-1 hover:bg-secondary">
							<X size={12} color="#000000" strokeWidth={2.5} />
						</Pressable>
					</View>
				</Toast>
			);
		},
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
