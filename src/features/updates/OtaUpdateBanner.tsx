import * as Haptics from "expo-haptics";
import { RefreshCw, X } from "lucide-react-native";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	View,
} from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";

import { useOtaUpdate } from "./useOtaUpdate";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function OtaUpdateBanner() {
	const { isUpdateReady, isApplying, applyUpdate, dismiss } = useOtaUpdate();

	if (!isUpdateReady) {
		return null;
	}

	return (
		<Animated.View
			entering={FadeInDown.duration(180)}
			exiting={FadeOutDown.duration(150)}
			accessibilityRole="alert"
			accessibilityLiveRegion="polite"
			className="flex-row items-center justify-between gap-2.5 border-t-2 border-border bg-neo-green px-3.5 py-2.5">
			<View className="min-w-0 flex-1 flex-row items-center gap-2.5">
				<View className="size-8 shrink-0 items-center justify-center border-2 border-border bg-primary">
					<RefreshCw size={15} color="#00ff66" strokeWidth={2.5} />
				</View>
				<View className="min-w-0 flex-1">
					<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
						UPDATE READY
					</Text>
					<Text
						numberOfLines={1}
						className="font-mono text-2xs text-foreground">
						Restart to apply the latest Impulse update.
					</Text>
				</View>
			</View>

			<View className="flex-row items-center gap-1.5">
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Restart to apply update"
					disabled={isApplying}
					onPress={() => {
						triggerHaptic();
						void applyUpdate();
					}}
					className="h-8 flex-row items-center justify-center border-2 border-border bg-primary px-3 shadow-neo-xs active:translate-x-px active:translate-y-px">
					{isApplying ? (
						<ActivityIndicator size="small" color="#faf9f5" />
					) : (
						<Text className="font-bold text-2xs tracking-wider text-primary-foreground uppercase">
							RESTART
						</Text>
					)}
				</Pressable>

				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Dismiss update banner"
					hitSlop={8}
					disabled={isApplying}
					onPress={() => {
						triggerHaptic();
						dismiss();
					}}
					className="size-8 items-center justify-center border-2 border-border bg-surface active:translate-x-px active:translate-y-px">
					<X size={14} color="#000000" strokeWidth={2.6} />
				</Pressable>
			</View>
		</Animated.View>
	);
}
