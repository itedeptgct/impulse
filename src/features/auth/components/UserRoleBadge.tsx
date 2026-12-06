import {
	Award,
	Building2,
	CheckCircle2,
	GraduationCap,
	Shield,
	ShieldCheck,
} from "lucide-react-native";
import React from "react";
import {
	type StyleProp,
	type TextStyle,
	View,
	type ViewStyle,
} from "react-native";

import {
	NeoBadge,
	type NeoBadgeSize,
	type NeoBadgeVariant,
} from "@/components/ui";
import type { AccountType, UserRole } from "@/features/auth/types";
import {
	getDisplayBadges,
	type UserBadgeInfo,
} from "@/features/auth/utils/badges";
import type { GuildId } from "@/features/guilds/types";

export interface UserRoleBadgeProps {
	badge?: UserBadgeInfo | null;
	role?: UserRole | (string & {}) | null;
	accountType?: AccountType | (string & {}) | null;
	isVerified?: boolean | null;
	guild?: GuildId | (string & {}) | null;
	size?: NeoBadgeSize;
	variant?: NeoBadgeVariant;
	className?: string;
	textClassName?: string;
	style?: StyleProp<ViewStyle>;
	textStyle?: StyleProp<TextStyle>;
	showIcon?: boolean;
	iconColor?: string;
}

const renderBadgeIcon = (
	iconName: UserBadgeInfo["iconName"],
	size: number,
	color: string,
) => {
	switch (iconName) {
		case "ShieldCheck":
			return <ShieldCheck size={size} color={color} strokeWidth={2.5} />;
		case "Shield":
			return <Shield size={size} color={color} strokeWidth={2.5} />;
		case "Award":
			return <Award size={size} color={color} strokeWidth={2.5} />;
		case "GraduationCap":
			return (
				<GraduationCap size={size} color={color} strokeWidth={2.5} />
			);
		case "CheckCircle2":
			return <CheckCircle2 size={size} color={color} strokeWidth={2.5} />;
		case "Building2":
			return <Building2 size={size} color={color} strokeWidth={2.5} />;
		default:
			return null;
	}
};

export const UserRoleBadge = React.memo(function UserRoleBadge({
	badge,
	role,
	accountType,
	isVerified,
	guild,
	size = "sm",
	variant,
	className = "",
	textClassName = "",
	style,
	textStyle,
	showIcon = true,
	iconColor,
}: UserRoleBadgeProps) {
	const resolvedBadges = badge
		? [badge]
		: getDisplayBadges({
				role,
				accountType,
				isVerified,
				guild,
			});

	if (resolvedBadges.length === 0) {
		return null;
	}

	const iconSize = size === "md" ? 12 : 10;

	const renderPill = (
		item: UserBadgeInfo,
		extraClassName?: string,
		extraStyle?: StyleProp<ViewStyle>,
	) => {
		const resolvedIconColor = iconColor ?? item.colorHex;
		const resolvedVariant = variant ?? item.variant;
		const startIcon = showIcon
			? renderBadgeIcon(item.iconName, iconSize, resolvedIconColor)
			: null;
		const combinedContainerClass = [
			"border-2 border-border shadow-neo-xs",
			/\bself-/.test(extraClassName ?? "") ? "" : "self-center",
			extraClassName,
		]
			.filter(Boolean)
			.join(" ");

		return (
			<NeoBadge
				key={item.id}
				variant={resolvedVariant}
				size={size}
				className={combinedContainerClass}
				textClassName={textClassName}
				style={extraStyle}
				textStyle={textStyle}
				startContent={startIcon}>
				{item.label}
			</NeoBadge>
		);
	};

	if (resolvedBadges.length === 1) {
		return renderPill(resolvedBadges[0], className, style);
	}

	const wrapperClass = [
		"max-w-full shrink-0 flex-row flex-wrap items-center gap-1.5",
		/\bself-/.test(className) ? "" : "self-center",
		className,
	]
		.filter(Boolean)
		.join(" ");

	return (
		<View className={wrapperClass} style={style}>
			{resolvedBadges.map((item) => renderPill(item, "self-center"))}
		</View>
	);
});

UserRoleBadge.displayName = "UserRoleBadge";
