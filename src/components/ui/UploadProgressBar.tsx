import { Text, View } from "react-native";

export interface UploadProgressBarProps {
	progress: number;
	label?: string;
	variant?: "banner" | "overlay";
	className?: string;
}

export function UploadProgressBar({
	progress,
	label = "UPLOADING MEDIA",
	variant = "banner",
	className,
}: UploadProgressBarProps) {
	const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);

	if (variant === "overlay") {
		return (
			<View
				className={`border-t border-white/25 bg-black/80 px-2.5 py-2 ${className ?? ""}`}>
				<View className="mb-1 flex-row items-center justify-between gap-2">
					<Text className="font-mono text-3xs tracking-wider text-white uppercase">
						UPLOADING
					</Text>
					<Text className="font-bold text-3xs text-white tabular-nums">
						{pct}%
					</Text>
				</View>
				<View className="h-1.5 w-full overflow-hidden bg-white/20">
					<View
						style={{ width: `${pct}%` }}
						className="h-full bg-neo-green"
					/>
				</View>
			</View>
		);
	}

	return (
		<View
			className={`border-b-2 border-border bg-surface px-4 py-2.5 ${className ?? ""}`}>
			<View className="mb-1.5 flex-row items-center justify-between gap-2">
				<Text className="font-mono text-2xs tracking-wider text-foreground uppercase">
					{label}
				</Text>
				<Text className="font-bold text-2xs text-foreground tabular-nums">
					{pct}%
				</Text>
			</View>
			<View className="h-2 w-full overflow-hidden border border-border bg-card">
				<View
					style={{ width: `${pct}%` }}
					className="h-full bg-neo-green"
				/>
			</View>
		</View>
	);
}
