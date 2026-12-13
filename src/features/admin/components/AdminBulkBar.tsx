import { CheckSquare } from "lucide-react-native";
import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { NeoButton } from "@/components/ui";
import { useThemeColors } from "@/theme";

export interface AdminBulkBarProps {
	title?: string;
	summaryText: string;
	selectedCount: number;
	selectableCount: number;
	isBusy?: boolean;
	onSelectAll: () => void;
	onClear: () => void;
	actions: ReactNode;
}

/**
 * Shared neo-brutalist yellow bulk action bar for admin moderation and queues.
 */
export function AdminBulkBar({
	title = "BULK TRIAGE MODE",
	summaryText,
	selectedCount,
	selectableCount,
	isBusy = false,
	onSelectAll,
	onClear,
	actions,
}: AdminBulkBarProps) {
	const colors = useThemeColors();
	const allSelected = selectableCount > 0 && selectedCount >= selectableCount;

	return (
		<View className="bg-card shadow-neo-sm">
			<View className="gap-3 overflow-hidden border-2 border-border bg-neo-yellow/20 p-3">
				<View className="flex-row flex-wrap items-center justify-between gap-2">
					<View className="flex-row items-center gap-1.5">
						<CheckSquare
							size={15}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
						<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
							{title}
						</Text>
					</View>
					<Text className="font-mono text-xs text-foreground uppercase tabular-nums">
						{summaryText}
					</Text>
				</View>

				<View className="flex-row flex-wrap items-center gap-2">
					<NeoButton
						size="sm"
						variant="outline"
						disabled={
							selectableCount === 0 || allSelected || isBusy
						}
						onPress={onSelectAll}>
						SELECT ALL
					</NeoButton>

					<NeoButton
						size="sm"
						variant="outline"
						disabled={selectedCount === 0 || isBusy}
						onPress={onClear}>
						CLEAR
					</NeoButton>

					{actions}
				</View>
			</View>
		</View>
	);
}
