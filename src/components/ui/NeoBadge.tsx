import { Badge, type BadgeProps, cn, type ViewRef } from "panelui-native";
import React from "react";
import {
	type StyleProp,
	Text,
	type TextStyle,
	type ViewProps,
	type ViewStyle,
} from "react-native";

export type NeoBadgeVariant =
	| "default"
	| "primary"
	| "accent"
	| "outline"
	| "destructive"
	| "warning"
	| "green"
	| "magenta"
	| "cyan";
export type NeoBadgeSize = "sm" | "md";

export interface NeoBadgeProps extends Omit<ViewProps, "style"> {
	variant?: NeoBadgeVariant;
	size?: NeoBadgeSize;
	startContent?: React.ReactNode;
	endContent?: React.ReactNode;
	children?: React.ReactNode;
	className?: string;
	textClassName?: string;
	style?: StyleProp<ViewStyle>;
	textStyle?: StyleProp<TextStyle>;
}

const panelVariantMap: Record<
	NeoBadgeVariant,
	NonNullable<BadgeProps["variant"]>
> = {
	default: "secondary",
	primary: "default",
	accent: "default",
	outline: "outline",
	destructive: "destructive",
	warning: "warning",
	green: "success",
	magenta: "default",
	cyan: "info",
};

const variantContainerClasses: Record<NeoBadgeVariant, string> = {
	default: "bg-secondary border-border",
	primary: "bg-primary border-border",
	accent: "bg-accent border-border",
	outline: "bg-transparent border-border",
	destructive: "bg-destructive border-border",
	warning: "bg-neo-yellow border-border",
	green: "bg-neo-green border-border",
	magenta: "bg-neo-magenta border-border",
	cyan: "bg-neo-cyan border-border",
};

const variantTextClasses: Record<NeoBadgeVariant, string> = {
	default: "text-foreground",
	primary: "text-primary-foreground",
	accent: "text-accent-foreground",
	outline: "text-foreground",
	destructive: "text-destructive-solid-foreground",
	warning: "text-foreground",
	green: "text-foreground",
	magenta: "text-primary-foreground",
	cyan: "text-foreground",
};

const sizeContainerClasses: Record<NeoBadgeSize, string> = {
	sm: "px-1.5 py-0.5",
	md: "px-2 py-0.5",
};

const sizeTextClasses: Record<NeoBadgeSize, string> = {
	sm: "text-3xs",
	md: "text-xs",
};

export const NeoBadge = React.forwardRef(function NeoBadge(
	{
		variant = "default",
		size = "md",
		startContent,
		endContent,
		children,
		className = "",
		textClassName = "",
		style,
		textStyle,
		...rest
	}: NeoBadgeProps,
	ref: React.ForwardedRef<ViewRef>,
) {
	const containerClasses = cn(
		"flex-row items-center justify-center gap-1 rounded-none border select-none",
		/\bself-/.test(className) ? undefined : "self-start",
		variantContainerClasses[variant],
		sizeContainerClasses[size],
		className,
	);

	const textClasses = cn(
		"font-bold leading-none tracking-widest uppercase",
		variantTextClasses[variant],
		sizeTextClasses[size],
		textClassName,
	);

	const renderContent = () => {
		if (children == null) return null;

		if (React.isValidElement(children)) {
			return children;
		}

		if (Array.isArray(children)) {
			const isAllElements = children.every(
				(child) => React.isValidElement(child) || child == null,
			);
			if (isAllElements) {
				return children;
			}
		}

		return (
			<Text className={textClasses} style={textStyle}>
				{children}
			</Text>
		);
	};

	const renderAdornment = (content: React.ReactNode) => {
		if (content == null) return null;
		if (typeof content === "string" || typeof content === "number") {
			return (
				<Text className={textClasses} style={textStyle}>
					{content}
				</Text>
			);
		}
		return content;
	};

	return (
		<Badge
			ref={ref}
			variant={panelVariantMap[variant]}
			size={size}
			className={containerClasses}
			style={style}
			{...rest}>
			{renderAdornment(startContent)}
			{renderContent()}
			{renderAdornment(endContent)}
		</Badge>
	);
});

NeoBadge.displayName = "NeoBadge";
