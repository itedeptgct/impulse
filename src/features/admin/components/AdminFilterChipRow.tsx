import * as Haptics from "expo-haptics";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";

export interface AdminFilterOption<T extends string> {
	key: T;
	label: string;
}

export interface AdminFilterChipRowProps<T extends string> {
	label: string;
	options: readonly AdminFilterOption<T>[];
	value: T;
	onSelect: (value: T) => void;
	isFirst?: boolean;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function AdminFilterChipRow<T extends string>({
	label,
	options,
	value,
	onSelect,
	isFirst = false,
}: AdminFilterChipRowProps<T>) {
	return (
		<View
			className={`flex-row items-center gap-2 px-3 py-2 ${
				isFirst ? "" : "border-t-2 border-border"
			}`}>
			<Text className="w-20 shrink-0 font-bold text-3xs tracking-wider text-muted-foreground uppercase">
				{label}
			</Text>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={{ gap: 6 }}
				className="flex-1">
				{options.map((opt) => {
					const isActive = value === opt.key;
					return (
						<Pressable
							key={opt.key}
							onPress={() => {
								triggerHaptic();
								onSelect(opt.key);
							}}
							accessibilityRole="button"
							accessibilityState={{ selected: isActive }}
							className={`border-2 border-border px-2.5 py-1 ${
								isActive
									? "bg-primary"
									: "bg-card active:bg-secondary"
							}`}>
							<Text
								className={`font-bold text-2xs tracking-wider uppercase ${
									isActive
										? "text-primary-foreground"
										: "text-foreground"
								}`}>
								{opt.label}
							</Text>
						</Pressable>
					);
				})}
			</ScrollView>
		</View>
	);
}
