import * as Haptics from "expo-haptics";
import { ArrowLeft, ArrowRight, Sparkles, X } from "lucide-react-native";
import { cn, RadioGroup } from "panelui-native";
import { useCallback, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";

import { NeoButton } from "@/components/ui";
import { useThemeColors } from "@/theme";

import {
	HOUSE_QUIZ_QUESTIONS,
	type HouseQuizResult,
	scoreHouseQuiz,
} from "../quiz";
import type { GuildInfo } from "../types";

export interface HouseQuizFlowProps {
	isRetake: boolean;
	currentGuild: GuildInfo | null;
	isSubmitting: boolean;
	fullBleed?: boolean;
	onCancel: () => void;
	onComplete: (result: HouseQuizResult) => void;
}

const OPTION_KEYS = ["A", "B", "C"] as const;

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function HouseQuizFlow({
	isRetake,
	currentGuild,
	isSubmitting,
	fullBleed = false,
	onCancel,
	onComplete,
}: HouseQuizFlowProps) {
	const colors = useThemeColors();
	const reducedMotion = Boolean(useReducedMotion());
	const [currentIndex, setCurrentIndex] = useState(0);
	const [answers, setAnswers] = useState<Record<string, string>>({});
	const [showError, setShowError] = useState(false);

	const total = HOUSE_QUIZ_QUESTIONS.length;
	const currentQuestion = HOUSE_QUIZ_QUESTIONS[currentIndex];
	const selectedValue = currentQuestion
		? answers[currentQuestion.name]
		: undefined;
	const isFirst = currentIndex === 0;
	const isLast = currentIndex === total - 1;
	const isUnanswered = !selectedValue;

	const handleSelectOption = useCallback(
		(value: string) => {
			if (!currentQuestion || isSubmitting) return;
			triggerHaptic();
			setAnswers((prev) => ({
				...prev,
				[currentQuestion.name]: value,
			}));
			setShowError(false);
		},
		[currentQuestion, isSubmitting],
	);

	const handleBack = useCallback(() => {
		if (isFirst || isSubmitting) return;
		triggerHaptic();
		setShowError(false);
		setCurrentIndex((prev) => Math.max(0, prev - 1));
	}, [isFirst, isSubmitting]);

	const handleNext = useCallback(() => {
		if (isSubmitting) return;
		if (isUnanswered) {
			triggerHaptic();
			setShowError(true);
			return;
		}
		triggerHaptic();
		setShowError(false);
		setCurrentIndex((prev) => Math.min(total - 1, prev + 1));
	}, [isSubmitting, isUnanswered, total]);

	const handleSubmit = useCallback(() => {
		if (isSubmitting) return;
		if (isUnanswered) {
			triggerHaptic();
			setShowError(true);
			return;
		}
		triggerHaptic();
		onComplete(scoreHouseQuiz(answers));
	}, [answers, isSubmitting, isUnanswered, onComplete]);

	if (!currentQuestion) return null;

	const stepNumber = currentIndex + 1;
	const progressLabel = `Question ${stepNumber} of ${total}`;

	return (
		<View
			className={
				fullBleed
					? "overflow-hidden border-b-2 border-border bg-card"
					: "overflow-hidden border-2 border-border bg-card shadow-neo"
			}>
			{/* Top Header */}
			<View className="flex-row items-center justify-between gap-3 border-b-2 border-border bg-surface px-4 py-3">
				<View className="min-w-0 flex-1">
					<View className="flex-row items-center gap-2">
						<Sparkles
							size={14}
							color={colors.green}
							strokeWidth={2.4}
						/>
						<Text
							numberOfLines={1}
							className="font-ndot-caps text-sm tracking-wider text-foreground uppercase">
							{isRetake
								? "RETAKE ALIGNMENT QUIZ"
								: "HOUSE ALIGNMENT QUIZ"}
						</Text>
					</View>
					{currentGuild ? (
						<Text
							numberOfLines={1}
							className="mt-1 font-mono text-3xs tracking-widest text-muted-foreground uppercase">
							CURRENT: {currentGuild.houseSymbol} ·{" "}
							{currentGuild.name}
						</Text>
					) : null}
				</View>

				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Exit house quiz"
					onPress={() => {
						triggerHaptic();
						onCancel();
					}}
					disabled={isSubmitting}
					className={cn(
						"cursor-pointer flex-row items-center gap-1.5 border-2 border-border bg-card px-2.5 py-1.5 shadow-neo-xs active:translate-x-px active:translate-y-px",
						isSubmitting && "opacity-50",
					)}>
					<X size={13} color={colors.foreground} strokeWidth={2.6} />
					<Text className="font-bold text-3xs tracking-widest text-foreground uppercase">
						EXIT
					</Text>
				</Pressable>
			</View>

			{/* Progress Strip */}
			<View
				accessibilityRole="progressbar"
				accessibilityLabel="House alignment quiz progress"
				accessibilityValue={{
					min: 1,
					max: total,
					now: stepNumber,
					text: progressLabel,
				}}
				className="gap-2 border-b-2 border-border bg-surface px-4 py-3">
				<View className="flex-row items-center justify-between">
					<Text className="font-bold text-2xs tracking-widest text-foreground uppercase tabular-nums">
						QUESTION {String(stepNumber).padStart(2, "0")} /{" "}
						{String(total).padStart(2, "0")}
					</Text>
					<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
						SELECT ONE OPTION
					</Text>
				</View>

				<View className="flex-row gap-1.5">
					{HOUSE_QUIZ_QUESTIONS.map((question, index) => {
						const isCompleted = index < currentIndex;
						const isActive = index === currentIndex;
						return (
							<View
								key={question.name}
								className={cn(
									"h-2 flex-1 border border-border",
									isCompleted
										? "bg-primary"
										: isActive
											? "bg-neo-yellow"
											: "bg-surface",
								)}
							/>
						);
					})}
				</View>
			</View>

			{/* Active Question */}
			<Animated.View
				key={currentQuestion.name}
				entering={reducedMotion ? undefined : FadeIn.duration(160)}
				className="gap-4 px-4 py-5 sm:px-5">
				<View className="gap-2">
					<Text className="font-display text-2xl leading-tight tracking-tight text-foreground uppercase sm:text-3xl">
						{currentQuestion.prompt}
					</Text>
					<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
						{currentQuestion.hint}
					</Text>
				</View>

				<RadioGroup
					value={selectedValue}
					onValueChange={handleSelectOption}
					variant="card"
					disabled={isSubmitting}
					className="gap-2.5">
					{currentQuestion.options.map((option, optionIdx) => {
						const isSelected = selectedValue === option.value;
						const shortcut = OPTION_KEYS[optionIdx] ?? "A";
						return (
							<RadioGroup.Item
								key={option.value}
								value={option.value}
								hideIndicator
								className={cn(
									"cursor-pointer rounded-none border-2 p-3.5",
									isSelected
										? "border-border bg-neo-yellow shadow-neo-sm"
										: showError && !selectedValue
											? "border-destructive bg-surface shadow-neo-xs"
											: "border-border bg-surface shadow-neo-xs hover:bg-secondary",
								)}>
								<View className="flex-row items-start gap-3">
									<View
										className={cn(
											"mt-0.5 size-5 shrink-0 items-center justify-center border-2",
											isSelected
												? "border-neo-ink bg-surface"
												: "border-border bg-background",
										)}>
										{isSelected ? (
											<View className="size-2.5 bg-neo-ink" />
										) : null}
									</View>

									<View className="min-w-0 flex-1 gap-1">
										<Text
											className={cn(
												"font-bold text-sm leading-snug tracking-wide uppercase",
												isSelected
													? "text-neo-ink"
													: "text-foreground",
											)}>
											{option.title}
										</Text>
										<Text
											className={cn(
												"font-mono text-xs leading-relaxed",
												isSelected
													? "text-neo-ink/80"
													: "text-muted-foreground",
											)}>
											{option.subtitle}
										</Text>
									</View>

									<View
										className={cn(
											"mt-0.5 h-5 min-w-5 shrink-0 items-center justify-center border px-1",
											isSelected
												? "border-neo-ink bg-neo-ink"
												: "border-border bg-card",
										)}>
										<Text
											className={cn(
												"font-code text-3xs tabular-nums",
												isSelected
													? "text-white"
													: "text-foreground",
											)}>
											{shortcut}
										</Text>
									</View>
								</View>
							</RadioGroup.Item>
						);
					})}
				</RadioGroup>

				{showError ? (
					<View
						accessibilityRole="alert"
						accessibilityLiveRegion="polite">
						<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
							SELECT AN ANSWER TO CONTINUE.
						</Text>
					</View>
				) : null}
			</Animated.View>

			{/* Action Footer */}
			<View className="flex-row items-center justify-between gap-3 border-t-2 border-border bg-surface px-4 py-3.5">
				{!isFirst ? (
					<NeoButton
						variant="outline"
						size="md"
						disabled={isSubmitting}
						startContent={
							<ArrowLeft
								size={15}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						}
						onPress={handleBack}>
						BACK
					</NeoButton>
				) : (
					<View />
				)}

				{isLast ? (
					<NeoButton
						variant="green"
						size="md"
						loading={isSubmitting}
						disabled={isSubmitting}
						className={cn(
							isUnanswered && !isSubmitting && "opacity-60",
						)}
						endContent={
							!isSubmitting ? (
								<Sparkles
									size={15}
									color={colors.inkOnAccent}
									strokeWidth={2.5}
								/>
							) : undefined
						}
						onPress={handleSubmit}>
						{isSubmitting ? "SORTING..." : "REVEAL MY HOUSE"}
					</NeoButton>
				) : (
					<NeoButton
						variant="primary"
						size="md"
						className={cn(isUnanswered && "opacity-60")}
						endContent={
							<ArrowRight
								size={15}
								color={colors.primaryForeground}
								strokeWidth={2.5}
							/>
						}
						onPress={handleNext}>
						NEXT
					</NeoButton>
				)}
			</View>
		</View>
	);
}
