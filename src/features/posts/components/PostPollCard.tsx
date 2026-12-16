import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import { BarChart3, Check, Plus, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	TextInput,
	View,
} from "react-native";

import {
	addCustomPollOption,
	MAX_POLL_OPTION_LENGTH,
	MAX_TOTAL_POLL_OPTIONS,
	voteOnPoll,
} from "@/features/posts/polls-api";
import { patchPostInFeedCaches } from "@/features/posts/queries";
import type { PostPoll } from "@/features/posts/types";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export interface PostPollCardProps {
	poll: PostPoll;
	onPollUpdated?: (poll: PostPoll) => void;
	className?: string;
}

/**
 * Interactive poll card for Posts and Dispatches supporting single-choice voting
 * and optional community-submitted custom choices.
 */
export function PostPollCard({
	poll,
	onPollUpdated,
	className = "",
}: PostPollCardProps) {
	const user = useAuthStore((state) => state.user);
	const themeColors = useThemeColors();

	const [isVoting, setIsVoting] = useState(false);
	const [isAddingChoice, setIsAddingChoice] = useState(false);
	const [customLabel, setCustomLabel] = useState("");
	const [isSubmittingChoice, setIsSubmittingChoice] = useState(false);
	const [nowMs, setNowMs] = useState(() => Date.now());

	const expiresAtMs = poll.expires_at
		? new Date(poll.expires_at).getTime()
		: null;

	useEffect(() => {
		if (!expiresAtMs || Number.isNaN(expiresAtMs)) return;
		const delay = Math.max(
			0,
			Math.min(expiresAtMs - Date.now() + 100, 2_147_483_647),
		);
		const timer = setTimeout(() => setNowMs(Date.now()), delay);
		return () => clearTimeout(timer);
	}, [expiresAtMs]);

	const isExpired = Boolean(
		expiresAtMs && !Number.isNaN(expiresAtMs) && expiresAtMs <= nowMs,
	);
	const hasVoted = Boolean(poll.user_vote_option_id);
	const showResults = hasVoted || isExpired;
	const canAddCustomChoice = Boolean(
		poll.allow_custom_choices &&
		user?.id &&
		!isExpired &&
		poll.options.length < MAX_TOTAL_POLL_OPTIONS,
	);

	const applyPollUpdate = (nextPoll: PostPoll) => {
		onPollUpdated?.(nextPoll);
		patchPostInFeedCaches(poll.post_id, { poll: nextPoll });
	};

	const handleVoteOption = async (optionId: string) => {
		if (!user?.id) {
			toast.info("Sign in to vote on polls.");
			return;
		}
		if (isExpired || isVoting) return;

		triggerHaptic();
		const previousPoll = poll;
		const previousVoteId = poll.user_vote_option_id ?? null;
		const nextVoteId = previousVoteId === optionId ? null : optionId;

		const optimisticOptions = poll.options.map((opt) => {
			let count = opt.votes_count;
			if (opt.id === previousVoteId) {
				count = Math.max(0, count - 1);
			}
			if (opt.id === nextVoteId) {
				count += 1;
			}
			return { ...opt, votes_count: count };
		});

		const optimisticPoll: PostPoll = {
			...poll,
			options: optimisticOptions,
			user_vote_option_id: nextVoteId,
			total_votes: optimisticOptions.reduce(
				(sum, opt) => sum + opt.votes_count,
				0,
			),
		};

		applyPollUpdate(optimisticPoll);
		setIsVoting(true);
		try {
			const authoritative = await voteOnPoll(poll.id, optionId, user.id);
			applyPollUpdate(authoritative);
		} catch (err: unknown) {
			applyPollUpdate(previousPoll);
			toast.error(
				(err as Error).message || "Failed to submit poll vote.",
			);
		} finally {
			setIsVoting(false);
		}
	};

	const handleSubmitCustomChoice = async () => {
		if (!user?.id || isSubmittingChoice) return;
		const trimmed = customLabel.trim();
		if (!trimmed) return;

		triggerHaptic();
		setIsSubmittingChoice(true);
		try {
			const updated = await addCustomPollOption(
				poll.id,
				trimmed,
				user.id,
			);
			applyPollUpdate(updated);
			setCustomLabel("");
			setIsAddingChoice(false);
			toast.success("Choice added to poll");
		} catch (err: unknown) {
			toast.error(
				(err as Error).message || "Failed to add custom choice.",
			);
		} finally {
			setIsSubmittingChoice(false);
		}
	};

	return (
		<Pressable
			accessible={false}
			onPress={(e) => e.stopPropagation()}
			className={`border-2 border-border bg-surface ${className}`}>
			{/* Header Strip */}
			<View className="flex-row flex-wrap items-center justify-between gap-2 border-b-2 border-border bg-card px-3 py-2">
				<View className="flex-row items-center gap-1.5">
					<BarChart3
						size={13}
						color={themeColors.foreground}
						strokeWidth={2.4}
					/>
					<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
						POLL
					</Text>
					{poll.allow_custom_choices && (
						<View className="border border-border bg-neo-green px-1.5 py-0.5">
							<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
								OPEN CHOICES
							</Text>
						</View>
					)}
				</View>

				<Text className="font-mono text-2xs text-muted-foreground uppercase tabular-nums">
					{poll.total_votes}{" "}
					{poll.total_votes === 1 ? "VOTE" : "VOTES"}
					{isExpired ? " · CLOSED" : ""}
				</Text>
			</View>

			{/* Choices */}
			<View className="gap-2 p-3">
				{poll.options.map((option) => {
					const isSelected = poll.user_vote_option_id === option.id;
					const percentage =
						poll.total_votes > 0
							? Math.round(
									(option.votes_count / poll.total_votes) *
										100,
								)
							: 0;

					return (
						<Pressable
							key={option.id}
							accessibilityRole="radio"
							accessibilityState={{ checked: isSelected }}
							accessibilityLabel={`${option.label}${showResults ? `, ${percentage}% (${option.votes_count} votes)` : ""}`}
							disabled={isExpired || isVoting}
							onPress={(e) => {
								e.stopPropagation();
								void handleVoteOption(option.id);
							}}
							className={`relative overflow-hidden border-2 bg-card px-3 py-2.5 ${
								isSelected
									? "border-border"
									: "border-border/75 hover:border-border active:bg-secondary"
							}`}>
							{showResults && percentage > 0 && (
								<View
									style={{ width: `${percentage}%` }}
									className={`absolute inset-y-0 left-0 ${
										isSelected
											? "bg-neo-green/35"
											: "bg-secondary"
									}`}
								/>
							)}

							<View className="relative flex-row items-center justify-between gap-2.5">
								<View className="min-w-0 flex-1 flex-row items-center gap-2">
									<View
										className={`size-4 shrink-0 items-center justify-center border border-border ${
											isSelected
												? "bg-neo-green"
												: "bg-surface"
										}`}>
										{isSelected && (
											<Check
												size={11}
												color={themeColors.inkOnAccent}
												strokeWidth={3}
											/>
										)}
									</View>
									<Text className="min-w-0 flex-1 font-mono font-semibold text-xs text-foreground">
										{option.label}
									</Text>
									{option.is_custom && (
										<View className="border border-border/50 bg-surface px-1 py-0.5">
											<Text className="font-mono text-3xs tracking-wider text-muted-foreground uppercase">
												CUSTOM
											</Text>
										</View>
									)}
								</View>

								{showResults && (
									<Text className="shrink-0 font-bold text-2xs text-foreground tabular-nums">
										{percentage}% ({option.votes_count})
									</Text>
								)}
							</View>
						</Pressable>
					);
				})}

				{canAddCustomChoice &&
					(isAddingChoice ? (
						<View className="mt-1 flex-row items-center gap-2">
							<TextInput
								value={customLabel}
								onChangeText={setCustomLabel}
								maxLength={MAX_POLL_OPTION_LENGTH}
								editable={!isSubmittingChoice}
								autoFocus
								returnKeyType="done"
								onSubmitEditing={() =>
									void handleSubmitCustomChoice()
								}
								placeholder="ADD YOUR CHOICE..."
								placeholderTextColor={themeColors.placeholder}
								className="h-9 min-w-0 flex-1 border-2 border-border bg-card px-2.5 font-mono text-xs text-foreground"
							/>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Submit custom choice"
								disabled={
									isSubmittingChoice || !customLabel.trim()
								}
								onPress={(e) => {
									e.stopPropagation();
									void handleSubmitCustomChoice();
								}}
								className={`h-9 items-center justify-center border-2 border-border bg-neo-green px-3 shadow-neo-xs active:translate-x-px active:translate-y-px ${
									isSubmittingChoice || !customLabel.trim()
										? "opacity-50"
										: ""
								}`}>
								{isSubmittingChoice ? (
									<ActivityIndicator
										size="small"
										color={themeColors.inkOnAccent}
									/>
								) : (
									<Text className="font-bold text-2xs tracking-wider text-neo-ink uppercase">
										ADD
									</Text>
								)}
							</Pressable>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Cancel custom choice"
								disabled={isSubmittingChoice}
								onPress={(e) => {
									e.stopPropagation();
									setIsAddingChoice(false);
									setCustomLabel("");
								}}
								className="h-9 w-9 items-center justify-center border-2 border-border bg-card active:bg-secondary">
								<X
									size={14}
									color={themeColors.foreground}
									strokeWidth={2.5}
								/>
							</Pressable>
						</View>
					) : (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Add custom poll choice"
							onPress={(e) => {
								e.stopPropagation();
								triggerHaptic();
								setIsAddingChoice(true);
							}}
							className="mt-0.5 flex-row items-center justify-center gap-1.5 border border-dashed border-border bg-card py-2 active:bg-neo-green">
							<Plus
								size={12}
								color={themeColors.foreground}
								strokeWidth={2.5}
							/>
							<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
								ADD CUSTOM CHOICE
							</Text>
						</Pressable>
					))}
			</View>
		</Pressable>
	);
}
