import { Check, Minus } from "lucide-react-native";
import { Text, View } from "react-native";

import { useThemeColors } from "@/theme";

import {
	checkPasswordRequirements,
	type PasswordRequirements,
} from "../utils/password-rules";

interface PasswordRequirementsListProps {
	password: string;
}

interface RequirementItemProps {
	satisfied: boolean;
	label: string;
}

function RequirementItem({ satisfied, label }: RequirementItemProps) {
	const colors = useThemeColors();
	return (
		<View className="flex-row items-center gap-2 py-0.5">
			<View
				className={`size-4 shrink-0 items-center justify-center border border-border ${
					satisfied ? "bg-neo-green" : "bg-surface"
				}`}>
				{satisfied ? (
					<Check
						size={11}
						color={colors.inkOnAccent}
						strokeWidth={3}
					/>
				) : (
					<Minus
						size={10}
						color={colors.mutedForeground}
						strokeWidth={2.5}
					/>
				)}
			</View>
			<Text
				numberOfLines={1}
				className={`flex-1 text-xs ${
					satisfied
						? "font-bold text-foreground"
						: "font-mono text-muted-foreground"
				}`}>
				{label}
			</Text>
		</View>
	);
}

export function PasswordRequirementsList({
	password,
}: PasswordRequirementsListProps) {
	const reqs: PasswordRequirements = checkPasswordRequirements(password);
	const items = [
		{ satisfied: reqs.hasMinLength, label: "8+ characters" },
		{ satisfied: reqs.hasLetter, label: "Letter (a-z)" },
		{ satisfied: reqs.hasNumber, label: "Number (0-9)" },
		{ satisfied: reqs.hasSpecial, label: "Symbol (!@#$)" },
	];
	const metCount = items.filter((i) => i.satisfied).length;

	return (
		<View className="border-2 border-border bg-card p-3 shadow-neo-xs">
			<View className="mb-2 flex-row items-center justify-between">
				<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
					PASSWORD STRENGTH
				</Text>
				<Text
					className={`font-bold text-2xs uppercase tabular-nums ${
						metCount === 4
							? "text-neo-green-dark"
							: "text-foreground"
					}`}>
					{metCount}/4 MET
				</Text>
			</View>

			<View className="mb-2.5 flex-row gap-1">
				{items.map((item, index) => (
					<View
						key={item.label}
						className={`h-1.5 flex-1 border border-border ${
							index < metCount ? "bg-neo-green" : "bg-surface"
						}`}
					/>
				))}
			</View>

			<View className="flex-row flex-wrap">
				{items.map((item) => (
					<View key={item.label} className="w-1/2 pr-2">
						<RequirementItem
							satisfied={item.satisfied}
							label={item.label}
						/>
					</View>
				))}
			</View>
		</View>
	);
}
