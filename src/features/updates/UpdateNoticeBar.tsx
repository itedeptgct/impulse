import * as Haptics from "expo-haptics";
import { ArrowDown, RefreshCw, X } from "lucide-react-native";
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

import { LIGHT_THEME_COLORS, useThemeColors } from "@/theme";

export type UpdateNoticeTone = "cyan" | "green" | "yellow";
export type UpdateNoticeIcon = "download" | "restart";
export type UpdateNoticeVariant = "dock" | "inline";

export interface UpdateNoticeBarProps {
	variant?: UpdateNoticeVariant;
	tone: UpdateNoticeTone;
	icon: UpdateNoticeIcon;
	label: string;
	meta?: string | null;
	progress?: number | null;
	isLoading?: boolean;
	dismissDisabled?: boolean;
	bottomInset?: number;
	onPress: () => void;
	onDismiss?: () => void;
	accessibilityLabel: string;
	dismissAccessibilityLabel?: string;
	className?: string;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

const TONE_BG_CLASS: Record<UpdateNoticeTone, string> = {
	cyan: "bg-neo-cyan",
	green: "bg-neo-green",
	yellow: "bg-neo-yellow",
};

export function UpdateNoticeBar({
	variant = "dock",
	tone,
	icon,
	label,
	meta,
	progress,
	isLoading = false,
	dismissDisabled = false,
	bottomInset = 0,
	onPress,
	onDismiss,
	accessibilityLabel,
	dismissAccessibilityLabel = "Dismiss update notice",
	className,
}: UpdateNoticeBarProps) {
	const colors = useThemeColors();
	const reducedMotion = useReducedMotion();
	const isDock = variant === "dock";
	const badgeIconColor = LIGHT_THEME_COLORS.background;
	const clampedProgress =
		typeof progress === "number" &&
		Number.isFinite(progress) &&
		progress > 0
			? Math.min(100, Math.max(0, progress))
			: null;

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
			style={
				isDock
					? {
							paddingBottom: Math.max(bottomInset, 10),
							paddingTop: 10,
						}
					: undefined
			}
			className={
				className ??
				`relative overflow-hidden ${
					isDock
						? "border-t-2 border-border px-3.5"
						: "border-b-2 border-border px-3.5 py-3"
				} ${TONE_BG_CLASS[tone]}`
			}>
			{clampedProgress !== null ? (
				<View
					pointerEvents="none"
					style={{
						position: "absolute",
						top: 0,
						bottom: 0,
						left: 0,
						width: `${clampedProgress}%`,
					}}
					className="bg-neo-ink/15"
				/>
			) : null}

			<View className="min-h-7 flex-row items-center">
				<View className="w-16 shrink-0 items-start justify-center">
					{onDismiss ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={dismissAccessibilityLabel}
							hitSlop={10}
							disabled={dismissDisabled}
							onPress={() => {
								triggerHaptic();
								onDismiss();
							}}
							className={`size-7 cursor-pointer items-center justify-center rounded-full bg-neo-ink/10 hover:bg-neo-ink/20 active:bg-neo-ink/25 ${
								dismissDisabled ? "opacity-40" : ""
							}`}>
							<X
								size={14}
								color={colors.inkOnAccent}
								strokeWidth={2.5}
							/>
						</Pressable>
					) : null}
				</View>

				<Pressable
					accessibilityRole="button"
					accessibilityLabel={accessibilityLabel}
					hitSlop={6}
					disabled={isLoading}
					onPress={() => {
						triggerHaptic();
						onPress();
					}}
					className="min-w-0 flex-1 cursor-pointer flex-row items-center justify-between active:opacity-80">
					<View className="min-w-0 flex-1 flex-row items-center justify-center gap-2 px-2">
						<View className="size-6 shrink-0 items-center justify-center rounded-full bg-neo-ink">
							{isLoading ? (
								<ActivityIndicator
									size="small"
									color={badgeIconColor}
								/>
							) : icon === "restart" ? (
								<RefreshCw
									size={12}
									color={badgeIconColor}
									strokeWidth={2.6}
								/>
							) : (
								<ArrowDown
									size={13}
									color={badgeIconColor}
									strokeWidth={2.8}
								/>
							)}
						</View>

						<Text
							numberOfLines={1}
							className="font-bold text-xs tracking-wider text-neo-ink uppercase">
							{label}
						</Text>
					</View>

					<View className="w-16 shrink-0 items-end justify-center">
						{meta ? (
							<Text
								numberOfLines={1}
								className="font-bold font-mono text-2xs text-neo-ink/80 uppercase tabular-nums">
								{meta}
							</Text>
						) : null}
					</View>
				</Pressable>
			</View>
		</Animated.View>
	);
}
