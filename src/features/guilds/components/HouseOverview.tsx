import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
	ArrowRight,
	Check,
	Clock,
	Lock,
	LogOut,
	RotateCcw,
	Sparkles,
} from "lucide-react-native";
import { Alert, cn, Skeleton } from "panelui-native";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { NeoButton, NeoCard } from "@/components/ui";

import type { GuildMetricsCounts } from "../api";
import { GUILD_LIST } from "../constants";
import type { GuildInfo } from "../types";

interface StatusAlertsProps {
	isSwitchLocked: boolean;
	isPending: boolean;
	verificationIdLabel: string;
}

function HouseStatusAlerts({
	isSwitchLocked,
	isPending,
	verificationIdLabel,
}: StatusAlertsProps) {
	return (
		<>
			{isSwitchLocked ? (
				<Alert
					variant="destructive"
					className="mt-3.5 rounded-none border-2 border-border bg-destructive/10 shadow-neo-xs">
					<Alert.Indicator>
						<Lock size={16} color="#ff2a00" strokeWidth={2.2} />
					</Alert.Indicator>
					<Alert.Content>
						<Alert.Title className="font-bold text-xs tracking-wider text-destructive uppercase">
							HOUSE MOD STATUS ACTIVE - ALIGNMENT LOCKED
						</Alert.Title>
						<Alert.Description className="font-mono text-2xs text-foreground/85 uppercase">
							House affiliation is locked while serving as House
							Moderator.
						</Alert.Description>
					</Alert.Content>
				</Alert>
			) : null}

			{isPending ? (
				<Alert
					variant="default"
					className="mt-3.5 rounded-none border-2 border-border bg-neo-yellow/25 shadow-neo-xs">
					<Alert.Indicator>
						<Clock size={16} color="#000000" strokeWidth={2.2} />
					</Alert.Indicator>
					<Alert.Content>
						<Alert.Title className="font-bold text-xs tracking-wider text-foreground uppercase">
							VERIFICATION PENDING
						</Alert.Title>
						<Alert.Description className="font-mono text-2xs text-foreground/85 uppercase">
							House quiz is locked while your{" "}
							{verificationIdLabel} is pending administrative
							review.
						</Alert.Description>
					</Alert.Content>
				</Alert>
			) : null}
		</>
	);
}

export interface CurrentHouseViewProps {
	guild: GuildInfo;
	metrics: GuildMetricsCounts | null;
	isLoadingMetrics: boolean;
	isSwitchLocked: boolean;
	isPending: boolean;
	verificationIdLabel: string;
	isDesktopWeb: boolean;
	showDesktopNav: boolean;
	isLeaving: boolean;
	onOpenFeed: () => void;
	onStartRetake: () => void;
	onLeaveHouse: () => void;
}

export function CurrentHouseView({
	guild,
	metrics,
	isLoadingMetrics,
	isSwitchLocked,
	isPending,
	verificationIdLabel,
	isDesktopWeb,
	showDesktopNav,
	isLeaving,
	onOpenFeed,
	onStartRetake,
	onLeaveHouse,
}: CurrentHouseViewProps) {
	const { HeroIcon } = guild;
	const isAlignmentLocked = isPending || isSwitchLocked;

	const heroCard = (
		<View className="overflow-hidden border-2 border-border bg-card shadow-neo">
			{/* House Banner */}
			<View
				style={{ height: isDesktopWeb ? 256 : 208 }}
				className="relative w-full overflow-hidden bg-primary">
				{guild.banner ? (
					<ExpoImage
						source={guild.banner}
						style={StyleSheet.absoluteFill}
						contentFit="cover"
					/>
				) : (
					<View className="flex-1 items-center justify-center bg-primary">
						<View
							style={{ borderColor: guild.accentColor }}
							className="size-16 items-center justify-center border-2 bg-primary p-2">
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

					<View className="flex-row items-center gap-1 border-2 border-border bg-neo-green px-2 py-0.5">
						<Check size={11} color="#000000" strokeWidth={3} />
						<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
							ALIGNED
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

			{/* Tagline Strip */}
			<View className="flex-row items-center gap-2 border-t-2 border-border bg-surface px-4 py-2.5">
				<HeroIcon size={14} color="#000000" strokeWidth={2.4} />
				<Text
					numberOfLines={1}
					className="min-w-0 flex-1 font-bold text-2xs tracking-widest text-foreground uppercase">
					{guild.tagline}
				</Text>
			</View>

			{/* Manifesto */}
			<View className="border-t-2 border-border bg-card px-4 py-4">
				<Text className="font-sans text-sm leading-relaxed text-foreground">
					{guild.manifesto}
				</Text>
			</View>

			{/* Telemetry Strip */}
			<View className="flex-row border-t-2 border-border bg-surface">
				<View className="flex-1 border-r-2 border-border px-4 py-3">
					<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
						MEMBERS
					</Text>
					{isLoadingMetrics ? (
						<Skeleton className="mt-1.5 h-7 w-16 rounded-none" />
					) : (
						<Text className="mt-1 font-display text-2xl leading-none text-foreground tabular-nums">
							{metrics ? metrics.users.toLocaleString() : "—"}
						</Text>
					)}
				</View>

				<View className="flex-1 px-4 py-3">
					<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
						POSTS
					</Text>
					{isLoadingMetrics ? (
						<Skeleton className="mt-1.5 h-7 w-16 rounded-none" />
					) : (
						<Text className="mt-1 font-display text-2xl leading-none text-foreground tabular-nums">
							{metrics ? metrics.posts.toLocaleString() : "—"}
						</Text>
					)}
				</View>
			</View>

			{/* Primary Feed CTA Footer */}
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Open ${guild.name} feed`}
				onPress={onOpenFeed}
				className="min-h-13 cursor-pointer flex-row items-center justify-between border-t-2 border-border bg-neo-green px-4 py-3.5 hover:opacity-90 active:opacity-85">
				<Text className="font-bold text-xs tracking-widest text-foreground uppercase">
					{`OPEN ${guild.name} FEED`}
				</Text>
				<ArrowRight size={16} color="#000000" strokeWidth={2.5} />
			</Pressable>
		</View>
	);

	const dossierCard = (
		<NeoCard className="overflow-hidden p-0">
			<View className="gap-3 border-1 border-border bg-surface p-4">
				<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
					Think your instincts lean somewhere else? Retake the
					6-question House Quiz anytime to auto-sort into a new match.
				</Text>

				<NeoButton
					variant="outline"
					size="lg"
					className="w-full"
					disabled={isAlignmentLocked}
					startContent={
						isAlignmentLocked ? (
							<Lock
								size={15}
								color={isSwitchLocked ? "#ff2a00" : "#000000"}
								strokeWidth={2.4}
							/>
						) : (
							<RotateCcw
								size={15}
								color="#000000"
								strokeWidth={2.4}
							/>
						)
					}
					onPress={onStartRetake}>
					{isPending
						? "LOCKED // VERIFICATION PENDING"
						: isSwitchLocked
							? "LOCKED // HOUSE MOD ALIGNMENT"
							: "RETAKE HOUSE QUIZ"}
				</NeoButton>
			</View>

			<View className="gap-3 border-t-2 border-border bg-surface p-4">
				<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
					Want to go unaligned? Leaving removes your House badge and
					house-only feed access until you take the quiz again.
				</Text>

				<NeoButton
					variant="destructive"
					size="lg"
					className="w-full"
					disabled={isAlignmentLocked || isLeaving}
					loading={isLeaving}
					startContent={
						isAlignmentLocked ? (
							<Lock size={15} color="#faf9f5" strokeWidth={2.4} />
						) : (
							<LogOut
								size={15}
								color="#faf9f5"
								strokeWidth={2.4}
							/>
						)
					}
					onPress={onLeaveHouse}>
					LEAVE HOUSE
				</NeoButton>
			</View>
		</NeoCard>
	);

	return (
		<View className={showDesktopNav ? "pt-1" : "pt-2"}>
			<View className="mb-5">
				<Text className="mb-2 font-ndot-caps text-3xl leading-none tracking-tight text-foreground uppercase sm:text-4xl">
					YOUR HOUSE
				</Text>
				<Text className="max-w-xl font-mono text-xs leading-relaxed tracking-wide text-foreground/75 uppercase">
					ALIGNED OPERATOR DOSSIER · HOUSE-ENCRYPTED ACCESS ACTIVE.
				</Text>

				<HouseStatusAlerts
					isSwitchLocked={isSwitchLocked}
					isPending={isPending}
					verificationIdLabel={verificationIdLabel}
				/>
			</View>

			<View className="gap-5">
				{heroCard}
				{dossierCard}
			</View>
		</View>
	);
}

export interface UnalignedHouseViewProps {
	isSwitchLocked: boolean;
	isPending: boolean;
	verificationIdLabel: string;
	showDesktopNav: boolean;
	onStartQuiz: () => void;
}

export function UnalignedHouseView({
	isSwitchLocked,
	isPending,
	verificationIdLabel,
	showDesktopNav,
	onStartQuiz,
}: UnalignedHouseViewProps) {
	const isQuizLocked = isPending || isSwitchLocked;

	return (
		<View className={showDesktopNav ? "pt-1" : "pt-2"}>
			<View className="mb-5">
				<Text className="mb-2 font-ndot-caps text-3xl leading-none tracking-tight text-foreground uppercase sm:text-4xl">
					JOIN A HOUSE
				</Text>
				<Text className="max-w-xl font-mono text-xs leading-relaxed tracking-wide text-foreground/75 uppercase">
					ANSWER 6 QUESTIONS. GET AUTO-SORTED INTO YOUR ITE HOUSE.
				</Text>

				<HouseStatusAlerts
					isSwitchLocked={isSwitchLocked}
					isPending={isPending}
					verificationIdLabel={verificationIdLabel}
				/>
			</View>

			<View className="overflow-hidden border-2 border-border bg-card shadow-neo">
				{/* Inverted Top Protocol Bar */}
				<View className="flex-row items-center justify-between gap-2 border-b-2 border-border bg-primary px-4 py-3">
					<View className="flex-row items-center gap-2">
						<Sparkles size={14} color="#00FF66" strokeWidth={2.4} />
						<Text className="font-bold text-2xs tracking-widest text-primary-foreground uppercase">
							HOUSE SORTING PROTOCOL
						</Text>
					</View>
					<Text className="font-code text-2xs text-neo-green uppercase">
						06 QUESTIONS
					</Text>
				</View>

				<View className="gap-5 p-5 sm:p-6">
					<View className="gap-2.5">
						<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase sm:text-4xl">
							DISCOVER YOUR HOUSE
						</Text>
						<Text className="font-sans text-sm leading-relaxed text-foreground/85">
							Every Impulse operator belongs to one of three
							Houses. Take the quick 6-question scenario quiz and
							we&apos;ll automatically match you to the House that
							fits your craft. You can retake the quiz anytime.
						</Text>
					</View>

					{/* Three Houses Crest Preview Strip (non-interactive) */}
					<View className="flex-col gap-2.5 sm:flex-row">
						{GUILD_LIST.map((house) => {
							const { HeroIcon } = house;
							const iconColor =
								house.id === "octagram" ? "#FAF9F5" : "#000000";
							return (
								<View
									key={house.id}
									className="flex-1 flex-row items-center gap-3 border-2 border-border bg-surface p-3 sm:flex-col sm:items-start sm:gap-2.5">
									<View
										className={cn(
											"size-10 shrink-0 items-center justify-center border-2 border-border",
											house.badgeBgColor,
										)}>
										<HeroIcon
											size={18}
											color={iconColor}
											strokeWidth={2.3}
										/>
									</View>
									<View className="min-w-0 flex-1 sm:w-full sm:flex-none">
										<Text
											numberOfLines={1}
											className="font-bold text-xs tracking-wider text-foreground uppercase">
											{house.houseSymbol} · {house.name}
										</Text>
										<Text
											numberOfLines={1}
											className="mt-0.5 font-mono text-3xs tracking-wider text-muted-foreground uppercase">
											{house.tagline}
										</Text>
									</View>
								</View>
							);
						})}
					</View>

					{/* Spec Strip */}
					<View className="flex-row border-2 border-border bg-surface">
						<View className="flex-1 border-r-2 border-border px-3 py-2.5">
							<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
								FORMAT
							</Text>
							<Text className="mt-0.5 font-bold text-xs tracking-wider text-foreground uppercase">
								06 QUESTIONS
							</Text>
						</View>
						<View className="flex-1 border-r-2 border-border px-3 py-2.5">
							<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
								SELECTION
							</Text>
							<Text className="mt-0.5 font-bold text-xs tracking-wider text-foreground uppercase">
								AUTO-ASSIGNED
							</Text>
						</View>
						<View className="flex-1 px-3 py-2.5">
							<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
								POLICY
							</Text>
							<Text className="mt-0.5 font-bold text-xs tracking-wider text-foreground uppercase">
								RETAKABLE
							</Text>
						</View>
					</View>
				</View>

				{/* Footer CTA */}
				<View className="border-t-2 border-border bg-surface p-4 sm:p-5">
					<NeoButton
						variant="green"
						size="lg"
						className="w-full"
						disabled={isQuizLocked}
						endContent={
							isQuizLocked ? (
								<Lock
									size={16}
									color={
										isSwitchLocked ? "#ff2a00" : "#000000"
									}
									strokeWidth={2.5}
								/>
							) : (
								<ArrowRight
									size={16}
									color="#000000"
									strokeWidth={2.5}
								/>
							)
						}
						onPress={onStartQuiz}>
						{isPending
							? "LOCKED // VERIFICATION PENDING"
							: isSwitchLocked
								? "LOCKED // HOUSE MOD ALIGNMENT"
								: "START 6-QUESTION QUIZ"}
					</NeoButton>
				</View>
			</View>
		</View>
	);
}
