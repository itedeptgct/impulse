import type { CSSProperties, ReactNode } from "react";
import { type StyleProp, Text, type TextStyle } from "react-native";

export interface GradientTextProps {
	children: ReactNode;
	colors: readonly [string, string, ...string[]];
	className?: string;
	style?: StyleProp<TextStyle>;
}

export function GradientText({
	children,
	colors,
	className,
	style,
}: GradientTextProps) {
	const webGradientStyle = {
		backgroundImage: `linear-gradient(90deg, ${colors.join(", ")})`,
		WebkitBackgroundClip: "text",
		backgroundClip: "text",
		WebkitTextFillColor: "transparent",
		color: "transparent",
	} as CSSProperties & TextStyle;

	return (
		<Text className={className} style={[style, webGradientStyle]}>
			{children}
		</Text>
	);
}
