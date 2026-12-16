import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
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
	return (
		<MaskedView
			maskElement={
				<Text className={className} style={style}>
					{children}
				</Text>
			}>
			<LinearGradient
				colors={colors}
				start={{ x: 0, y: 0.5 }}
				end={{ x: 1, y: 0.5 }}>
				<Text className={className} style={[style, { opacity: 0 }]}>
					{children}
				</Text>
			</LinearGradient>
		</MaskedView>
	);
}
