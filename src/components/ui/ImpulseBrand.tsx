import { LinearGradient } from "expo-linear-gradient";
import { Text, View } from "react-native";

import { HAWAII_RAINBOW_COLORS, useThemeColors } from "@/theme";

import { GradientText } from "./GradientText";
import { StellaOctangulaIcon } from "./StellaOctangulaIcon";

interface ImpulseLogoMarkProps {
	size?: number;
}

/**
 * Compact square Impulse mark: renders `"I."` in standard themes and
 * the Stella Octangula emblem in the Hawaii: Part II dark variant.
 */
export function ImpulseLogoMark({ size = 40 }: ImpulseLogoMarkProps) {
	const colors = useThemeColors();
	const isHawaii = colors.themeId === "hawaii-part-ii";

	if (isHawaii) {
		const iconSize = Math.round(size * 0.6);
		return (
			<View
				style={{ width: size, height: size }}
				className="items-center justify-center overflow-hidden border-2 border-border bg-inset shadow-neo-xs">
				<StellaOctangulaIcon
					size={iconSize}
					color={colors.foreground}
					strokeWidth={3.8}
				/>
				<LinearGradient
					colors={HAWAII_RAINBOW_COLORS}
					start={{ x: 0, y: 0.5 }}
					end={{ x: 1, y: 0.5 }}
					style={{
						position: "absolute",
						bottom: 0,
						left: 0,
						right: 0,
						height: 2,
					}}
				/>
			</View>
		);
	}

	return (
		<View
			style={{ width: size, height: size }}
			className="items-center justify-center border-2 border-border bg-primary shadow-neo-xs">
			<Text className="font-ndot-caps text-lg leading-none text-primary-foreground">
				I<Text className="text-destructive">.</Text>
			</Text>
		</View>
	);
}

interface ImpulseWordmarkProps {
	variant?: "ndot" | "display";
	textClassName?: string;
	showDot?: boolean;
	showStellaMark?: boolean;
	stellaSize?: number;
	suffix?: string;
	dotColor?: string;
	centered?: boolean;
}

/**
 * Impulse wordmark: renders standard `IMPULSE.` in Light / Default Dark,
 * and the Hawaii: Part II Stella Octangula + Black Rainbows prism wordmark
 * when the Hawaii: Part II variant is active.
 */
export function ImpulseWordmark({
	variant = "ndot",
	textClassName,
	showDot = true,
	showStellaMark = false,
	stellaSize = 20,
	suffix,
	dotColor,
	centered = false,
}: ImpulseWordmarkProps) {
	const colors = useThemeColors();
	const isHawaii = colors.themeId === "hawaii-part-ii";

	const resolvedTextClassName =
		textClassName ??
		(variant === "display"
			? "font-display text-2xl leading-none tracking-tight uppercase"
			: "font-ndot-caps text-2xl leading-none tracking-tight uppercase");

	if (isHawaii) {
		return (
			<View
				className={`flex-row items-center gap-2 ${
					centered ? "justify-center" : ""
				}`}>
				{showStellaMark ? (
					<View
						className="shrink-0 items-center justify-center"
						style={{
							transform: [
								{ translateY: variant === "ndot" ? -1 : 0 },
							],
						}}>
						<StellaOctangulaIcon
							size={stellaSize}
							color={colors.foreground}
							strokeWidth={3.8}
						/>
					</View>
				) : null}
				<View className="flex-row items-baseline">
					<GradientText
						colors={HAWAII_RAINBOW_COLORS}
						style={{ includeFontPadding: false }}
						className={resolvedTextClassName}>
						IMPULSE
					</GradientText>
					{suffix ? (
						<>
							<Text
								style={[
									{ includeFontPadding: false },
									dotColor ? { color: dotColor } : undefined,
								]}
								className={`${resolvedTextClassName} ${
									dotColor ? "" : "text-foreground"
								}`}>
								.
							</Text>
							<Text
								style={{ includeFontPadding: false }}
								className={`${resolvedTextClassName} text-foreground`}>
								{suffix}
							</Text>
						</>
					) : showDot ? (
						<Text
							style={{
								includeFontPadding: false,
								color: HAWAII_RAINBOW_COLORS[5],
							}}
							className={resolvedTextClassName}>
							.
						</Text>
					) : null}
				</View>
			</View>
		);
	}

	if (suffix) {
		return (
			<View
				className={`flex-row items-baseline ${
					centered ? "justify-center" : ""
				}`}>
				<Text className={`${resolvedTextClassName} text-foreground`}>
					IMPULSE
				</Text>
				<Text
					style={dotColor ? { color: dotColor } : undefined}
					className={`${resolvedTextClassName} ${
						dotColor ? "" : "text-destructive"
					}`}>
					.
				</Text>
				<Text className={`${resolvedTextClassName} text-foreground`}>
					{suffix}
				</Text>
			</View>
		);
	}

	return (
		<Text
			className={`${resolvedTextClassName} text-foreground ${
				centered ? "text-center" : ""
			}`}>
			IMPULSE
			{showDot ? <Text className="text-destructive">.</Text> : null}
		</Text>
	);
}

/**
 * Thin horizontal rainbow refraction bar ("Black Rainbows")
 * rendered beneath primary brand headers in Hawaii: Part II mode.
 */
export function HawaiiPrismBar({ height = 2 }: { height?: number }) {
	const colors = useThemeColors();
	if (colors.themeId !== "hawaii-part-ii") {
		return null;
	}
	return (
		<LinearGradient
			colors={HAWAII_RAINBOW_COLORS}
			start={{ x: 0, y: 0.5 }}
			end={{ x: 1, y: 0.5 }}
			style={{ height, width: "100%" }}
		/>
	);
}
