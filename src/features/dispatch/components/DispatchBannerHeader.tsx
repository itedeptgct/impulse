import * as Haptics from "expo-haptics";
import { Pause, Play, Radio } from "lucide-react-native";
import { cn, Marquee } from "panelui-native";
import { memo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import type { GuildId } from "@/features/guilds/types";
import { ensureReadableColor, type ThemeColors, useThemeColors } from "@/theme";

export interface DispatchBannerHeaderProps {
	guild?: GuildId | (string & {}) | null;
	hasEvent?: boolean;
	compact?: boolean;
}

interface BannerMeta {
	label: string;
	channel: string;
	badge: string;
	bg: string;
	textClass: string;
	iconColorKey: keyof Pick<
		ThemeColors,
		"yellow" | "primaryForeground" | "inkOnAccent"
	>;
	badgeBg: string;
	badgeText: string;
}

const GLOBAL_BANNER_META: BannerMeta = {
	label: "GLOBAL DISPATCH",
	channel: "ALL HOUSES",
	badge: "CAMPUS-WIDE",
	bg: "bg-primary",
	textClass: "text-neo-yellow",
	iconColorKey: "yellow",
	badgeBg: "bg-neo-yellow",
	badgeText: "text-neo-ink",
};

const HOUSE_BANNER_META: Record<GuildId, BannerMeta> = {
	octagram: {
		label: "OCTAGRAM DISPATCH",
		channel: "CH·01",
		badge: "0x",
		bg: "bg-primary",
		textClass: "text-primary-foreground",
		iconColorKey: "primaryForeground",
		badgeBg: "bg-card",
		badgeText: "text-foreground",
	},
	chameleon: {
		label: "CHAMELEON DISPATCH",
		channel: "CH·02",
		badge: "RGB",
		bg: "bg-neo-green",
		textClass: "text-neo-ink",
		iconColorKey: "inkOnAccent",
		badgeBg: "bg-card",
		badgeText: "text-foreground",
	},
	blue_jays: {
		label: "BLUE JAYS DISPATCH",
		channel: "CH·03",
		badge: "PRESS",
		bg: "bg-neo-cyan",
		textClass: "text-neo-ink",
		iconColorKey: "inkOnAccent",
		badgeBg: "bg-card",
		badgeText: "text-foreground",
	},
};

function resolveBannerMeta(guild?: GuildId | (string & {}) | null): BannerMeta {
	if (!guild || typeof guild !== "string") return GLOBAL_BANNER_META;
	const normalized = guild.replace("-", "_") as GuildId;
	return HOUSE_BANNER_META[normalized] ?? GLOBAL_BANNER_META;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

function DispatchBannerHeaderComponent({
	guild,
	hasEvent = false,
}: DispatchBannerHeaderProps) {
	const [isPlaying, setIsPlaying] = useState(true);
	const reducedMotion = useReducedMotion();
	const themeColors = useThemeColors();
	const meta = resolveBannerMeta(guild);
	const usePrimaryBg = meta.bg === "bg-primary";
	const radioColor = usePrimaryBg
		? ensureReadableColor(
				themeColors[meta.iconColorKey],
				themeColors.primary,
			)
		: themeColors[meta.iconColorKey];
	const marqueeTextStyle = usePrimaryBg ? { color: radioColor } : undefined;
	const marqueeTextClass = usePrimaryBg ? undefined : meta.textClass;

	return (
		<View
			className={cn(
				"flex-row items-stretch border-b-2 border-border",
				meta.bg,
			)}>
			<Marquee
				className="h-9 flex-1 justify-center"
				speed={34}
				spacing={24}
				playing={isPlaying}
				showPauseControl={false}>
				<View className="h-9 flex-row items-center gap-2.5 px-1">
					<Radio size={13} color={radioColor} strokeWidth={2.5} />
					<Text
						numberOfLines={1}
						style={marqueeTextStyle}
						className={cn(
							"font-mono text-2xs tracking-widest uppercase",
							marqueeTextClass,
						)}>
						{meta.label}
					</Text>
					<Text
						style={marqueeTextStyle}
						className={cn(
							"font-mono text-2xs opacity-60",
							marqueeTextClass,
						)}>
						{"//"}
					</Text>
					<Text
						numberOfLines={1}
						style={marqueeTextStyle}
						className={cn(
							"font-bold text-3xs tracking-widest uppercase",
							marqueeTextClass,
						)}>
						{hasEvent ? "EVENT WIRE" : "OFFICIAL WIRE"}
					</Text>
					<Text
						style={marqueeTextStyle}
						className={cn(
							"font-mono text-2xs opacity-60",
							marqueeTextClass,
						)}>
						{"//"}
					</Text>
					<Text
						numberOfLines={1}
						style={marqueeTextStyle}
						className={cn(
							"font-mono text-3xs tracking-widest uppercase opacity-80",
							marqueeTextClass,
						)}>
						{meta.channel}
					</Text>
				</View>
			</Marquee>

			<View className="shrink-0 flex-row items-stretch border-l-2 border-border">
				<View
					className={cn(
						"items-center justify-center px-2.5",
						meta.badgeBg,
					)}>
					<Text
						className={cn(
							"font-bold text-3xs tracking-widest uppercase",
							meta.badgeText,
						)}>
						{meta.badge}
					</Text>
				</View>

				{!reducedMotion && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={
							isPlaying
								? "Pause dispatch banner"
								: "Play dispatch banner"
						}
						accessibilityState={{ selected: !isPlaying }}
						hitSlop={6}
						onPress={() => {
							triggerHaptic();
							setIsPlaying((prev) => !prev);
						}}
						className="w-9 cursor-pointer items-center justify-center border-l-2 border-border bg-surface hover:bg-secondary active:bg-secondary">
						{isPlaying ? (
							<Pause
								size={11}
								color={themeColors.foreground}
								strokeWidth={2.5}
							/>
						) : (
							<Play
								size={11}
								color={themeColors.foreground}
								strokeWidth={2.5}
							/>
						)}
					</Pressable>
				)}
			</View>
		</View>
	);
}

export const DispatchBannerHeader = memo(DispatchBannerHeaderComponent);
