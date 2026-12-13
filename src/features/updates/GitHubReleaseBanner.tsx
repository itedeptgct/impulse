import * as Haptics from "expo-haptics";
import { Download, X } from "lucide-react-native";
import { Platform, Pressable, Text, View } from "react-native";
import Animated, {
	FadeIn,
	FadeInDown,
	FadeOut,
	FadeOutDown,
	useReducedMotion,
} from "react-native-reanimated";

import {
	useGitHubReleaseUpdate,
	type UseGitHubReleaseUpdateResult,
} from "./useGitHubReleaseUpdate";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export interface GitHubReleaseBannerProps {
	releaseState?: UseGitHubReleaseUpdateResult;
	className?: string;
}

export function GitHubReleaseBanner({
	releaseState,
	className,
}: GitHubReleaseBannerProps) {
	const fallbackState = useGitHubReleaseUpdate(!releaseState);
	const { update, isVisible, dismiss, openDownload } =
		releaseState ?? fallbackState;
	const reducedMotion = useReducedMotion();

	if (!isVisible || !update) {
		return null;
	}

	const isNightly = update.channel === "nightly";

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
			className={
				className ??
				"border-t-2 border-border bg-background px-3 py-2.5"
			}>
			<View className="flex-row items-stretch border-2 border-border bg-surface shadow-neo-sm">
				<View
					className={`w-1.5 ${
						isNightly ? "bg-neo-yellow" : "bg-neo-cyan"
					}`}
				/>
				<View className="min-w-0 flex-1 gap-2 px-3 py-2.5">
					<View className="flex-row items-center justify-between gap-2">
						<View className="min-w-0 flex-1 flex-row items-center gap-2">
							<View
								className={`size-2.5 shrink-0 border border-border ${
									isNightly ? "bg-neo-yellow" : "bg-neo-cyan"
								}`}
							/>
							<Text className="font-ndot-caps text-xs tracking-wider text-foreground uppercase">
								{isNightly ? "NIGHTLY UPDATE" : "NEW RELEASE"}
							</Text>
							<View className="border border-border bg-card px-1.5 py-0.5">
								<Text className="font-mono text-3xs text-foreground uppercase tabular-nums">
									{update.versionLabel}
								</Text>
							</View>
						</View>

						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Dismiss release update notice"
							hitSlop={10}
							onPress={() => {
								triggerHaptic();
								void dismiss();
							}}
							className="size-8 items-center justify-center border-2 border-border bg-card active:translate-x-px active:translate-y-px">
							<X size={13} color="#000000" strokeWidth={2.6} />
						</Pressable>
					</View>

					<View className="flex-row items-center justify-between gap-3">
						<Text
							numberOfLines={2}
							className="min-w-0 flex-1 font-mono text-xs leading-snug text-muted-foreground">
							{isNightly
								? "A newer nightly APK build is available on GitHub."
								: `${update.title} is ready to download from GitHub.`}
						</Text>

						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Download new GitHub release"
							hitSlop={6}
							onPress={() => {
								triggerHaptic();
								void openDownload();
							}}
							className="min-h-10 shrink-0 flex-row items-center justify-center gap-1.5 border-2 border-border bg-primary px-3.5 shadow-neo-xs active:translate-x-px active:translate-y-px active:shadow-none">
							<Download
								size={13}
								color={isNightly ? "#ffe600" : "#00e5ff"}
								strokeWidth={2.6}
							/>
							<Text className="font-bold text-2xs tracking-wider text-primary-foreground uppercase">
								DOWNLOAD
							</Text>
						</Pressable>
					</View>
				</View>
			</View>
		</Animated.View>
	);
}
