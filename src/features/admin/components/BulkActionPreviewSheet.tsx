import { AlertTriangle } from "lucide-react-native";
import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { MobileSheet, NeoBadge, NeoButton } from "@/components/ui";
import { useThemeColors } from "@/theme";

import type { BulkPreviewItem } from "../types";

export interface BulkActionPreviewSheetProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	actionLabel: string;
	description: string;
	items: BulkPreviewItem[];
	confirmLabel: string;
	confirmVariant?: "primary" | "destructive" | "outline";
	isBusy?: boolean;
	extraContent?: ReactNode;
	onConfirm: () => void;
}

export function BulkActionPreviewSheet({
	open,
	onOpenChange,
	title,
	actionLabel,
	description,
	items,
	confirmLabel,
	confirmVariant = "primary",
	isBusy = false,
	extraContent,
	onConfirm,
}: BulkActionPreviewSheetProps) {
	const colors = useThemeColors();
	const previewItems = items.slice(0, 12);
	const remainingCount = Math.max(0, items.length - previewItems.length);

	return (
		<MobileSheet
			open={open}
			onOpenChange={(next) => {
				if (!isBusy) onOpenChange(next);
			}}
			size="half"
			title={title}>
			<MobileSheet.Body contentContainerStyle={{ paddingBottom: 24 }}>
				<View className="gap-4">
					<View className="flex-row items-start gap-2.5 border-2 border-border bg-neo-yellow/20 p-3">
						<AlertTriangle
							size={16}
							color={
								confirmVariant === "destructive"
									? colors.destructive
									: colors.foreground
							}
							strokeWidth={2.4}
							className="mt-0.5 shrink-0"
						/>
						<View className="min-w-0 flex-1">
							<View className="flex-row items-center gap-2">
								<NeoBadge
									size="sm"
									variant={
										confirmVariant === "destructive"
											? "destructive"
											: "warning"
									}>
									{actionLabel}
								</NeoBadge>
								<Text className="font-bold font-mono text-xs text-foreground uppercase tabular-nums">
									{items.length} SELECTED
								</Text>
							</View>
							<Text className="mt-1.5 font-mono text-xs leading-relaxed text-muted-foreground">
								{description}
							</Text>
						</View>
					</View>

					{extraContent}

					<View className="border-2 border-border bg-surface">
						<View className="border-b-2 border-border bg-card px-3 py-2">
							<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
								AFFECTED ITEMS PREVIEW ({items.length})
							</Text>
						</View>
						{previewItems.map((item, idx) => (
							<View
								key={item.id}
								className={`flex-row items-center justify-between gap-2 px-3 py-2.5 ${
									idx < previewItems.length - 1
										? "border-b border-border/30"
										: ""
								}`}>
								<View className="min-w-0 flex-1">
									<Text
										numberOfLines={1}
										className="font-bold text-xs text-foreground">
										{item.title}
									</Text>
									{item.subtitle ? (
										<Text
											numberOfLines={1}
											className="mt-0.5 font-mono text-2xs text-muted-foreground">
											{item.subtitle}
										</Text>
									) : null}
								</View>
								{item.badge ? (
									<NeoBadge size="sm" variant="outline">
										{item.badge}
									</NeoBadge>
								) : null}
							</View>
						))}
						{remainingCount > 0 ? (
							<View className="border-t border-border/30 px-3 py-2">
								<Text className="font-mono text-2xs text-muted-foreground uppercase">
									+ {remainingCount} more item
									{remainingCount === 1 ? "" : "s"}
								</Text>
							</View>
						) : null}
					</View>

					<View className="flex-row gap-2.5 pt-1">
						<NeoButton
							variant="outline"
							size="md"
							className="flex-1"
							disabled={isBusy}
							onPress={() => onOpenChange(false)}>
							CANCEL
						</NeoButton>
						<NeoButton
							variant={confirmVariant}
							size="md"
							className="flex-1"
							loading={isBusy}
							disabled={isBusy || items.length === 0}
							onPress={onConfirm}>
							{confirmLabel}
						</NeoButton>
					</View>
				</View>
			</MobileSheet.Body>
		</MobileSheet>
	);
}
