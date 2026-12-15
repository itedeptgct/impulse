import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowRight, Check, RotateCcw } from "lucide-react-native";
import { cn, Progress, Separator } from "panelui-native";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";

import { NeoButton } from "@/components/ui";
import { useThemeColors } from "@/theme";

import { GUILD_LIST } from "../constants";
import type { HouseQuizResult } from "../quiz";
import type { GuildId, GuildInfo } from "../types";

export interface HouseRevealCardProps {
	guild: GuildInfo;
	result: HouseQuizResult;
	previousGuildId: GuildId | null;
	fullBleed?: boolean;
	onViewHouse: () => void;
	onOpenFeed: () => void;
	onRetake: () => void;
}

export function HouseRevealCard({
	guild,
	result,
	previousGuildId,
	fullBleed = false,
	onViewHouse,
	onOpenFeed,
	onRetake,
}: HouseRevealCardProps) {
	const colors = useThemeColors();
	const reducedMotion = Boolean(useReducedMotion());
	const { HeroIcon } = guild;

	const statusBannerText =
		previousGuildId === null
			? "ALIGNMENT GRANTED // YOU BELONG TO"
			: previousGuildId === guild.id
				? "ALIGNMENT REAFFIRMED // STILL IN"
				: "HOUSE REASSIGNED // WELCOME TO";

	const rankedHouses = [...GUILD_LIST].sort((a, b) => {
		if (a.id === guild.id) return -1;
		if (b.id === guild.id) return 1;
		return result.scores[b.id] - result.scores[a.id];
	});

	return (
		<Animated.View
			entering={reducedMotion ? undefined : FadeIn.duration(220)}
			className={
				fullBleed
					? "overflow-hidden border-b-2 border-border bg-card"
					: "overflow-hidden border-2 border-border bg-card shadow-neo"
			}>
			{/* Top Status Banner */}
			<View className="flex-row items-center justify-between gap-2 border-b-2 border-border bg-neo-green px-4 py-2.5">
				<View className="flex-row items-center gap-2">
					<Check
						size={14}
						color={colors.inkOnAccent}
						strokeWidth={3}
					/>
					<Text className="font-bold text-xs tracking-widest text-neo-ink uppercase">
						{statusBannerText}
					</Text>
				</View>
				<Text className="font-code text-2xs text-neo-ink uppercase">
					{guild.houseSymbol || guild.id}
				</Text>
			</View>

			{/* House Banner */}
			<View
				style={{ height: 224 }}
				className="relative w-full overflow-hidden bg-[#0A0A0A]">
				{guild.banner ? (
					<ExpoImage
						source={guild.banner}
						style={StyleSheet.absoluteFill}
						contentFit="cover"
					/>
				) : (
					<View className="flex-1 items-center justify-center bg-[#0A0A0A]">
						<View
							style={{ borderColor: guild.accentColor }}
							className="size-16 items-center justify-center border-2 bg-[#0A0A0A] p-2">
							{guild.logo ? (
								<ExpoImage
									source={guild.logo}
									style={{ width: 42, height: 42 }}
									contentFit="contain"
								/>
							) : (
								<HeroIcon
									size={36}
									color={guild.accentColor}
									strokeWidth={1.8}
								/>
							)}
						</View>
					</View>
				)}

				<LinearGradient
					colors={[
						"rgba(0,0,0,0.32)",
						"rgba(0,0,0,0)",
						"rgba(0,0,0,0.72)",
						"rgba(0,0,0,0.95)",
					]}
					locations={[0, 0.3, 0.72, 1]}
					style={StyleSheet.absoluteFill}
					pointerEvents="none"
				/>

				<View className="absolute inset-x-3 top-3 flex-row items-center justify-between gap-2">
					<View className="flex-row items-center gap-1.5 border border-white/30 bg-black/80 px-2 py-1">
						<Text className="font-mono text-2xs tracking-widest text-white/75 uppercase">
							{guild.houseNumber || "01"}
						</Text>
						<Text className="font-mono text-2xs text-white/40">
							/
						</Text>
						<Text className="font-bold text-2xs tracking-widest text-white uppercase">
							{guild.houseSymbol || guild.tagline}
						</Text>
					</View>

					<View className="flex-row items-center gap-1 border-2 border-border bg-neo-yellow px-2 py-0.5">
						<Text className="font-bold text-2xs tracking-widest text-neo-ink uppercase">
							SORTED
						</Text>
					</View>
				</View>

				<View className="absolute inset-x-4 bottom-3.5">
					<Text className="font-ndot-caps text-3xl leading-none tracking-wide text-white uppercase sm:text-4xl">
						{guild.name}
					</Text>
					<Text
						numberOfLines={1}
						className="mt-1.5 font-mono text-3xs tracking-widest text-white/80 uppercase">
						{guild.sector || guild.tagline}
					</Text>
				</View>
			</View>

			{/* Domain Strip */}
			<View className="flex-row items-center gap-2 border-t-2 border-border bg-surface px-4 py-2.5">
				<HeroIcon
					size={14}
					color={colors.foreground}
					strokeWidth={2.4}
				/>
				<Text
					numberOfLines={1}
					className="min-w-0 flex-1 font-bold text-2xs tracking-widest text-foreground uppercase">
					{guild.tagline}
				</Text>
			</View>

			{/* Manifesto */}
			<View className="border-t-2 border-border bg-card px-4 py-4">
				<Text className="font-mono text-sm leading-relaxed text-foreground">
					{guild.manifesto}
				</Text>
			</View>

			<Separator className="bg-border" thickness={2} />

			{/* Quiz Resonance Breakdown */}
			<View className="gap-3 bg-surface px-4 py-4">
				<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
					YOUR QUIZ SIGNAL BREAKDOWN
				</Text>

				<View className="gap-2.5">
					{rankedHouses.map((house) => {
						const score = result.scores[house.id];
						const pct = result.percentages[house.id];
						const isWinner = house.id === guild.id;
						return (
							<View key={house.id} className="gap-1.5">
								<View className="flex-row items-center justify-between gap-2">
									<View className="min-w-0 flex-1 flex-row items-center gap-2">
										<View
											className={cn(
												"border border-border px-1.5 py-0.5",
												house.badgeBgColor,
											)}>
											<Text
												className={cn(
													"font-bold text-3xs tracking-wider uppercase",
													house.badgeTextColor,
												)}>
												{house.houseSymbol}
											</Text>
										</View>
										<Text
											numberOfLines={1}
											className={cn(
												"text-xs tracking-wider uppercase",
												isWinner
													? "font-bold text-foreground"
													: "font-mono text-muted-foreground",
											)}>
											{house.name}
										</Text>
									</View>

									<Text className="font-code text-xs text-foreground tabular-nums">
										{score}/6 ({pct}%)
									</Text>
								</View>

								<Progress
									value={score}
									maxValue={6}
									size="sm"
									className="rounded-none border border-border bg-background"
									indicatorClassName={cn(
										"rounded-none",
										isWinner
											? "bg-primary"
											: "bg-muted-foreground/45",
									)}
								/>
							</View>
						);
					})}
				</View>

				{result.tieBrokenByFinalQuestion ? (
					<Text className="font-mono text-2xs leading-relaxed text-muted-foreground">
						Tie resolved by your final crunch-time instinct (Q6).
					</Text>
				) : null}
			</View>

			{/* Action Footer */}
			<View className="gap-2.5 border-t-2 border-border bg-card p-4">
				<NeoButton
					variant="green"
					size="lg"
					className="w-full"
					endContent={
						<ArrowRight
							size={16}
							color={colors.inkOnAccent}
							strokeWidth={2.5}
						/>
					}
					onPress={onOpenFeed}>
					{`OPEN ${guild.name} FEED`}
				</NeoButton>

				<View className="flex-row gap-2.5">
					<NeoButton
						variant="primary"
						size="md"
						className="flex-1"
						onPress={onViewHouse}>
						VIEW MY HOUSE
					</NeoButton>
					<NeoButton
						variant="outline"
						size="md"
						className="flex-1"
						startContent={
							<RotateCcw
								size={14}
								color={colors.foreground}
								strokeWidth={2.4}
							/>
						}
						onPress={onRetake}>
						RETAKE QUIZ
					</NeoButton>
				</View>
			</View>
		</Animated.View>
	);
}
