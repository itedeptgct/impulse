import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowRight, Check, Clock, Lock } from "lucide-react-native";
import { useCallback, useState } from "react";
import {
	ActivityIndicator,
	FlatList,
	Platform,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";

import { MobileAlertSheet, MobileTopBar } from "@/components/ui";
import { updateUserProfile } from "@/features/auth/api";
import { canSwitchGuild } from "@/features/auth/permissions";
import { fetchGuildMetrics } from "@/features/guilds/api";
import { getGuildInfo, GUILD_LIST } from "@/features/guilds/constants";
import type { GuildId, GuildInfo } from "@/features/guilds/types";
import { useResponsiveLayout } from "@/lib/responsive";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export default function GuildsScreen() {
	const { isDesktopWeb, isTabletWeb, showDesktopNav } = useResponsiveLayout();
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);
	const setProfile = useAuthStore((state) => state.setProfile);
	const [updatingGuildId, setUpdatingGuildId] = useState<string | null>(null);
	const [joinedGuildAlert, setJoinedGuildAlert] = useState<GuildInfo | null>(
		null,
	);
	const [errorAlert, setErrorAlert] = useState<string | null>(null);
	const [guildCounts, setGuildCounts] = useState<
		Partial<Record<GuildId, { users: number; posts: number }>>
	>({});

	const loadGuildMetrics = useCallback(async () => {
		const counts = await Promise.all(
			GUILD_LIST.map(
				async (guild) =>
					[guild.id, await fetchGuildMetrics(guild.id)] as const,
			),
		);
		return counts.reduce<
			Partial<Record<GuildId, { users: number; posts: number }>>
		>((result, [guildId, guildMetrics]) => {
			result[guildId] = guildMetrics;
			return result;
		}, {});
	}, []);

	useFocusEffect(
		useCallback(() => {
			let cancelled = false;

			void loadGuildMetrics()
				.then((nextCounts) => {
					if (!cancelled) {
						setGuildCounts(nextCounts);
					}
				})
				.catch(() => {
					if (!cancelled) {
						setErrorAlert("Could not load current house metrics.");
					}
				});

			return () => {
				cancelled = true;
			};
		}, [loadGuildMetrics]),
	);

	const isSwitchLocked = !canSwitchGuild(profile?.role);
	const isPending =
		profile?.role !== "admin" &&
		(verification?.status === "pending" || !verification);
	const isFacultyVerification =
		verification?.requested_account_type === "instructor";
	const verificationIdLabel = isFacultyVerification
		? "Faculty ID"
		: "Student ID";

	const handleJoinGuild = async (guild: GuildInfo) => {
		if (!user?.id) return;
		triggerHaptic();

		if (profile?.guild === guild.id) {
			router.push(`/(tabs)?guild=${guild.id}` as any);
			return;
		}

		if (isSwitchLocked) {
			setErrorAlert(
				"House Mod status active: House alignment is locked. Contact administration to change your assigned house.",
			);
			return;
		}

		if (isPending) {
			setErrorAlert(
				`House affiliation restricted: Your ${verificationIdLabel} is currently pending verification. House selection will be unlocked once your account is approved by an administrator.`,
			);
			return;
		}

		setUpdatingGuildId(guild.id);
		try {
			const updated = await updateUserProfile(user.id, {
				guild: guild.id,
			});
			if (updated) {
				setProfile(updated);
				setJoinedGuildAlert(guild);
				void loadGuildMetrics()
					.then((nextCounts) => setGuildCounts(nextCounts))
					.catch(() => {});
			}
		} catch {
			setErrorAlert("Could not complete guild registration ledger.");
		} finally {
			setUpdatingGuildId(null);
		}
	};

	const currentGuildInfo = getGuildInfo(profile?.guild);
	const hasAllCounts = GUILD_LIST.every((g) => Boolean(guildCounts[g.id]));
	const totalMembers = GUILD_LIST.reduce(
		(acc, g) => acc + (guildCounts[g.id]?.users ?? 0),
		0,
	);
	const totalHousePosts = GUILD_LIST.reduce(
		(acc, g) => acc + (guildCounts[g.id]?.posts ?? 0),
		0,
	);

	const renderGuildHeader = () => (
		<View className={showDesktopNav ? "mb-6 pt-1" : "mb-5 pt-2"}>
			<View
				className={
					isDesktopWeb
						? "flex-row items-end justify-between gap-6"
						: "gap-3"
				}>
				<View className={isDesktopWeb ? "min-w-0 flex-1" : ""}>
					<Text className="mb-2 font-ndot-caps text-3xl leading-none tracking-tight text-foreground uppercase sm:text-4xl">
						HOUSE DIRECTORY
					</Text>
					<Text className="max-w-xl font-mono text-xs leading-relaxed tracking-wide text-foreground/75 uppercase">
						SELECT YOUR DOMAIN. GET AFFILIATED. ACCESS
						HOUSE-ENCRYPTED CHANNELS AND DISPATCHES.
					</Text>
				</View>

				{showDesktopNav ? (
					<View className="shrink-0 flex-row items-stretch border-2 border-border bg-surface shadow-neo-xs">
						<View className="border-r-2 border-border px-3.5 py-2">
							<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
								YOUR HOUSE
							</Text>
							<Text className="mt-0.5 font-bold text-xs tracking-wider text-foreground uppercase">
								{currentGuildInfo
									? `${currentGuildInfo.houseSymbol} · ${currentGuildInfo.name}`
									: "UNALIGNED"}
							</Text>
						</View>
						<View className="border-r-2 border-border px-3.5 py-2">
							<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
								ALL MEMBERS
							</Text>
							<Text className="mt-0.5 font-display text-lg leading-none text-foreground tabular-nums">
								{hasAllCounts
									? totalMembers.toLocaleString()
									: "—"}
							</Text>
						</View>
						<View className="px-3.5 py-2">
							<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
								HOUSE POSTS
							</Text>
							<Text className="mt-0.5 font-display text-lg leading-none text-foreground tabular-nums">
								{hasAllCounts
									? totalHousePosts.toLocaleString()
									: "—"}
							</Text>
						</View>
					</View>
				) : null}
			</View>

			{isSwitchLocked && (
				<View className="mt-3.5 flex-row items-center gap-2.5 border-2 border-border bg-destructive/10 p-3 shadow-neo-xs">
					<Lock size={16} color="#ff2a00" strokeWidth={2.2} />
					<View className="flex-1">
						<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
							HOUSE MOD STATUS ACTIVE - ALIGNMENT LOCKED
						</Text>
						<Text className="font-mono text-2xs text-foreground/80 uppercase">
							House affiliation is locked while serving as House
							Moderator.
						</Text>
					</View>
				</View>
			)}

			{isPending && (
				<View className="mt-3.5 flex-row items-center gap-2.5 border-2 border-border bg-amber-400/20 p-3 shadow-neo-xs">
					<Clock size={16} color="#000000" strokeWidth={2.2} />
					<View className="flex-1">
						<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
							VERIFICATION PENDING
						</Text>
						<Text className="font-mono text-2xs text-foreground/80 uppercase">
							House affiliation is locked while your{" "}
							{verificationIdLabel} is pending administrative
							review.
						</Text>
					</View>
				</View>
			)}
		</View>
	);

	const renderGuildActionFooter = (
		guild: GuildInfo,
		isMember: boolean,
		isUpdating: boolean,
		isActionLocked: boolean,
		cleanAction: string,
	) => (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`${cleanAction} for ${guild.name}`}
			onPress={() => handleJoinGuild(guild)}
			disabled={isUpdating || isActionLocked}
			className={`min-h-13 cursor-pointer flex-row items-center justify-between border-t-2 border-border px-4 py-3.5 hover:opacity-90 active:opacity-85 ${
				isActionLocked
					? "bg-secondary"
					: isMember
						? "bg-neo-green"
						: "bg-primary"
			}`}>
			{isUpdating ? (
				<ActivityIndicator
					size={16}
					color={isMember ? "#000000" : "#FAF9F5"}
				/>
			) : isPending ? (
				<View className="flex-row items-center gap-2">
					<Lock size={14} color="#000000" strokeWidth={2.4} />
					<Text className="font-bold text-xs tracking-widest text-foreground uppercase">
						LOCKED // VERIFICATION PENDING
					</Text>
				</View>
			) : isSwitchLocked && !isMember ? (
				<View className="flex-row items-center gap-2">
					<Lock size={14} color="#ff2a00" strokeWidth={2.4} />
					<Text className="font-bold text-xs tracking-widest text-destructive uppercase">
						LOCKED // HOUSE MOD ALIGNMENT
					</Text>
				</View>
			) : (
				<>
					<Text
						className={`font-bold text-xs tracking-widest uppercase ${
							isMember
								? "text-foreground"
								: "text-primary-foreground"
						}`}>
						{isMember ? `OPEN ${guild.name} FEED` : cleanAction}
					</Text>
					<ArrowRight
						size={16}
						color={isMember ? "#000000" : "#FAF9F5"}
						strokeWidth={2.5}
					/>
				</>
			)}
		</Pressable>
	);

	const renderGuildBanner = (
		guild: GuildInfo,
		isMember: boolean,
		bannerClassName: string,
	) => {
		const { HeroIcon } = guild;
		return (
			<View className={`relative bg-primary ${bannerClassName}`}>
				{guild.banner ? (
					<ExpoImage
						source={guild.banner}
						style={{ width: "100%", height: "100%" }}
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
					style={{
						position: "absolute",
						inset: 0,
					}}
					pointerEvents="none"
				/>

				{/* Top Corner Stamps */}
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

					{isMember && (
						<View className="flex-row items-center gap-1 border-2 border-border bg-neo-green px-2 py-0.5">
							<Check size={11} color="#000000" strokeWidth={3} />
							<Text className="font-bold text-2xs tracking-widest text-foreground uppercase">
								ALIGNED
							</Text>
						</View>
					)}
				</View>

				{/* Bottom Anchored Title & Sector */}
				<View className="absolute inset-x-4 bottom-3.5">
					<Text className="font-ndot-caps text-3xl leading-none tracking-wide text-white uppercase">
						{guild.name}
					</Text>
					<Text
						numberOfLines={1}
						className="mt-1.5 font-mono text-3xs tracking-widest text-white/80 uppercase">
						{guild.sector || guild.tagline}
					</Text>
				</View>
			</View>
		);
	};

	const renderDesktopTriptychCard = (guild: GuildInfo) => {
		const isMember = profile?.guild === guild.id;
		const isUpdating = updatingGuildId === guild.id;
		const { HeroIcon } = guild;
		const counts = guildCounts[guild.id];
		const isActionLocked = isPending || (isSwitchLocked && !isMember);
		const cleanAction = guild.actionLabel.replace(/^\[ | \]$/g, "");

		return (
			<View
				key={guild.id}
				className={`min-w-0 justify-between overflow-hidden border-2 border-border bg-card shadow-neo ${
					isMember ? "ring-2 ring-neo-green" : ""
				}`}>
				<View className="flex-1">
					{renderGuildBanner(guild, isMember, "h-64 w-full")}

					{/* Tagline / Domain Strip */}
					<View className="flex-row items-center gap-2 border-t-2 border-border bg-surface px-4 py-2.5">
						<HeroIcon size={14} color="#000000" strokeWidth={2.4} />
						<Text
							numberOfLines={1}
							className="min-w-0 flex-1 font-bold text-2xs tracking-widest text-foreground uppercase">
							{guild.tagline}
						</Text>
					</View>

					{/* Manifesto */}
					<View className="flex-1 border-t-2 border-border bg-card px-4 py-4">
						<Text className="font-sans text-[13px] leading-relaxed text-foreground">
							{guild.manifesto}
						</Text>
					</View>
				</View>

				<View>
					{/* Telemetry Strip */}
					<View className="flex-row border-t-2 border-border bg-surface">
						<View className="flex-1 border-r-2 border-border px-4 py-2.5">
							<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
								MEMBERS
							</Text>
							<Text className="mt-1 font-display text-2xl leading-none text-foreground tabular-nums">
								{counts ? counts.users.toLocaleString() : "—"}
							</Text>
						</View>

						<View className="flex-1 px-4 py-2.5">
							<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
								POSTS
							</Text>
							<Text className="mt-1 font-display text-2xl leading-none text-foreground tabular-nums">
								{counts ? counts.posts.toLocaleString() : "—"}
							</Text>
						</View>
					</View>

					{renderGuildActionFooter(
						guild,
						isMember,
						isUpdating,
						isActionLocked,
						cleanAction,
					)}
				</View>
			</View>
		);
	};

	const renderTabletSplitCard = (guild: GuildInfo) => {
		const isMember = profile?.guild === guild.id;
		const isUpdating = updatingGuildId === guild.id;
		const { HeroIcon } = guild;
		const counts = guildCounts[guild.id];
		const isActionLocked = isPending || (isSwitchLocked && !isMember);
		const cleanAction = guild.actionLabel.replace(/^\[ | \]$/g, "");

		return (
			<View
				key={guild.id}
				className="flex-row overflow-hidden border-2 border-border bg-card shadow-neo">
				{renderGuildBanner(guild, isMember, "min-h-56 w-60 shrink-0")}

				<View className="min-w-0 flex-1 justify-between border-l-2 border-border">
					<View className="flex-1">
						<View className="flex-row items-center gap-2 border-b-2 border-border bg-surface px-4 py-2.5">
							<HeroIcon
								size={14}
								color="#000000"
								strokeWidth={2.4}
							/>
							<Text
								numberOfLines={1}
								className="min-w-0 flex-1 font-bold text-2xs tracking-widest text-foreground uppercase">
								{guild.tagline}
							</Text>
						</View>

						<View className="flex-1 bg-card px-4 py-3.5">
							<Text className="font-sans text-[13px] leading-relaxed text-foreground">
								{guild.manifesto}
							</Text>
						</View>
					</View>

					<View>
						<View className="flex-row border-t-2 border-border bg-surface">
							<View className="flex-1 flex-row items-baseline justify-between border-r-2 border-border px-4 py-2.5">
								<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
									MEMBERS
								</Text>
								<Text className="font-display text-xl leading-none text-foreground tabular-nums">
									{counts
										? counts.users.toLocaleString()
										: "—"}
								</Text>
							</View>

							<View className="flex-1 flex-row items-baseline justify-between px-4 py-2.5">
								<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
									POSTS
								</Text>
								<Text className="font-display text-xl leading-none text-foreground tabular-nums">
									{counts
										? counts.posts.toLocaleString()
										: "—"}
								</Text>
							</View>
						</View>

						{renderGuildActionFooter(
							guild,
							isMember,
							isUpdating,
							isActionLocked,
							cleanAction,
						)}
					</View>
				</View>
			</View>
		);
	};

	const renderGuildCard = ({ item: guild }: { item: GuildInfo }) => {
		const isMember = profile?.guild === guild.id;
		const isUpdating = updatingGuildId === guild.id;
		const counts = guildCounts[guild.id];
		const isActionLocked = isPending || (isSwitchLocked && !isMember);
		const cleanAction = guild.actionLabel.replace(/^\[ | \]$/g, "");

		return (
			<View className="mb-6 overflow-hidden border-2 border-border bg-card shadow-neo">
				{renderGuildBanner(guild, isMember, "h-52 w-full")}

				{/* Manifesto */}
				<View className="border-t-2 border-border bg-card px-4 py-3.5">
					<Text className="font-sans text-[13px] leading-relaxed text-foreground">
						{guild.manifesto}
					</Text>
				</View>

				{/* Telemetry Strip */}
				<View className="flex-row border-t-2 border-border bg-surface">
					<View className="flex-1 flex-row items-baseline justify-between border-r-2 border-border px-4 py-2.5">
						<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
							MEMBERS
						</Text>
						<Text className="font-display text-xl leading-none text-foreground tabular-nums">
							{counts ? counts.users.toLocaleString() : "—"}
						</Text>
					</View>

					<View className="flex-1 flex-row items-baseline justify-between px-4 py-2.5">
						<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
							POSTS
						</Text>
						<Text className="font-display text-xl leading-none text-foreground tabular-nums">
							{counts ? counts.posts.toLocaleString() : "—"}
						</Text>
					</View>
				</View>

				{renderGuildActionFooter(
					guild,
					isMember,
					isUpdating,
					isActionLocked,
					cleanAction,
				)}
			</View>
		);
	};

	return (
		<View className="flex-1 bg-background">
			<StatusBar style="dark" />
			<MobileTopBar sector="HOUSES" dotColor="#00FF66" />

			{showDesktopNav ? (
				<ScrollView
					className="flex-1"
					contentContainerStyle={{
						paddingTop: 20,
						paddingHorizontal: 24,
						paddingBottom: 40,
					}}
					showsVerticalScrollIndicator={false}>
					{renderGuildHeader()}

					{isDesktopWeb ? (
						<View
							style={
								{
									display: "grid",
									gridTemplateColumns:
										"repeat(3, minmax(0, 1fr))",
									gap: 20,
									alignItems: "stretch",
								} as any
							}>
							{GUILD_LIST.map(renderDesktopTriptychCard)}
						</View>
					) : isTabletWeb ? (
						<View className="gap-5">
							{GUILD_LIST.map(renderTabletSplitCard)}
						</View>
					) : null}
				</ScrollView>
			) : (
				<FlatList
					data={GUILD_LIST}
					keyExtractor={(item) => item.id}
					renderItem={renderGuildCard}
					ListHeaderComponent={renderGuildHeader}
					contentContainerStyle={{
						paddingTop: 10,
						paddingHorizontal: 16,
						paddingBottom: 36,
						maxWidth: 672,
						width: "100%",
						alignSelf: "center",
					}}
					showsVerticalScrollIndicator={false}
				/>
			)}

			<MobileAlertSheet
				open={Boolean(joinedGuildAlert)}
				onOpenChange={(open) => {
					if (!open) setJoinedGuildAlert(null);
				}}
				type="success"
				title="AFFILIATION GRANTED"
				description={
					joinedGuildAlert
						? `You have aligned with [${joinedGuildAlert.name.toUpperCase()}]. Dispatches and house-encrypted channels are now linked to your operator profile.`
						: ""
				}
				actions={[
					{
						label: "PROCEED TO SECTOR FEED",
						variant: "primary",
						onPress: () => {
							const targetId = joinedGuildAlert?.id;
							setJoinedGuildAlert(null);
							if (targetId) {
								router.push(`/(tabs)?guild=${targetId}` as any);
							}
						},
					},
					{
						label: "REMAIN IN DIRECTORY",
						variant: "outline",
						onPress: () => setJoinedGuildAlert(null),
					},
				]}
			/>

			<MobileAlertSheet
				open={Boolean(errorAlert)}
				onOpenChange={(open) => {
					if (!open) setErrorAlert(null);
				}}
				type="error"
				title="COMMUNICATION ERROR"
				description={errorAlert || ""}
				actions={[
					{
						label: "DISMISS",
						variant: "outline",
						onPress: () => setErrorAlert(null),
					},
				]}
			/>
		</View>
	);
}
