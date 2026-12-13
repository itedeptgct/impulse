import { AlertCircle, CheckCircle2, Info, X } from "lucide-react-native";
import {
	Toast,
	type ToastHandle,
	type ToastVariant as PanelToastVariant,
} from "panelui-native";
import { Pressable, View } from "react-native";

import type { ToastVariant } from "@/lib/toast";
import { useThemeColors } from "@/theme";

const TOAST_VISUAL_META: Record<
	ToastVariant,
	{
		panelVariant: PanelToastVariant;
		accentClass: string;
		defaultLabel: string;
		Icon: typeof Info;
	}
> = {
	success: {
		panelVariant: "success",
		accentClass: "bg-neo-green",
		defaultLabel: "OK",
		Icon: CheckCircle2,
	},
	error: {
		panelVariant: "destructive",
		accentClass: "bg-destructive",
		defaultLabel: "ERROR",
		Icon: AlertCircle,
	},
	info: {
		panelVariant: "info",
		accentClass: "bg-neo-yellow",
		defaultLabel: "INFO",
		Icon: Info,
	},
};

export interface ImpulseToastViewProps {
	variant: ToastVariant;
	message: string;
	title?: string;
	isWideViewport: boolean;
	handle: ToastHandle;
}

export function ImpulseToastView({
	variant,
	message,
	title,
	isWideViewport,
	handle,
}: ImpulseToastViewProps) {
	const themeColors = useThemeColors();
	const meta = TOAST_VISUAL_META[variant];
	const { Icon } = meta;
	const iconColor =
		variant === "error" ? themeColors.destructive : themeColors.foreground;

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
				<Icon size={16} color={iconColor} strokeWidth={2.5} />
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
					<X
						size={12}
						color={themeColors.foreground}
						strokeWidth={2.5}
					/>
				</Pressable>
			</View>
		</Toast>
	);
}
