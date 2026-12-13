import { WifiOff } from "lucide-react-native";
import { Alert, cn, EmptyState } from "panelui-native";
import React from "react";
import { View } from "react-native";

import { useThemeColors } from "@/theme";

import { NeoButton } from "./NeoButton";

export interface NetworkErrorCardProps {
	title?: string;
	message?: string;
	onRetry: () => void;
	isRetrying?: boolean;
	className?: string;
	compact?: boolean;
}

export const DEFAULT_NETWORK_ERROR_TITLE = "CONNECTION ERROR";
export const DEFAULT_NETWORK_ERROR_MESSAGE =
	"Unable to reach the server. Check your connection and try again.";

export function NetworkErrorCard({
	title = DEFAULT_NETWORK_ERROR_TITLE,
	message = DEFAULT_NETWORK_ERROR_MESSAGE,
	onRetry,
	isRetrying = false,
	className = "",
	compact = false,
}: NetworkErrorCardProps) {
	const colors = useThemeColors();
	const normalizedTitle = title.toUpperCase();

	if (compact) {
		return (
			<Alert
				className={cn(
					"flex-row items-center justify-between gap-2.5 rounded-none border-2 border-border bg-card p-3 shadow-neo-sm",
					className,
				)}>
				<View className="size-8 shrink-0 items-center justify-center border-2 border-border bg-secondary shadow-neo-xs">
					<WifiOff
						size={16}
						color={colors.foreground}
						strokeWidth={2.5}
					/>
				</View>
				<Alert.Content className="mr-1 min-w-0 flex-1 gap-0">
					<Alert.Title
						className="font-bold text-xs text-foreground uppercase"
						numberOfLines={1}>
						{normalizedTitle}
					</Alert.Title>
					<Alert.Description
						className="font-mono text-2xs text-foreground/70"
						numberOfLines={1}>
						{message}
					</Alert.Description>
				</Alert.Content>
				<NeoButton
					variant="primary"
					size="sm"
					loading={isRetrying}
					disabled={isRetrying}
					onPress={onRetry}
					accessibilityLabel="Retry connection">
					RETRY
				</NeoButton>
			</Alert>
		);
	}

	return (
		<EmptyState
			variant="card"
			size="sm"
			accessibilityRole="alert"
			className={cn(
				"gap-0 rounded-none border-2 border-border bg-surface p-6 shadow-neo",
				className,
			)}>
			<EmptyState.Header className="gap-0">
				<EmptyState.Media className="mb-3.5">
					<View className="size-12 items-center justify-center border-2 border-border bg-secondary shadow-neo-xs">
						<WifiOff
							size={22}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					</View>
				</EmptyState.Media>
				<EmptyState.Title className="mb-2 text-center font-display text-base tracking-tight text-foreground uppercase">
					{normalizedTitle}
				</EmptyState.Title>
				<EmptyState.Description className="mb-4 text-center font-mono text-xs leading-relaxed text-foreground/70">
					{message}
				</EmptyState.Description>
			</EmptyState.Header>
			<EmptyState.Content>
				<NeoButton
					variant="primary"
					size="sm"
					loading={isRetrying}
					disabled={isRetrying}
					onPress={onRetry}
					accessibilityLabel="Retry connection">
					RETRY
				</NeoButton>
			</EmptyState.Content>
		</EmptyState>
	);
}
