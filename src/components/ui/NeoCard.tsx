import * as Haptics from "expo-haptics";
import { AnimatedPressable, Card, cn, type ViewRef } from "panelui-native";
import React from "react";
import {
	type GestureResponderEvent,
	Platform,
	type PressableProps,
	type StyleProp,
	type ViewProps,
	type ViewStyle,
} from "react-native";

export type NeoCardVariant = "default" | "raised" | "accent";

export interface NeoCardProps extends Omit<ViewProps, "style"> {
	variant?: NeoCardVariant;
	onPress?: PressableProps["onPress"];
	disabled?: boolean;
	children?: React.ReactNode;
	className?: string;
	style?: StyleProp<ViewStyle>;
	pressableProps?: Omit<
		PressableProps,
		"onPress" | "disabled" | "children" | "className" | "style"
	>;
}

export interface NeoCardHeaderProps extends ViewProps {
	className?: string;
	children?: React.ReactNode;
}

export function NeoCardHeader({
	className = "",
	children,
	...props
}: NeoCardHeaderProps) {
	return (
		<Card.Header
			className={cn(
				"mb-3 flex-row items-center justify-between border-b border-border p-0 pb-2",
				className,
			)}
			{...props}>
			{children}
		</Card.Header>
	);
}

const variantClasses: Record<NeoCardVariant, string> = {
	default: "bg-card border-border",
	raised: "bg-secondary border-border",
	accent: "bg-card border-border",
};

interface NeoCardComponent extends React.ForwardRefExoticComponent<
	NeoCardProps & React.RefAttributes<ViewRef>
> {
	Header: typeof NeoCardHeader;
}

export const NeoCard = React.forwardRef(function NeoCard(
	{
		variant = "default",
		onPress,
		disabled = false,
		children,
		className = "",
		style,
		pressableProps,
		...rest
	}: NeoCardProps,
	ref: React.ForwardedRef<ViewRef>,
) {
	const baseClasses = cn(
		"rounded-none border-2 border-border p-4 shadow-neo",
		variantClasses[variant],
		className,
	);

	if (onPress) {
		const handlePress = (e: GestureResponderEvent) => {
			if (disabled) return;
			if (Platform.OS !== "web") {
				Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
					() => {},
				);
			}
			onPress(e);
		};

		const interactiveClasses = cn(
			baseClasses,
			"select-none active:translate-x-0.5 active:translate-y-0.5 active:shadow-none",
			disabled ? "pointer-events-none opacity-50" : undefined,
		);

		return (
			<AnimatedPressable
				ref={ref}
				disabled={disabled}
				pressScale={1}
				onPress={handlePress}
				className={interactiveClasses}
				style={style}
				accessibilityRole="button"
				accessibilityState={{ disabled }}
				{...pressableProps}
				{...rest}>
				{children}
			</AnimatedPressable>
		);
	}

	return (
		<Card ref={ref} className={baseClasses} style={style} {...rest}>
			{children}
		</Card>
	);
}) as unknown as NeoCardComponent;

NeoCard.Header = NeoCardHeader;
NeoCard.displayName = "NeoCard";
