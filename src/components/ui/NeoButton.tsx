import * as Haptics from "expo-haptics";
import { Button, type ButtonVariant, cn, type ViewRef } from "panelui-native";
import React from "react";
import {
	type GestureResponderEvent,
	Platform,
	type PressableProps,
	Text,
	type TextStyle,
} from "react-native";

import { isLightColor, useThemeColors } from "@/theme";

export type NeoButtonVariant =
	| "primary"
	| "secondary"
	| "outline"
	| "destructive"
	| "green";
export type NeoButtonSize = "sm" | "md" | "lg";

export interface NeoButtonProps extends Omit<PressableProps, "children"> {
	variant?: NeoButtonVariant;
	size?: NeoButtonSize;
	loading?: boolean;
	disabled?: boolean;
	startContent?: React.ReactNode;
	endContent?: React.ReactNode;
	children?: React.ReactNode;
	className?: string;
	textClassName?: string;
	textStyle?: TextStyle;
}

const panelVariantMap: Record<NeoButtonVariant, ButtonVariant> = {
	primary: "primary",
	secondary: "secondary",
	outline: "outline",
	destructive: "destructive",
	green: "secondary",
};

const variantContainerClasses: Record<NeoButtonVariant, string> = {
	primary: "bg-primary border-border dark:border-input",
	secondary: "bg-secondary border-border",
	outline: "bg-transparent border-border",
	destructive: "bg-destructive border-border",
	green: "bg-neo-green border-border",
};

const variantTextClasses: Record<NeoButtonVariant, string> = {
	primary: "text-primary-foreground",
	secondary: "text-foreground",
	outline: "text-foreground",
	destructive: "text-destructive-solid-foreground",
	green: "text-neo-ink",
};

const sizeContainerClasses: Record<NeoButtonSize, string> = {
	sm: "h-9 px-3 py-0 shadow-neo-sm",
	md: "h-11 px-4 py-0 shadow-neo",
	lg: "h-12 px-6 py-0 shadow-neo",
};

const sizeTextClasses: Record<NeoButtonSize, string> = {
	sm: "text-xs",
	md: "text-sm",
	lg: "text-base",
};

export const NeoButton = React.forwardRef(function NeoButton(
	{
		variant = "primary",
		size = "md",
		loading = false,
		disabled = false,
		startContent,
		endContent,
		children,
		className = "",
		textClassName = "",
		textStyle,
		onPress,
		accessibilityLabel,
		...rest
	}: NeoButtonProps,
	ref: React.ForwardedRef<ViewRef>,
) {
	const colors = useThemeColors();
	const isDisabled = disabled || loading;

	const indicatorColors: Record<NeoButtonVariant, string> = {
		primary: colors.primaryForeground,
		secondary: colors.foreground,
		outline: colors.foreground,
		destructive: colors.destructiveForeground,
		green: colors.inkOnAccent,
	};

	const primaryTrack = isLightColor(colors.primary)
		? "rgba(0, 0, 0, 0.2)"
		: "rgba(244, 244, 246, 0.28)";
	const destructiveTrack = isLightColor(colors.destructive)
		? "rgba(0, 0, 0, 0.2)"
		: "rgba(250, 250, 250, 0.3)";

	const indicatorTrackColors: Record<NeoButtonVariant, string> = {
		primary: primaryTrack,
		secondary: colors.isDark
			? "rgba(231, 231, 236, 0.25)"
			: "rgba(0, 0, 0, 0.2)",
		outline: colors.isDark
			? "rgba(231, 231, 236, 0.25)"
			: "rgba(0, 0, 0, 0.2)",
		destructive: destructiveTrack,
		green: "rgba(0, 0, 0, 0.2)",
	};

	const handlePress = (e: GestureResponderEvent) => {
		if (isDisabled) return;
		if (Platform.OS !== "web") {
			Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
				() => {},
			);
		}
		onPress?.(e);
	};

	const containerClasses = cn(
		"flex-row items-center justify-center gap-2 rounded-none border-2 select-none",
		"active:translate-x-0.5 active:translate-y-0.5 active:shadow-none",
		variantContainerClasses[variant],
		sizeContainerClasses[size],
		isDisabled ? "pointer-events-none opacity-50" : undefined,
		className,
	);

	const preserveCase =
		textClassName.includes("normal-case") ||
		textClassName.includes("lowercase");

	const textClasses = cn(
		"px-0.5 text-center font-bold tracking-wider",
		variantTextClasses[variant],
		sizeTextClasses[size],
		textClassName,
	);

	const isTextChild =
		typeof children === "string" || typeof children === "number";

	const renderedChildren =
		typeof children === "string" && !preserveCase
			? children.toUpperCase()
			: children;

	const resolvedAccessibilityLabel =
		accessibilityLabel ??
		(typeof renderedChildren === "string" ||
		typeof renderedChildren === "number"
			? String(renderedChildren)
			: undefined);

	return (
		<Button
			ref={ref}
			variant={panelVariantMap[variant]}
			size={size}
			loading={loading}
			disabled={disabled}
			pressScale={1}
			startContent={startContent}
			endContent={endContent}
			spinnerProps={{
				color: indicatorColors[variant],
				trackColor: indicatorTrackColors[variant],
			}}
			onPress={handlePress}
			accessibilityLabel={resolvedAccessibilityLabel}
			className={containerClasses}
			{...rest}>
			{isTextChild ? (
				<Text
					numberOfLines={1}
					className={textClasses}
					style={textStyle}>
					{renderedChildren}
				</Text>
			) : (
				children
			)}
		</Button>
	);
});

NeoButton.displayName = "NeoButton";
