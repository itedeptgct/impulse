import * as Haptics from "expo-haptics";
import { BarChart3, Plus, Users, X } from "lucide-react-native";
import {
	Platform,
	Pressable,
	Switch,
	Text,
	TextInput,
	View,
} from "react-native";

import {
	MAX_POLL_OPTION_LENGTH,
	MAX_POLL_OPTIONS,
} from "@/features/posts/polls-api";
import { useThemeColors } from "@/theme";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export interface PollComposerSectionProps {
	enabled: boolean;
	onToggleEnabled: (next: boolean) => void;
	options: string[];
	onChangeOptions: (next: string[]) => void;
	allowCustomChoices: boolean;
	onToggleAllowCustomChoices: (next: boolean) => void;
	disabled?: boolean;
	fullBleed?: boolean;
}

/**
 * Collapsible poll builder shared by PostComposerModal and DispatchComposerModal.
 */
export function PollComposerSection({
	enabled,
	onToggleEnabled,
	options,
	onChangeOptions,
	allowCustomChoices,
	onToggleAllowCustomChoices,
	disabled = false,
	fullBleed = false,
}: PollComposerSectionProps) {
	const themeColors = useThemeColors();

	const handleOptionChange = (index: number, value: string) => {
		const next = [...options];
		next[index] = value;
		onChangeOptions(next);
	};

	const handleAddOption = () => {
		if (disabled || options.length >= MAX_POLL_OPTIONS) return;
		triggerHaptic();
		onChangeOptions([...options, ""]);
	};

	const handleRemoveOption = (index: number) => {
		if (disabled || options.length <= 2) return;
		triggerHaptic();
		onChangeOptions(options.filter((_, i) => i !== index));
	};

	return (
		<View className={fullBleed ? "bg-card" : "bg-card shadow-neo-sm"}>
			<View
				className={`overflow-hidden bg-card ${
					fullBleed
						? "border-b-2 border-border"
						: "border-2 border-border"
				}`}>
				<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-4 py-2">
					<View className="flex-row items-center gap-2">
						<BarChart3
							size={13}
							color={themeColors.foreground}
							strokeWidth={2.4}
						/>
						<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
							POLL{" "}
							{enabled
								? `(${options.length}/${MAX_POLL_OPTIONS})`
								: "(OPTIONAL)"}
						</Text>
					</View>

					<Pressable
						accessibilityRole="button"
						accessibilityLabel={
							enabled ? "Remove poll" : "Add poll"
						}
						disabled={disabled}
						onPress={() => {
							triggerHaptic();
							onToggleEnabled(!enabled);
						}}
						className={`border border-border px-2.5 py-1 shadow-neo-xs active:translate-x-px active:translate-y-px ${
							enabled ? "bg-destructive/10" : "bg-neo-green"
						} ${disabled ? "opacity-50" : ""}`}>
						<Text
							className={`font-bold text-3xs tracking-widest uppercase ${
								enabled ? "text-destructive" : "text-neo-ink"
							}`}>
							{enabled ? "[ REMOVE ]" : "[ ADD POLL ]"}
						</Text>
					</Pressable>
				</View>

				{enabled && (
					<View
						className={`gap-2.5 bg-card ${
							fullBleed ? "px-4 py-3.5" : "p-3.5"
						}`}>
						{options.map((opt, idx) => (
							<View
								key={idx}
								className="flex-row items-center gap-2">
								<View className="h-10 w-8 items-center justify-center border-2 border-border bg-surface">
									<Text className="font-bold font-mono text-2xs text-muted-foreground tabular-nums">
										{String(idx + 1).padStart(2, "0")}
									</Text>
								</View>
								<TextInput
									value={opt}
									onChangeText={(text) =>
										handleOptionChange(idx, text)
									}
									maxLength={MAX_POLL_OPTION_LENGTH}
									editable={!disabled}
									placeholder={`CHOICE ${idx + 1}...`}
									placeholderTextColor={
										themeColors.placeholder
									}
									className="h-10 min-w-0 flex-1 border-2 border-border bg-surface px-3 font-mono text-xs text-foreground"
								/>
								{options.length > 2 && (
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={`Remove choice ${idx + 1}`}
										disabled={disabled}
										onPress={() => handleRemoveOption(idx)}
										hitSlop={6}
										className="h-10 w-10 items-center justify-center border-2 border-border bg-surface active:bg-destructive/15">
										<X
											size={14}
											color={themeColors.destructive}
											strokeWidth={2.5}
										/>
									</Pressable>
								)}
							</View>
						))}

						{options.length < MAX_POLL_OPTIONS && (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Add poll choice"
								disabled={disabled}
								onPress={handleAddOption}
								className="flex-row items-center justify-center gap-1.5 border border-dashed border-border bg-surface py-2 active:bg-neo-green">
								<Plus
									size={13}
									color={themeColors.foreground}
									strokeWidth={2.5}
								/>
								<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
									ADD CHOICE
								</Text>
							</Pressable>
						)}

						<View className="mt-1 flex-row items-center justify-between gap-3 border-2 border-border bg-surface px-3 py-2.5">
							<View className="min-w-0 flex-1 flex-row items-start gap-2">
								<Users
									size={14}
									color={themeColors.foreground}
									strokeWidth={2.3}
									style={{ marginTop: 2 }}
								/>
								<View className="min-w-0 flex-1">
									<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
										ALLOW CUSTOM CHOICES
									</Text>
									<Text className="mt-0.5 font-mono text-3xs leading-snug text-muted-foreground">
										Everyone can add their own choices to
										this poll.
									</Text>
								</View>
							</View>
							<Switch
								value={allowCustomChoices}
								disabled={disabled}
								onValueChange={(val) => {
									triggerHaptic();
									onToggleAllowCustomChoices(val);
								}}
								trackColor={{
									false: themeColors.switchTrackOff,
									true: themeColors.green,
								}}
								thumbColor={themeColors.switchThumb}
								accessibilityLabel="Allow everyone to add custom choices"
							/>
						</View>
					</View>
				)}
			</View>
		</View>
	);
}
