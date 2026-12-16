import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
	ArrowRight,
	Check,
	ChevronRight,
	Clock,
	Lock,
	LogOut,
	RotateCcw,
	Sparkles,
} from "lucide-react-native";
import { Alert, Skeleton } from "panelui-native";
import {
	ActivityIndicator,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";

import { NeoButton } from "@/components/ui";
import { useThemeColors } from "@/theme";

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
	className = "",
}: StatusAlertsProps & { className?: string }) {
	const colors = useThemeColors();

	if (!isSwitchLocked && !isPending) return null;

	return (
		<View className={`gap-2.5 ${className}`}>
			{isSwitchLocked ? (
				<Alert
					variant="destructive"
					className="rounded-none border-2 border-border bg-destructive/10 shadow-neo-xs">
					<Alert.Indicator>
						<Lock
							size={16}
							color={colors.destructive}
							strokeWidth={2.2}
						/>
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
					className="rounded-none border-2 border-border bg-neo-yellow/25 shadow-neo-xs">
					<Alert.Indicator>
						<Clock
							size={16}
							color={colors.foreground}
							strokeWidth={2.2}
						/>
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
		</View>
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
	fullBleed?: boolean;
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
	fullBleed = false,
	isLeaving,
	onOpenFeed,
	onStartRetake,
	onLeaveHouse,
}: CurrentHouseViewProps) {
	const colors = useThemeColors();
	const { HeroIcon } = guild;
	const isAlignmentLocked = isPending || isSwitchLocked;

	const heroCard = (
		<View
			className={
				fullBleed
					? "overflow-hidden border-b-2 border-border bg-card"
					: "overflow-hidden border-2 border-border bg-card shadow-neo"
			}>
			{/* House Banner */}
			<View
				style={{ height: isDesktopWeb ? 240 : 216 }}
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
						"rgba(0,0,0,0.36)",
						"rgba(0,0,0,0.08)",
						"rgba(0,0,0,0.78)",
						"rgba(0,0,0,0.96)",
					]}
					locations={[0, 0.3, 0.68, 1]}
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
						<Check
							size={11}
							color={colors.inkOnAccent}
							strokeWidth={3}
						/>
						<Text className="font-bold text-2xs tracking-widest text-neo-ink uppercase">
							ALIGNED
						</Text>
					</View>
				</View>

				<View className="absolute inset-x-4 bottom-3">
					<Text className="font-ndot-caps text-3xl leading-none tracking-wide text-white uppercase sm:text-4xl">
						{guild.name}
					</Text>
					<View className="mt-1.5 flex-row items-center gap-1.5">
						<HeroIcon size={12} color="#FFFFFF" strokeWidth={2.2} />
						<Text
							numberOfLines={1}
							className="min-w-0 flex-1 font-mono text-2xs tracking-widest text-white/85 uppercase">
							{guild.tagline}
						</Text>
					</View>
				</View>
			</View>

			{/* Telemetry Strip */}
			<View className="flex-row border-t-2 border-border bg-surface">
				<View className="flex-1 border-r-2 border-border px-4 py-2.5">
					<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
						MEMBERS
					</Text>
					{isLoadingMetrics ? (
						<Skeleton className="mt-1 h-6 w-16 rounded-none" />
					) : (
						<Text className="mt-0.5 font-display text-xl leading-none text-foreground tabular-nums sm:text-2xl">
							{metrics ? metrics.users.toLocaleString() : "—"}
						</Text>
					)}
				</View>

				<View className="flex-1 px-4 py-2.5">
					<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
						POSTS
					</Text>
					{isLoadingMetrics ? (
						<Skeleton className="mt-1 h-6 w-16 rounded-none" />
					) : (
						<Text className="mt-0.5 font-display text-xl leading-none text-foreground tabular-nums sm:text-2xl">
							{metrics ? metrics.posts.toLocaleString() : "—"}
						</Text>
					)}
				</View>
			</View>

			{/* Sector & Access Strip */}
			<View className="flex-row border-t-2 border-border bg-surface">
				<View className="min-w-0 flex-[1.3] border-r-2 border-border px-4 py-2.5">
					<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
						SECTOR
					</Text>
					<Text
						numberOfLines={1}
						className="mt-1 font-bold text-2xs tracking-wider text-foreground uppercase">
						{guild.sector || guild.tagline}
					</Text>
				</View>

				<View className="min-w-0 flex-1 px-4 py-2.5">
					<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
						ACCESS
					</Text>
					<Text
						numberOfLines={1}
						className="mt-1 font-bold text-2xs tracking-wider text-foreground uppercase">
						FEED &amp; DISPATCHES
					</Text>
				</View>
			</View>

			{/* Manifesto */}
			<View className="border-t-2 border-border bg-card px-4 py-3.5">
				<Text className="font-mono text-xs leading-relaxed text-foreground sm:text-sm">
					{guild.manifesto}
				</Text>
			</View>

			{/* Primary Feed CTA Footer */}
			{fullBleed ? (
				<View className="border-t-2 border-border bg-surface px-4 py-3.5">
					<NeoButton
						variant="green"
						size="lg"
						className="w-full"
						accessibilityLabel={`Open ${guild.name} feed`}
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
				</View>
			) : (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`Open ${guild.name} feed`}
					onPress={onOpenFeed}
					className="min-h-13 cursor-pointer flex-row items-center justify-between border-t-2 border-border bg-neo-green px-4 py-3.5 hover:opacity-90 active:opacity-85">
					<Text className="font-bold text-xs tracking-widest text-neo-ink uppercase">
						{`OPEN ${guild.name} FEED`}
					</Text>
					<ArrowRight
						size={16}
						color={colors.inkOnAccent}
						strokeWidth={2.5}
					/>
				</Pressable>
			)}
		</View>
	);

	const controlsContent = (
		<>
			<View className="border-b-2 border-border bg-surface px-4 py-2">
				<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
					MANAGE ALIGNMENT
				</Text>
			</View>

			<View className="bg-card">
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Retake house quiz"
					accessibilityState={{ disabled: isAlignmentLocked }}
					disabled={isAlignmentLocked}
					onPress={onStartRetake}
					className={`min-h-13 flex-row items-center justify-between gap-3 px-4 py-3 ${
						isAlignmentLocked
							? "opacity-50"
							: "cursor-pointer active:bg-surface"
					}`}>
					<View className="min-w-0 flex-1 flex-row items-center gap-3">
						<View className="size-8 shrink-0 items-center justify-center border border-border bg-surface">
							{isAlignmentLocked ? (
								<Lock
									size={15}
									color={
										isSwitchLocked
											? colors.destructive
											: colors.foreground
									}
									strokeWidth={2.3}
								/>
							) : (
								<RotateCcw
									size={15}
									color={colors.foreground}
									strokeWidth={2.3}
								/>
							)}
						</View>
						<View className="min-w-0 flex-1">
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								{isPending
									? "LOCKED // PENDING"
									: isSwitchLocked
										? "LOCKED // MOD"
										: "RETAKE HOUSE QUIZ"}
							</Text>
							<Text
								numberOfLines={1}
								className="mt-0.5 font-mono text-2xs text-muted-foreground">
								6 questions · re-sort anytime
							</Text>
						</View>
					</View>
					<ChevronRight
						size={16}
						color={colors.mutedForeground}
						strokeWidth={2.2}
					/>
				</Pressable>

				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Leave house"
					accessibilityState={{
						disabled: isAlignmentLocked || isLeaving,
					}}
					disabled={isAlignmentLocked || isLeaving}
					onPress={onLeaveHouse}
					className={`min-h-13 flex-row items-center justify-between gap-3 border-t border-border/60 px-4 py-3 ${
						isAlignmentLocked || isLeaving
							? "opacity-50"
							: "cursor-pointer active:bg-destructive/10"
					}`}>
					<View className="min-w-0 flex-1 flex-row items-center gap-3">
						<View className="size-8 shrink-0 items-center justify-center border border-destructive/40 bg-destructive/10">
							{isAlignmentLocked ? (
								<Lock
									size={15}
									color={colors.destructive}
									strokeWidth={2.3}
								/>
							) : (
								<LogOut
									size={15}
									color={colors.destructive}
									strokeWidth={2.3}
								/>
							)}
						</View>
						<View className="min-w-0 flex-1">
							<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
								LEAVE HOUSE
							</Text>
							<Text
								numberOfLines={1}
								className="mt-0.5 font-mono text-2xs text-muted-foreground">
								Return to unaligned access
							</Text>
						</View>
					</View>
					{isLeaving ? (
						<ActivityIndicator
							size="small"
							color={colors.destructive}
						/>
					) : (
						<ChevronRight
							size={16}
							color={colors.destructive}
							strokeWidth={2.2}
						/>
					)}
				</Pressable>
			</View>
		</>
	);

	const housesReferenceContent = (
		<>
			<View className="border-b-2 border-border bg-surface px-4 py-2">
				<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
					THE THREE HOUSES
				</Text>
			</View>

			<View className="bg-card">
				{GUILD_LIST.map((house, idx) => {
					const isCurrent = house.id === guild.id;
					return (
						<View
							key={house.id}
							className={`flex-row items-center justify-between gap-3 px-4 py-3 ${
								idx > 0 ? "border-t border-border/60" : ""
							}`}>
							<View className="min-w-0 flex-1 flex-row items-center gap-3">
								<View
									className={`min-w-12 items-center justify-center border border-border px-2 py-1 ${house.badgeBgColor}`}>
									<Text
										className={`font-bold text-3xs tracking-widest uppercase ${house.badgeTextColor}`}>
										{house.houseSymbol || house.houseNumber}
									</Text>
								</View>
								<View className="min-w-0 flex-1">
									<Text
										numberOfLines={1}
										className="font-bold text-xs tracking-wider text-foreground uppercase">
										{house.name}
									</Text>
									<Text
										numberOfLines={1}
										className="mt-0.5 font-mono text-2xs text-muted-foreground">
										{house.tagline}
									</Text>
								</View>
							</View>

							{isCurrent ? (
								<View className="shrink-0 border border-border bg-neo-green px-2 py-0.5">
									<Text className="font-bold text-3xs tracking-widest text-neo-ink uppercase">
										ACTIVE
									</Text>
								</View>
							) : (
								<Text className="shrink-0 font-mono text-2xs text-muted-foreground tabular-nums">
									{house.houseNumber || `0${idx + 1}`}
								</Text>
							)}
						</View>
					);
				})}
			</View>
		</>
	);

	const housesReferenceCard = fullBleed ? (
		<View className="overflow-hidden border-b-2 border-border bg-surface">
			{housesReferenceContent}
		</View>
	) : (
		<View className="overflow-hidden border-2 border-border bg-card shadow-neo">
			{housesReferenceContent}
		</View>
	);

	const dossierCard = fullBleed ? (
		<View className="mt-auto overflow-hidden border-b-2 border-border bg-surface">
			{controlsContent}
		</View>
	) : (
		<View className="overflow-hidden border-2 border-border bg-card shadow-neo">
			{controlsContent}
		</View>
	);

	return (
		<View
			className={fullBleed ? "flex-1" : showDesktopNav ? "pt-1" : "pt-2"}>
			{fullBleed ? (
				<HouseStatusAlerts
					isSwitchLocked={isSwitchLocked}
					isPending={isPending}
					verificationIdLabel={verificationIdLabel}
					className="border-b-2 border-border bg-background px-4 py-3"
				/>
			) : (
				<View className="mb-5">
					<Text className="mb-2 font-ndot-caps text-3xl leading-none tracking-tight text-foreground uppercase sm:text-4xl">
						YOUR HOUSE
					</Text>
					<Text className="max-w-xl font-mono text-xs leading-relaxed tracking-wide text-muted-foreground uppercase">
						ALIGNED USER DOSSIER · HOUSE-ENCRYPTED ACCESS ACTIVE.
					</Text>

					<HouseStatusAlerts
						isSwitchLocked={isSwitchLocked}
						isPending={isPending}
						verificationIdLabel={verificationIdLabel}
						className="mt-3.5"
					/>
				</View>
			)}

			<View className={fullBleed ? "flex-1" : "gap-5"}>
				{heroCard}
				{housesReferenceCard}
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
	fullBleed?: boolean;
	onStartQuiz: () => void;
}

export function UnalignedHouseView({
	isSwitchLocked,
	isPending,
	verificationIdLabel,
	showDesktopNav,
	fullBleed = false,
	onStartQuiz,
}: UnalignedHouseViewProps) {
	const colors = useThemeColors();
	const isQuizLocked = isPending || isSwitchLocked;

	return (
		<View
			className={fullBleed ? "flex-1" : showDesktopNav ? "pt-1" : "pt-2"}>
			{fullBleed ? (
				<HouseStatusAlerts
					isSwitchLocked={isSwitchLocked}
					isPending={isPending}
					verificationIdLabel={verificationIdLabel}
					className="border-b-2 border-border bg-background px-4 py-3"
				/>
			) : (
				<View className="mb-5">
					<Text className="mb-2 font-ndot-caps text-3xl leading-none tracking-tight text-foreground uppercase sm:text-4xl">
						JOIN A HOUSE
					</Text>
					<Text className="max-w-xl font-mono text-xs leading-relaxed tracking-wide text-muted-foreground uppercase">
						ANSWER 6 QUESTIONS. GET AUTO-SORTED INTO YOUR ITE HOUSE.
					</Text>

					<HouseStatusAlerts
						isSwitchLocked={isSwitchLocked}
						isPending={isPending}
						verificationIdLabel={verificationIdLabel}
						className="mt-3.5"
					/>
				</View>
			)}

			{fullBleed ? (
				<View className="flex-1 overflow-hidden border-b-2 border-border bg-card">
					<View className="gap-2.5 px-4 pt-5 pb-4">
						<View className="flex-row items-center gap-1.5 self-start border border-border bg-surface px-2 py-1">
							<Sparkles
								size={12}
								color={colors.green}
								strokeWidth={2.4}
							/>
							<Text className="font-bold text-3xs tracking-widest text-foreground uppercase">
								HOUSE SORTING · 06 QUESTIONS
							</Text>
						</View>

						<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
							DISCOVER YOUR HOUSE
						</Text>
						<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
							Take a quick 6-question scenario quiz to match with
							one of the three ITE Houses. Retake anytime.
						</Text>
					</View>

					{/* Three Houses Vertical Preview Stack */}
					<View className="gap-3 px-4 pb-4">
						{GUILD_LIST.map((house, idx) => (
							<View
								key={house.id}
								className="relative h-32 w-full overflow-hidden border-2 border-border bg-[#0A0A0A]">
								{house.banner ? (
									<ExpoImage
										source={house.banner}
										style={StyleSheet.absoluteFill}
										contentFit="cover"
									/>
								) : null}
								<LinearGradient
									colors={[
										"rgba(0,0,0,0.34)",
										"rgba(0,0,0,0.1)",
										"rgba(0,0,0,0.78)",
										"rgba(0,0,0,0.95)",
									]}
									locations={[0, 0.35, 0.7, 1]}
									style={StyleSheet.absoluteFill}
									pointerEvents="none"
								/>

								<View className="absolute top-2.5 left-3 flex-row items-center gap-1.5 border border-white/30 bg-black/80 px-2 py-0.5">
									<Text className="font-mono text-3xs tracking-widest text-white/75 uppercase">
										{house.houseNumber || `0${idx + 1}`}
									</Text>
									<Text className="font-mono text-3xs text-white/40">
										/
									</Text>
									<Text className="font-bold text-3xs tracking-widest text-white uppercase">
										{house.houseSymbol}
									</Text>
								</View>

								<View className="absolute inset-x-3 bottom-2.5">
									<Text
										numberOfLines={1}
										className="font-ndot-caps text-xl leading-none tracking-wide text-white uppercase">
										{house.name}
									</Text>
									<View className="mt-1 flex-row items-center justify-between gap-2">
										<Text
											numberOfLines={1}
											className="min-w-0 flex-1 font-mono text-3xs tracking-wider text-white/85 uppercase">
											{house.tagline}
										</Text>
										{house.sector ? (
											<Text
												numberOfLines={1}
												className="shrink-0 font-mono text-3xs tracking-wider text-white/60 uppercase">
												{house.sector}
											</Text>
										) : null}
									</View>
								</View>
							</View>
						))}
					</View>

					<View className="mt-auto border-t-2 border-border bg-surface p-4">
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
											isSwitchLocked
												? colors.destructive
												: colors.foreground
										}
										strokeWidth={2.5}
									/>
								) : (
									<ArrowRight
										size={16}
										color={colors.inkOnAccent}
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
			) : (
				<View className="overflow-hidden border-2 border-border bg-card shadow-neo">
					{/* Protocol Header Strip */}
					<View className="flex-row items-center justify-between gap-2 border-b-2 border-border bg-surface px-4 py-3">
						<View className="flex-row items-center gap-2">
							<Sparkles
								size={14}
								color={colors.green}
								strokeWidth={2.4}
							/>
							<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
								HOUSE SORTING PROTOCOL
							</Text>
						</View>
						<View className="border border-border bg-card px-2 py-0.5">
							<Text className="font-code text-2xs text-foreground uppercase">
								06 QUESTIONS
							</Text>
						</View>
					</View>

					<View className="gap-5 p-5 sm:p-6">
						<View className="gap-2.5">
							<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase sm:text-4xl">
								DISCOVER YOUR HOUSE
							</Text>
							<Text className="font-mono text-sm leading-relaxed text-muted-foreground">
								Every Impulse user belongs to one of three
								Houses. Take the quick 6-question scenario quiz
								and we&apos;ll automatically match you to the
								House that fits your craft. You can retake the
								quiz anytime.
							</Text>
						</View>

						{/* Three Houses Banner Preview Strip (non-interactive) */}
						<View className="flex-col gap-3 sm:flex-row">
							{GUILD_LIST.map((house) => (
								<View
									key={house.id}
									className="relative h-32 flex-1 overflow-hidden border-2 border-border bg-[#0A0A0A] shadow-neo-xs sm:h-44">
									{house.banner ? (
										<ExpoImage
											source={house.banner}
											style={StyleSheet.absoluteFill}
											contentFit="cover"
										/>
									) : null}
									<LinearGradient
										colors={[
											"rgba(0,0,0,0.28)",
											"rgba(0,0,0,0.08)",
											"rgba(0,0,0,0.78)",
											"rgba(0,0,0,0.94)",
										]}
										locations={[0, 0.35, 0.72, 1]}
										style={StyleSheet.absoluteFill}
										pointerEvents="none"
									/>

									<View className="absolute right-3 bottom-3 left-3">
										<Text
											numberOfLines={1}
											className="font-ndot-caps text-xl leading-none tracking-wide text-white uppercase">
											{house.name}
										</Text>
										<Text
											numberOfLines={1}
											className="mt-1 font-mono text-3xs tracking-wider text-white/80 uppercase">
											{house.tagline}
										</Text>
									</View>
								</View>
							))}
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
											isSwitchLocked
												? colors.destructive
												: colors.foreground
										}
										strokeWidth={2.5}
									/>
								) : (
									<ArrowRight
										size={16}
										color={colors.inkOnAccent}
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
			)}
		</View>
	);
}
