import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Platform, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FeedColumn, useFloatingTabBarHeight } from "@/components/layout";
import { MobileAlertSheet, MobileTopBar } from "@/components/ui";
import { updateUserProfile } from "@/features/auth/api";
import { canSwitchGuild } from "@/features/auth/permissions";
import {
	fetchGuildMetrics,
	type GuildMetricsCounts,
} from "@/features/guilds/api";
import {
	CurrentHouseView,
	UnalignedHouseView,
} from "@/features/guilds/components/HouseOverview";
import { HouseQuizFlow } from "@/features/guilds/components/HouseQuizFlow";
import { HouseRevealCard } from "@/features/guilds/components/HouseRevealCard";
import { getGuildInfo } from "@/features/guilds/constants";
import type { HouseQuizResult } from "@/features/guilds/quiz";
import type { GuildId } from "@/features/guilds/types";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";
import { ThemedStatusBar, useThemeColors } from "@/theme";

type HouseScreenPhase = "overview" | "quiz" | "reveal";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export default function GuildsScreen() {
	const { isDesktopWeb, isWideViewport, showDesktopNav } =
		useResponsiveLayout();
	const fullBleed = !isWideViewport;
	const insets = useSafeAreaInsets();
	const floatingDockHeight = useFloatingTabBarHeight();
	const colors = useThemeColors();
	const scrollRef = useRef<ScrollView>(null);

	const user = useAuthStore((state) => state.user);
	const userId = user?.id;
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);
	const setProfile = useAuthStore((state) => state.setProfile);

	const [phase, setPhase] = useState<HouseScreenPhase>("overview");
	const [quizAttemptKey, setQuizAttemptKey] = useState(0);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [lastResult, setLastResult] = useState<HouseQuizResult | null>(null);
	const [previousGuildId, setPreviousGuildId] = useState<GuildId | null>(
		null,
	);
	const [metrics, setMetrics] = useState<GuildMetricsCounts | null>(null);
	const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
	const [isLeaving, setIsLeaving] = useState(false);
	const [errorAlert, setErrorAlert] = useState<string | null>(null);

	const currentGuildInfo = getGuildInfo(profile?.guild);
	const currentGuildId = currentGuildInfo?.id ?? null;

	const isSwitchLocked = !canSwitchGuild(profile?.role);
	const isPending =
		profile?.role !== "admin" &&
		(verification?.status === "pending" || !verification);
	const isFacultyVerification =
		verification?.requested_account_type === "instructor";
	const verificationIdLabel = isFacultyVerification
		? "Faculty ID"
		: "Student ID";

	const loadCurrentHouseMetrics = useCallback(
		async (guildId: GuildId | null) => {
			if (!guildId) {
				setMetrics(null);
				setIsLoadingMetrics(false);
				return;
			}
			setIsLoadingMetrics(true);
			try {
				const counts = await fetchGuildMetrics(guildId);
				setMetrics(counts);
			} finally {
				setIsLoadingMetrics(false);
			}
		},
		[],
	);

	const handleRefresh = useCallback(async () => {
		if (!currentGuildId) return;
		setIsRefreshing(true);
		try {
			const counts = await fetchGuildMetrics(currentGuildId);
			setMetrics(counts);
		} catch {
			setErrorAlert("Could not load current house metrics.");
		} finally {
			setIsRefreshing(false);
		}
	}, [currentGuildId]);

	useFocusEffect(
		useCallback(() => {
			if (!currentGuildId) {
				setMetrics(null);
				setIsLoadingMetrics(false);
				return;
			}

			let cancelled = false;
			setIsLoadingMetrics(true);

			void fetchGuildMetrics(currentGuildId)
				.then((counts) => {
					if (!cancelled) {
						setMetrics(counts);
					}
				})
				.catch(() => {
					if (!cancelled) {
						setErrorAlert("Could not load current house metrics.");
					}
				})
				.finally(() => {
					if (!cancelled) {
						setIsLoadingMetrics(false);
					}
				});

			return () => {
				cancelled = true;
			};
		}, [currentGuildId]),
	);

	const scrollToTop = useCallback(() => {
		scrollRef.current?.scrollTo({ y: 0, animated: false });
	}, []);

	const handleStartQuiz = useCallback(() => {
		triggerHaptic();

		if (isSwitchLocked) {
			setErrorAlert(
				"House Mod status active: House alignment is locked. Contact administration to change your assigned house.",
			);
			return;
		}

		if (isPending) {
			setErrorAlert(
				`House affiliation restricted: Your ${verificationIdLabel} is currently pending verification. House alignment will unlock once an administrator approves your account.`,
			);
			return;
		}

		setPreviousGuildId(currentGuildId);
		setQuizAttemptKey((prev) => prev + 1);
		setPhase("quiz");
		scrollToTop();
	}, [
		currentGuildId,
		isPending,
		isSwitchLocked,
		scrollToTop,
		verificationIdLabel,
	]);

	const handleQuizComplete = useCallback(
		async (result: HouseQuizResult) => {
			if (!userId) return;

			if (isSwitchLocked) {
				setErrorAlert(
					"House Mod status active: House alignment is locked. Contact administration to change your assigned house.",
				);
				return;
			}

			if (isPending) {
				setErrorAlert(
					`House affiliation restricted: Your ${verificationIdLabel} is currently pending verification. House alignment will unlock once an administrator approves your account.`,
				);
				return;
			}

			setIsSubmitting(true);
			try {
				const updated = await updateUserProfile(userId, {
					guild: result.winner,
				});
				if (updated) {
					setProfile(updated);
				}
				setLastResult(result);
				setPhase("reveal");
				scrollToTop();
				void loadCurrentHouseMetrics(result.winner).catch(() => {});
			} catch {
				setErrorAlert(
					"Could not save your House alignment. Please try submitting again.",
				);
			} finally {
				setIsSubmitting(false);
			}
		},
		[
			isPending,
			isSwitchLocked,
			loadCurrentHouseMetrics,
			scrollToTop,
			setProfile,
			userId,
			verificationIdLabel,
		],
	);

	const handleOpenFeed = useCallback((guildId: GuildId) => {
		triggerHaptic();
		router.push(`/(tabs)?guild=${guildId}` as any);
	}, []);

	const handleRequestLeave = useCallback(() => {
		triggerHaptic();

		if (isSwitchLocked) {
			setErrorAlert(
				"House Mod status active: House alignment is locked. Contact administration to change your assigned house.",
			);
			return;
		}

		if (isPending) {
			setErrorAlert(
				`House affiliation restricted: Your ${verificationIdLabel} is currently pending verification. House alignment will unlock once an administrator approves your account.`,
			);
			return;
		}

		setShowLeaveConfirm(true);
	}, [isPending, isSwitchLocked, verificationIdLabel]);

	const handleConfirmLeave = useCallback(async () => {
		if (!userId || !currentGuildInfo || isLeaving) return;

		if (isSwitchLocked) {
			setShowLeaveConfirm(false);
			setErrorAlert(
				"House Mod status active: House alignment is locked. Contact administration to change your assigned house.",
			);
			return;
		}

		if (isPending) {
			setShowLeaveConfirm(false);
			setErrorAlert(
				`House affiliation restricted: Your ${verificationIdLabel} is currently pending verification. House alignment will unlock once an administrator approves your account.`,
			);
			return;
		}

		setIsLeaving(true);
		try {
			const leftHouseName = currentGuildInfo.name;
			const updated = await updateUserProfile(userId, { guild: null });
			if (updated) {
				setProfile(updated);
			}
			setShowLeaveConfirm(false);
			setMetrics(null);
			setLastResult(null);
			setPreviousGuildId(null);
			setPhase("overview");
			scrollToTop();
			toast.success(`Left ${leftHouseName}`);
		} catch {
			setShowLeaveConfirm(false);
			setErrorAlert(
				"Could not leave your House right now. Please try again.",
			);
		} finally {
			setIsLeaving(false);
		}
	}, [
		currentGuildInfo,
		isLeaving,
		isPending,
		isSwitchLocked,
		scrollToTop,
		setProfile,
		userId,
		verificationIdLabel,
	]);

	const revealedGuildInfo = lastResult
		? (getGuildInfo(lastResult.winner) ?? currentGuildInfo)
		: null;

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<MobileTopBar sector="HOUSE" dotColor="#00FF66" />

			<ScrollView
				ref={scrollRef}
				className="flex-1"
				refreshControl={
					phase === "overview" && currentGuildId ? (
						<RefreshControl
							refreshing={isRefreshing}
							onRefresh={() => {
								void handleRefresh();
							}}
							tintColor={colors.foreground}
						/>
					) : undefined
				}
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: isWideViewport ? 20 : 0,
					paddingHorizontal: isWideViewport ? 24 : 0,
					paddingBottom: showDesktopNav
						? 40
						: floatingDockHeight > 0
							? floatingDockHeight + 20
							: Math.max(insets.bottom, 12) + 88,
				}}
				showsVerticalScrollIndicator={false}>
				<FeedColumn className={fullBleed ? "flex-1" : undefined}>
					{phase === "quiz" ? (
						<HouseQuizFlow
							key={quizAttemptKey}
							isRetake={Boolean(currentGuildInfo)}
							currentGuild={currentGuildInfo}
							isSubmitting={isSubmitting}
							fullBleed={fullBleed}
							onCancel={() => {
								setPhase("overview");
								scrollToTop();
							}}
							onComplete={(result) => {
								void handleQuizComplete(result);
							}}
						/>
					) : phase === "reveal" &&
					  lastResult &&
					  revealedGuildInfo ? (
						<HouseRevealCard
							guild={revealedGuildInfo}
							result={lastResult}
							previousGuildId={previousGuildId}
							fullBleed={fullBleed}
							onViewHouse={() => {
								triggerHaptic();
								setPhase("overview");
								scrollToTop();
							}}
							onOpenFeed={() =>
								handleOpenFeed(revealedGuildInfo.id)
							}
							onRetake={handleStartQuiz}
						/>
					) : currentGuildInfo ? (
						<CurrentHouseView
							guild={currentGuildInfo}
							metrics={metrics}
							isLoadingMetrics={isLoadingMetrics}
							isSwitchLocked={isSwitchLocked}
							isPending={isPending}
							verificationIdLabel={verificationIdLabel}
							isDesktopWeb={isDesktopWeb}
							showDesktopNav={showDesktopNav}
							fullBleed={fullBleed}
							isLeaving={isLeaving}
							onOpenFeed={() =>
								handleOpenFeed(currentGuildInfo.id)
							}
							onStartRetake={handleStartQuiz}
							onLeaveHouse={handleRequestLeave}
						/>
					) : (
						<UnalignedHouseView
							isSwitchLocked={isSwitchLocked}
							isPending={isPending}
							verificationIdLabel={verificationIdLabel}
							showDesktopNav={showDesktopNav}
							fullBleed={fullBleed}
							onStartQuiz={handleStartQuiz}
						/>
					)}
				</FeedColumn>
			</ScrollView>

			<MobileAlertSheet
				open={showLeaveConfirm}
				onOpenChange={(open) => {
					if (!open && !isLeaving) {
						setShowLeaveConfirm(false);
					}
				}}
				type="warning"
				title={
					currentGuildInfo
						? `LEAVE ${currentGuildInfo.name}?`
						: "LEAVE HOUSE?"
				}
				description="You will become unaligned, lose your House badge, and won't see house-only posts until you take the House Quiz again."
				actions={[
					{
						label: "LEAVE HOUSE",
						variant: "destructive",
						loading: isLeaving,
						onPress: () => {
							void handleConfirmLeave();
						},
					},
					{
						label: "CANCEL",
						variant: "outline",
						onPress: () => {
							if (!isLeaving) {
								setShowLeaveConfirm(false);
							}
						},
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
