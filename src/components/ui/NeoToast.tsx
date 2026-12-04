import * as Haptics from "expo-haptics";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react-native";
import { useEffect } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import Animated, {
	FadeInDown,
	FadeInUp,
	FadeOutDown,
	FadeOutUp,
	LinearTransition,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useResponsiveLayout } from "@/lib/responsive";
import { type ToastItem, type ToastVariant, useToastStore } from "@/lib/toast";

const VARIANT_META: Record<
	ToastVariant,
	{ accentClass: string; iconColor: string; defaultLabel: string }
> = {
	success: {
		accentClass: "bg-neo-green",
		iconColor: "#000000",
		defaultLabel: "OK",
	},
	error: {
		accentClass: "bg-destructive",
		iconColor: "#ff2a00",
		defaultLabel: "ERROR",
	},
	info: {
		accentClass: "bg-neo-yellow",
		iconColor: "#000000",
		defaultLabel: "INFO",
	},
};

function ToastRow({
	item,
	onDismiss,
	anchorBottom,
}: {
	item: ToastItem;
	onDismiss: (id: string) => void;
	anchorBottom: boolean;
}) {
	const meta = VARIANT_META[item.variant];

	useEffect(() => {
		if (Platform.OS === "web") return;
		if (item.variant === "success") {
			void Haptics.notificationAsync(
				Haptics.NotificationFeedbackType.Success,
			).catch(() => {});
		} else if (item.variant === "error") {
			void Haptics.notificationAsync(
				Haptics.NotificationFeedbackType.Error,
			).catch(() => {});
		} else {
			void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
				() => {},
			);
		}
	}, [item.id, item.variant]);

	const Icon =
		item.variant === "success"
			? CheckCircle2
			: item.variant === "error"
				? AlertCircle
				: Info;

	return (
		<Animated.View
			entering={
				anchorBottom ? FadeInDown.duration(180) : FadeInUp.duration(180)
			}
			exiting={
				anchorBottom
					? FadeOutDown.duration(150)
					: FadeOutUp.duration(150)
			}
			layout={LinearTransition.duration(150)}
			className={anchorBottom ? "mt-2" : "mb-2"}>
			<View
				accessibilityRole="alert"
				accessibilityLabel={`${item.title ?? meta.defaultLabel}: ${item.message}`}
				className="flex-row items-stretch rounded-none border-2 border-border bg-surface shadow-neo-sm">
				<View className={`w-1.5 ${meta.accentClass}`} />
				<Pressable
					onPress={() => onDismiss(item.id)}
					className="flex-1 cursor-pointer flex-row items-center gap-2.5 px-3 py-2.5 active:bg-secondary/50">
					<Icon size={16} color={meta.iconColor} strokeWidth={2.5} />
					<View className="min-w-0 flex-1">
						{item.title ? (
							<Text
								numberOfLines={1}
								className="font-bold text-2xs tracking-wider text-foreground uppercase">
								{item.title}
							</Text>
						) : null}
						<Text
							numberOfLines={2}
							className="font-mono text-xs leading-snug text-foreground">
							{item.message}
						</Text>
					</View>
				</Pressable>
				<View className="justify-center pr-2.5">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Dismiss notification"
						hitSlop={8}
						onPress={() => onDismiss(item.id)}
						className="cursor-pointer border border-border bg-card p-1 hover:bg-secondary">
						<X size={12} color="#000000" strokeWidth={2.5} />
					</Pressable>
				</View>
			</View>
		</Animated.View>
	);
}

export function NeoToastViewport() {
	const insets = useSafeAreaInsets();
	const { isWeb, isWideViewport } = useResponsiveLayout();
	const toasts = useToastStore((s) => s.toasts);
	const dismiss = useToastStore((s) => s.dismiss);

	if (toasts.length === 0) {
		return null;
	}

	return (
		<View
			pointerEvents="box-none"
			style={
				isWideViewport
					? isWeb
						? ({
								position: "fixed",
								bottom: 20,
								right: 20,
								width: 360,
								maxWidth: "calc(100vw - 40px)",
								zIndex: 9999,
							} as any)
						: {
								position: "absolute",
								bottom: insets.bottom + 20,
								right: 20,
								width: 360,
								zIndex: 9999,
								elevation: 9999,
							}
					: {
							position: "absolute",
							top: insets.top + 8,
							left: 16,
							right: 16,
							zIndex: 9999,
							elevation: 9999,
						}
			}>
			{toasts.map((item) => (
				<ToastRow
					key={item.id}
					item={item}
					onDismiss={dismiss}
					anchorBottom={isWideViewport}
				/>
			))}
		</View>
	);
}
