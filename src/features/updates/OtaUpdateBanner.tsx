import * as Haptics from "expo-haptics";
import { RefreshCw, X } from "lucide-react-native";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	View,
} from "react-native";
import Animated, {
	FadeIn,
	FadeInDown,
	FadeOut,
	FadeOutDown,
	useReducedMotion,
} from "react-native-reanimated";

import { useOtaUpdate } from "./useOtaUpdate";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function OtaUpdateBanner() {
	const { isUpdateReady, isApplying, applyUpdate, dismiss } = useOtaUpdate();
	const reducedMotion = useReducedMotion();

	if (!isUpdateReady) {
		return null;
	}

	return (
		<Animated.View
			entering={
				reducedMotion ? FadeIn.duration(150) : FadeInDown.duration(180)
			}
			exiting={
				reducedMotion
					? FadeOut.duration(120)
					: FadeOutDown.duration(150)
			}
			accessibilityRole="alert"
			accessibilityLiveRegion="polite"
			className="border-t-2 border-border bg-background px-3 py-2.5">
			<View className="flex-row items-stretch border-2 border-border bg-surface shadow-neo-sm">
				<View
					className={`w-1.5 ${
						isApplying ? "bg-neo-yellow" : "bg-neo-green"
					}`}
				/>
				<View className="min-w-0 flex-1 gap-2 px-3 py-2.5">
					{/* Row 1: Status + Dismiss */}
					<View className="flex-row items-center justify-between gap-2">
						<View className="min-w-0 flex-1 flex-row items-center gap-2">
							<View
								className={`size-2.5 shrink-0 border border-border ${
									isApplying
										? "bg-neo-yellow"
										: "bg-neo-green"
								}`}
							/>
							<Text className="font-ndot-caps text-xs tracking-wider text-foreground uppercase">
								{isApplying ? "RESTARTING..." : "UPDATE READY"}
							</Text>
						</View>

						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Dismiss update banner"
							hitSlop={10}
							disabled={isApplying}
							onPress={() => {
								triggerHaptic();
								dismiss();
							}}
							className={`size-8 items-center justify-center border-2 border-border bg-card active:translate-x-px active:translate-y-px ${
								isApplying ? "opacity-40" : ""
							}`}>
							<X size={13} color="#000000" strokeWidth={2.6} />
						</Pressable>
					</View>

					{/* Row 2: Copy + Restart CTA */}
					<View className="flex-row items-center justify-between gap-3">
						<Text
							numberOfLines={2}
							className="min-w-0 flex-1 font-mono text-xs leading-snug text-muted-foreground">
							{isApplying
								? "Reloading Impulse with the latest build..."
								: "Restart to apply the latest Impulse update."}
						</Text>

						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Restart to apply update"
							hitSlop={6}
							disabled={isApplying}
							onPress={() => {
								triggerHaptic();
								void applyUpdate();
							}}
							className="min-h-10 shrink-0 flex-row items-center justify-center gap-1.5 border-2 border-border bg-primary px-3.5 shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none">
							{isApplying ? (
								<>
									<ActivityIndicator
										size="small"
										color="#00ff66"
									/>
									<Text className="font-bold text-2xs tracking-wider text-primary-foreground uppercase">
										APPLYING
									</Text>
								</>
							) : (
								<>
									<RefreshCw
										size={13}
										color="#00ff66"
										strokeWidth={2.6}
									/>
									<Text className="font-bold text-2xs tracking-wider text-primary-foreground uppercase">
										RESTART
									</Text>
								</>
							)}
						</Pressable>
					</View>
				</View>
			</View>
		</Animated.View>
	);
}
