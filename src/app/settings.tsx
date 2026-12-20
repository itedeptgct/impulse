import { deleteOwnAccount, signOut, updateUserProfile } from "@auth/api";
import { AccountSettingsModal } from "@auth/components/AccountSettingsModal";
import { VerificationSyncErrorView } from "@auth/components/VerificationSyncErrorView";
import { useAuthStore } from "@auth/store";
import {
	getPostAuthRoute,
	resolveVerificationAccess,
} from "@auth/utils/verification-gate";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Redirect, router } from "expo-router";
import {
	ArrowUpRight,
	Ban,
	Check,
	CheckCircle2,
	Code2,
	Compass,
	Download,
	FileText,
	LogOut,
	Monitor,
	Moon,
	Settings,
	ShieldCheck,
	Sun,
	Terminal,
	Trash2,
} from "lucide-react-native";
import { useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	ScrollView,
	Switch,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	MobileAlertSheet,
	MobileTopBar,
	NeoButton,
	StellaOctangulaIcon,
} from "@/components/ui";
import { useOnboardingStore } from "@/features/onboarding/store";
import { BlockedUsersModal, useSocialStore } from "@/features/social";
import {
	clearCachedApkFiles,
	clearDismissedReleaseKey,
	GitHubReleaseBanner,
	type SimulatedUpdateNotice,
	useGitHubReleaseUpdate,
	useUpdateDevStore,
	useUpdatePreferencesStore,
} from "@/features/updates";
import { toast } from "@/lib/toast";
import {
	DARK_THEME_VARIANTS,
	HAWAII_RAINBOW_COLORS,
	ThemedStatusBar,
	type ThemePreference,
	useThemeColors,
	useThemeStore,
} from "@/theme";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

const DEV_SIMULATION_OPTIONS: {
	id: SimulatedUpdateNotice;
	label: string;
}[] = [
	{ id: "none", label: "OFF" },
	{ id: "ota_ready", label: "OTA READY" },
	{ id: "ota_applying", label: "OTA APPLY" },
	{ id: "release_stable", label: "STABLE" },
	{ id: "release_nightly", label: "NIGHTLY" },
	{ id: "release_downloading", label: "SIM DOWNLOAD" },
	{ id: "release_ready", label: "APK READY" },
	{ id: "release_error", label: "RETRY ERR" },
];

export default function SettingsScreen() {
	const insets = useSafeAreaInsets();
	const queryClient = useQueryClient();

	const session = useAuthStore((state) => state.session);
	const isAuthLoading = useAuthStore((state) => state.isLoading);
	const loadedUserId = useAuthStore((state) => state.loadedUserId);
	const syncError = useAuthStore((state) => state.syncError);
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);
	const clearSession = useAuthStore((state) => state.clearSession);

	const accessState = resolveVerificationAccess({
		session,
		isLoading: isAuthLoading,
		loadedUserId,
		syncError,
		profile,
		verification,
	});

	const [isAccountSettingsOpen, setIsAccountSettingsOpen] = useState(false);
	const [isBlockedUsersOpen, setIsBlockedUsersOpen] = useState(false);
	const [isUpdatingPresence, setIsUpdatingPresence] = useState(false);
	const blockedIds = useSocialStore((state) => state.blockedIds);
	const releaseUpdate = useGitHubReleaseUpdate(false);
	const autoUpdatesEnabled = useUpdatePreferencesStore(
		(state) => state.autoUpdatesEnabled,
	);
	const setAutoUpdatesEnabled = useUpdatePreferencesStore(
		(state) => state.setAutoUpdatesEnabled,
	);
	const simulatedNotice = useUpdateDevStore((state) => state.simulatedNotice);
	const setSimulatedNotice = useUpdateDevStore(
		(state) => state.setSimulatedNotice,
	);
	const runSimulatedDownload = useUpdateDevStore(
		(state) => state.runSimulatedDownload,
	);
	const colors = useThemeColors();
	const themePreference = useThemeStore((state) => state.preference);
	const setThemePreference = useThemeStore((state) => state.setPreference);
	const darkVariant = useThemeStore((state) => state.darkVariant);
	const setDarkVariant = useThemeStore((state) => state.setDarkVariant);

	const [isSignOutDialogOpen, setIsSignOutDialogOpen] = useState(false);
	const [signOutError, setSignOutError] = useState<string | null>(null);
	const [isSigningOut, setIsSigningOut] = useState(false);

	const [isDeleteAccountDialogOpen, setIsDeleteAccountDialogOpen] =
		useState(false);
	const [deleteAccountError, setDeleteAccountError] = useState<string | null>(
		null,
	);
	const [isDeletingAccount, setIsDeletingAccount] = useState(false);

	if (accessState === "loading") {
		return (
			<View className="flex-1 items-center justify-center bg-background">
				<ActivityIndicator color={colors.foreground} size="large" />
			</View>
		);
	}

	if (accessState === "unauthenticated") {
		return <Redirect href="/(onboarding)/onboarding" />;
	}

	if (accessState === "sync_error") {
		return <VerificationSyncErrorView />;
	}

	if (accessState === "pending" || accessState === "rejected") {
		return <Redirect href={getPostAuthRoute(accessState)} />;
	}

	if (!profile) {
		return (
			<View className="flex-1 items-center justify-center bg-background">
				<ActivityIndicator color={colors.foreground} size="large" />
			</View>
		);
	}

	const role = profile.role || "user";
	const verificationStatus = verification?.status || "pending";
	const isStaff = role === "admin" || role === "mod" || role === "house_mod";
	const isAdmin = role === "admin";
	const showDevOptions =
		isAdmin &&
		(releaseUpdate.buildInfo.channel === "development" ||
			releaseUpdate.buildInfo.channel === "nightly");
	const isFacultyVerification =
		profile.account_type === "instructor" ||
		verification?.requested_account_type === "instructor";

	const handleBack = () => {
		if (router.canGoBack()) {
			router.back();
		} else {
			router.replace("/(tabs)/profile");
		}
	};

	const handleConfirmSignOut = async () => {
		setIsSigningOut(true);
		setSignOutError(null);
		try {
			await signOut();
			queryClient.clear();
			clearSession();
			setIsSignOutDialogOpen(false);
			router.replace("/(onboarding)/onboarding");
		} catch (error: unknown) {
			const err = error as Error;
			setSignOutError(err.message || "Failed to sign out.");
		} finally {
			setIsSigningOut(false);
		}
	};

	const handleConfirmDeleteAccount = async () => {
		setIsDeletingAccount(true);
		setDeleteAccountError(null);
		try {
			await deleteOwnAccount();
			queryClient.clear();
			setIsDeleteAccountDialogOpen(false);
			router.replace("/(auth)/sign-in");
		} catch (error: unknown) {
			const err = error as Error;
			setDeleteAccountError(
				err.message || "Failed to permanently delete account.",
			);
		} finally {
			setIsDeletingAccount(false);
		}
	};

	return (
		<View className="flex-1 bg-background text-foreground">
			<ThemedStatusBar />
			<MobileTopBar
				sector="SETTINGS"
				dotColor="#00FF66"
				showBackButton={true}
				onBackPress={handleBack}
			/>

			<ScrollView
				className="flex-1"
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: 20,
					paddingBottom: Math.max(insets.bottom, 16) + 32,
					paddingHorizontal: 16,
					maxWidth: 672,
					width: "100%",
					alignSelf: "center",
				}}
				showsVerticalScrollIndicator={false}>
				<View className="mb-6 border-b-2 border-border pb-4">
					<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
						ACCOUNT &amp; SETTINGS
					</Text>
					<Text className="mt-1.5 font-mono text-xs text-muted-foreground">
						Manage your account, privacy, accessibility, and app
						info.
					</Text>
				</View>

				<Text className="mb-2 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
					ACCOUNT
				</Text>
				<View className="mb-6 border-2 border-border bg-surface shadow-neo-xs">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Account settings"
						onPress={() => {
							triggerHaptic();
							setIsAccountSettingsOpen(true);
						}}
						className="min-h-14 cursor-pointer flex-row items-center justify-between gap-3 border-b-2 border-border px-4 py-3 hover:bg-secondary/60 active:bg-secondary">
						<View className="min-w-0 flex-1 flex-row items-center gap-3">
							<View className="size-9 shrink-0 items-center justify-center border-2 border-border bg-card">
								<Settings
									size={16}
									color={colors.foreground}
									strokeWidth={2.3}
								/>
							</View>
							<View className="min-w-0 flex-1">
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
									ACCOUNT SETTINGS
								</Text>
								<Text className="mt-0.5 font-mono text-2xs text-muted-foreground">
									Username, email, and password
								</Text>
							</View>
						</View>
						<ArrowUpRight
							size={16}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
					</Pressable>

					{isStaff ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Open moderation desk"
							onPress={() => {
								triggerHaptic();
								router.push("/admin");
							}}
							className="min-h-14 cursor-pointer flex-row items-center justify-between gap-3 border-b-2 border-border bg-primary px-4 py-3 hover:opacity-95 active:opacity-85">
							<View className="min-w-0 flex-1 flex-row items-center gap-3">
								<View className="size-9 shrink-0 items-center justify-center border-2 border-border bg-neo-green">
									<ShieldCheck
										size={16}
										color={colors.inkOnAccent}
										strokeWidth={2.4}
									/>
								</View>
								<View className="min-w-0 flex-1">
									<Text className="font-bold text-xs tracking-wider text-primary-foreground uppercase">
										{role === "house_mod"
											? "HOUSE MODERATION"
											: role === "mod"
												? "MODERATION DESK"
												: "ADMIN MODERATION"}
									</Text>
									<Text className="mt-0.5 font-mono text-2xs text-primary-foreground/75">
										Review reports and verifications
									</Text>
								</View>
							</View>
							<ArrowUpRight
								size={16}
								color={colors.primaryForeground}
								strokeWidth={2.4}
							/>
						</Pressable>
					) : null}

					<View className="min-h-14 flex-row items-center justify-between gap-3 border-b-2 border-border px-4 py-3">
						<View className="min-w-0 flex-1 flex-row items-center gap-3">
							<View className="size-9 shrink-0 items-center justify-center border-2 border-border bg-card">
								<CheckCircle2
									size={16}
									color={colors.foreground}
									strokeWidth={2.3}
								/>
							</View>
							<View className="min-w-0 flex-1">
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
									{isFacultyVerification
										? "FACULTY ID VERIFICATION"
										: "STUDENT ID VERIFICATION"}
								</Text>
								<Text className="mt-0.5 font-mono text-2xs text-muted-foreground">
									Status: {verificationStatus}
								</Text>
							</View>
						</View>

						{verificationStatus === "rejected" ? (
							<NeoButton
								size="sm"
								variant="destructive"
								onPress={() => {
									triggerHaptic();
									router.push({
										pathname: "/(tabs)/profile",
										params: { resubmit: "1" },
									});
								}}>
								RESUBMIT
							</NeoButton>
						) : (
							<View
								className={`border-2 border-border px-2.5 py-1 ${
									verificationStatus === "approved"
										? "bg-neo-green"
										: "bg-neo-yellow"
								}`}>
								<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
									{verificationStatus.toUpperCase()}
								</Text>
							</View>
						)}
					</View>

					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Replay workspace tour"
						onPress={() => {
							triggerHaptic();
							useOnboardingStore.getState().requestReplayTour();
							router.replace("/(tabs)");
						}}
						className="min-h-14 cursor-pointer flex-row items-center justify-between gap-3 px-4 py-3 hover:bg-secondary/60 active:bg-secondary">
						<View className="min-w-0 flex-1 flex-row items-center gap-3">
							<View className="size-9 shrink-0 items-center justify-center border-2 border-border bg-neo-yellow">
								<Compass
									size={16}
									color={colors.inkOnAccent}
									strokeWidth={2.3}
								/>
							</View>
							<View className="min-w-0 flex-1">
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
									WORKSPACE TOUR
								</Text>
								<Text className="mt-0.5 font-mono text-2xs text-muted-foreground">
									Replay the guided spotlight walkthrough
								</Text>
							</View>
						</View>
						<ArrowUpRight
							size={16}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
					</Pressable>
				</View>

				<Text className="mb-2 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
					PRIVACY
				</Text>
				<View className="mb-6 border-2 border-border bg-surface shadow-neo-xs">
					<View className="flex-row items-center justify-between gap-3 border-b-2 border-border px-4 py-3.5">
						<View className="flex-1">
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								SHOW ACTIVE STATUS
							</Text>
							<Text className="mt-1 font-mono text-xs leading-relaxed text-muted-foreground">
								Let others see when you&apos;re active. When
								off, you won&apos;t see others&apos; status
								either.
							</Text>
						</View>
						<Switch
							value={profile.show_active_status ?? true}
							disabled={isUpdatingPresence}
							trackColor={{
								false: colors.switchTrackOff,
								true: colors.green,
							}}
							thumbColor={colors.switchThumb}
							accessibilityLabel="Show Active Status"
							onValueChange={async (nextValue) => {
								if (!user?.id || isUpdatingPresence) return;
								triggerHaptic();
								setIsUpdatingPresence(true);
								try {
									const updated = await updateUserProfile(
										user.id,
										{ show_active_status: nextValue },
									);
									useAuthStore.getState().setProfile(updated);
								} catch {
									toast.error(
										"Failed to update active status.",
									);
								} finally {
									setIsUpdatingPresence(false);
								}
							}}
						/>
					</View>

					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Manage blocked users"
						onPress={() => {
							triggerHaptic();
							setIsBlockedUsersOpen(true);
						}}
						className="min-h-14 cursor-pointer flex-row items-center justify-between gap-3 px-4 py-3 hover:bg-secondary/60 active:bg-secondary">
						<View className="min-w-0 flex-1 flex-row items-center gap-3">
							<View className="size-9 shrink-0 items-center justify-center border-2 border-border bg-card">
								<Ban
									size={16}
									color={colors.foreground}
									strokeWidth={2.3}
								/>
							</View>
							<View className="min-w-0 flex-1">
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
									BLOCKED USERS
								</Text>
								<Text className="mt-0.5 font-mono text-2xs text-muted-foreground">
									{blockedIds.length === 0
										? "No blocked accounts"
										: `${blockedIds.length} blocked ${
												blockedIds.length === 1
													? "account"
													: "accounts"
											}`}
								</Text>
							</View>
						</View>
						<ArrowUpRight
							size={16}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
					</Pressable>
				</View>

				<Text className="mb-2 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
					ACCESSIBILITY
				</Text>
				<View className="mb-6 border-2 border-border bg-surface shadow-neo-xs">
					<View className="p-3.5">
						<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
							THEME
						</Text>
						<Text className="mt-1 font-mono text-xs leading-relaxed text-muted-foreground">
							Switch between light, dark, or match your device
							appearance.
						</Text>

						<View className="mt-3 flex-row items-stretch border-2 border-border bg-surface">
							{(
								[
									{ key: "light", label: "LIGHT", Icon: Sun },
									{ key: "dark", label: "DARK", Icon: Moon },
									{
										key: "system",
										label: "SYSTEM",
										Icon: Monitor,
									},
								] as const satisfies readonly {
									key: ThemePreference;
									label: string;
									Icon: typeof Sun;
								}[]
							).map((option, idx, arr) => {
								const isActive = themePreference === option.key;
								const Icon = option.Icon;
								return (
									<Pressable
										key={option.key}
										accessibilityRole="radio"
										accessibilityState={{
											checked: isActive,
										}}
										accessibilityLabel={`${option.label} theme`}
										onPress={() => {
											triggerHaptic();
											setThemePreference(option.key);
										}}
										className={`min-h-12 flex-1 cursor-pointer flex-row items-center justify-center gap-2 px-3 py-2.5 ${
											idx < arr.length - 1
												? "border-r-2 border-border"
												: ""
										} ${
											isActive
												? "bg-primary"
												: "bg-surface hover:bg-secondary/60 active:bg-secondary"
										}`}>
										<Icon
											size={15}
											color={
												isActive
													? colors.primaryForeground
													: colors.foreground
											}
											strokeWidth={2.4}
										/>
										<Text
											className={`font-bold text-xs tracking-wider uppercase ${
												isActive
													? "text-primary-foreground"
													: "text-foreground"
											}`}>
											{option.label}
										</Text>
									</Pressable>
								);
							})}
						</View>

						{colors.isDark ? (
							<View className="mt-4 border-t-2 border-border pt-3.5">
								<View className="flex-row items-center justify-between gap-2">
									<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										DARK VARIANT
									</Text>
								</View>

								<View className="mt-2.5 gap-2.5">
									{DARK_THEME_VARIANTS.map((variant) => {
										const isSelected =
											darkVariant === variant.id;
										return (
											<Pressable
												key={variant.id}
												accessibilityRole="radio"
												accessibilityState={{
													checked: isSelected,
												}}
												accessibilityLabel={`${variant.name} dark theme variant`}
												onPress={() => {
													triggerHaptic();
													setDarkVariant(variant.id);
												}}
												className={`cursor-pointer overflow-hidden border-2 ${
													isSelected
														? "border-foreground bg-secondary"
														: "border-border bg-card hover:bg-secondary/60 active:bg-secondary"
												}`}>
												<View className="flex-row items-center justify-between gap-3 px-3 py-2.5">
													<View className="min-w-0 flex-1 flex-row items-center gap-2.5">
														<View className="size-9 shrink-0 items-center justify-center border border-border bg-inset">
															{variant.hasRainbowPrism ? (
																<StellaOctangulaIcon
																	size={26}
																	color={
																		colors.foreground
																	}
																	strokeWidth={
																		3.0
																	}
																/>
															) : (
																<Moon
																	size={15}
																	color="#ffffff"
																	strokeWidth={
																		2.4
																	}
																/>
															)}
														</View>
														<View className="min-w-0 flex-1">
															<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
																{variant.name}
															</Text>
															<Text
																numberOfLines={
																	1
																}
																className="mt-0.5 font-mono text-3xs text-muted-foreground">
																{
																	variant.tagline
																}
															</Text>
														</View>
													</View>

													<View
														className={`size-5 shrink-0 items-center justify-center border border-border ${
															isSelected
																? "bg-primary"
																: "bg-surface"
														}`}>
														{isSelected ? (
															<Check
																size={12}
																color={
																	colors.primaryForeground
																}
																strokeWidth={
																	2.8
																}
															/>
														) : null}
													</View>
												</View>

												{variant.hasRainbowPrism ? (
													<LinearGradient
														colors={
															HAWAII_RAINBOW_COLORS
														}
														start={{ x: 0, y: 0.5 }}
														end={{ x: 1, y: 0.5 }}
														style={{
															height: 3,
															width: "100%",
														}}
													/>
												) : null}
											</Pressable>
										);
									})}
								</View>
							</View>
						) : null}
					</View>

					{Platform.OS !== "web" ? (
						<View className="border-t-2 border-border">
							<GitHubReleaseBanner
								releaseState={releaseUpdate}
								variant="inline"
							/>
							<View className="flex-row items-center justify-between gap-3 border-b-2 border-border px-4 py-3.5">
								<View className="flex-1">
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										AUTOMATIC UPDATES
									</Text>
									<Text className="mt-1 font-mono text-xs leading-relaxed text-muted-foreground">
										Automatically check for and download app
										updates in the background.
									</Text>
								</View>
								<Switch
									value={autoUpdatesEnabled}
									trackColor={{
										false: colors.switchTrackOff,
										true: colors.green,
									}}
									thumbColor={colors.switchThumb}
									accessibilityLabel="Automatic updates"
									onValueChange={(nextValue) => {
										triggerHaptic();
										setAutoUpdatesEnabled(nextValue);
									}}
								/>
							</View>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Check for app updates"
								disabled={releaseUpdate.isChecking}
								onPress={() => {
									triggerHaptic();
									void (async () => {
										const status =
											await releaseUpdate.checkNow(true);
										if (status === "up_to_date") {
											toast.success(
												releaseUpdate.buildInfo
													.channel === "nightly"
													? "You are on the latest Nightly build."
													: "You are on the latest Impulse release.",
												"Up to date",
											);
										} else if (status === "development") {
											toast.info(
												"Development builds do not track GitHub release updates.",
												"Development build",
											);
										} else if (status === "error") {
											toast.error(
												"Could not reach GitHub Releases right now.",
												"Check failed",
											);
										} else if (
											status === "update_available"
										) {
											toast.success(
												"A newer build is ready to download above.",
												"Update available",
											);
										}
									})();
								}}
								className="min-h-14 cursor-pointer flex-row items-center justify-between gap-3 px-4 py-3 hover:bg-secondary/60 active:bg-secondary">
								<View className="min-w-0 flex-1 flex-row items-center gap-3">
									<View className="size-9 shrink-0 items-center justify-center border-2 border-border bg-card">
										<Download
											size={16}
											color={colors.foreground}
											strokeWidth={2.3}
										/>
									</View>
									<View className="min-w-0 flex-1">
										<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
											APP UPDATES
										</Text>
										<Text
											numberOfLines={1}
											className="mt-0.5 font-mono text-2xs text-muted-foreground">
											v{releaseUpdate.buildInfo.version}
											{releaseUpdate.buildInfo.channel ===
											"nightly"
												? " · NIGHTLY"
												: releaseUpdate.buildInfo
															.channel ===
													  "development"
													? " · DEV"
													: " · STABLE"}
										</Text>
									</View>
								</View>
								{releaseUpdate.isChecking ? (
									<ActivityIndicator
										size="small"
										color={colors.foreground}
									/>
								) : (
									<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
										CHECK
									</Text>
								)}
							</Pressable>
						</View>
					) : null}
				</View>

				<Text className="mb-2 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
					ABOUT &amp; LEGAL
				</Text>
				<View className="mb-6 border-2 border-border bg-surface shadow-neo-xs">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Terms of Service"
						onPress={() => {
							triggerHaptic();
							router.push("/legal/terms");
						}}
						className="min-h-13 cursor-pointer flex-row items-center justify-between border-b-2 border-border px-4 py-3 hover:bg-secondary/60 active:bg-secondary">
						<View className="flex-row items-center gap-3">
							<FileText
								size={16}
								color={colors.foreground}
								strokeWidth={2.3}
							/>
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								TERMS OF SERVICE
							</Text>
						</View>
						<ArrowUpRight
							size={15}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
					</Pressable>

					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Privacy Policy"
						onPress={() => {
							triggerHaptic();
							router.push("/legal/privacy");
						}}
						className="min-h-13 cursor-pointer flex-row items-center justify-between border-b-2 border-border px-4 py-3 hover:bg-secondary/60 active:bg-secondary">
						<View className="flex-row items-center gap-3">
							<ShieldCheck
								size={16}
								color={colors.foreground}
								strokeWidth={2.3}
							/>
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								PRIVACY POLICY
							</Text>
						</View>
						<ArrowUpRight
							size={15}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
					</Pressable>

					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Developers"
						onPress={() => {
							triggerHaptic();
							router.push("/developers");
						}}
						className="min-h-13 cursor-pointer flex-row items-center justify-between px-4 py-3 hover:bg-secondary/60 active:bg-secondary">
						<View className="flex-row items-center gap-3">
							<Code2
								size={16}
								color={colors.foreground}
								strokeWidth={2.3}
							/>
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								DEVELOPERS
							</Text>
						</View>
						<ArrowUpRight
							size={15}
							color={colors.foreground}
							strokeWidth={2.4}
						/>
					</Pressable>
				</View>

				{showDevOptions ? (
					<>
						<Text className="mb-2 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
							DEV OPTIONS
						</Text>
						<View className="mb-6 border-2 border-border bg-surface shadow-neo-xs">
							<View className="flex-row items-center justify-between gap-2 border-b-2 border-border bg-background px-4 py-2.5">
								<View className="flex-row items-center gap-2">
									<Terminal
										size={14}
										color={colors.foreground}
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
										UPDATE BAR PREVIEW
									</Text>
								</View>
								<Text className="font-mono text-3xs text-muted-foreground uppercase">
									{Platform.OS} ·{" "}
									{releaseUpdate.buildInfo.channel} ·{" "}
									{simulatedNotice}
								</Text>
							</View>

							<View className="border-b-2 border-border p-3">
								<View className="flex-row flex-wrap gap-1.5">
									{DEV_SIMULATION_OPTIONS.map((option) => {
										const isActive =
											simulatedNotice === option.id;
										return (
											<Pressable
												key={option.id}
												accessibilityRole="button"
												accessibilityState={{
													selected: isActive,
												}}
												onPress={() => {
													triggerHaptic();
													if (
														option.id ===
														"release_downloading"
													) {
														runSimulatedDownload();
													} else {
														setSimulatedNotice(
															option.id,
														);
													}
												}}
												className={`cursor-pointer border-2 border-border px-2.5 py-1.5 ${
													isActive
														? "bg-primary"
														: "bg-card hover:bg-secondary/70 active:bg-secondary"
												}`}>
												<Text
													className={`font-bold text-3xs tracking-wider uppercase ${
														isActive
															? "text-primary-foreground"
															: "text-foreground"
													}`}>
													{option.label}
												</Text>
											</Pressable>
										);
									})}
								</View>
							</View>

							<View className="flex-row">
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Clear dismissed release notice"
									onPress={() => {
										triggerHaptic();
										void clearDismissedReleaseKey().then(
											() => {
												toast.success(
													"Cleared dismissed GitHub release state.",
													"Dev Options",
												);
											},
										);
									}}
									className="flex-1 cursor-pointer flex-row items-center justify-center gap-2 px-3 py-3 hover:bg-secondary/60 active:bg-secondary">
									<Trash2
										size={14}
										color={colors.foreground}
										strokeWidth={2.3}
									/>
									<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
										CLEAR DISMISSED
									</Text>
								</Pressable>

								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Clear cached APK files"
									onPress={() => {
										triggerHaptic();
										const removed = clearCachedApkFiles();
										toast.info(
											removed > 0
												? `Removed ${removed} cached APK file${removed === 1 ? "" : "s"}.`
												: "No cached APK files found.",
											"Dev Options",
										);
									}}
									className="flex-1 cursor-pointer flex-row items-center justify-center gap-2 border-l-2 border-border px-3 py-3 hover:bg-secondary/60 active:bg-secondary">
									<Trash2
										size={14}
										color={colors.foreground}
										strokeWidth={2.3}
									/>
									<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
										CLEAR APK CACHE
									</Text>
								</Pressable>
							</View>
						</View>
					</>
				) : null}

				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Sign out"
					onPress={() => {
						triggerHaptic();
						setIsSignOutDialogOpen(true);
					}}
					className="min-h-13 cursor-pointer flex-row items-center justify-center gap-2.5 border-2 border-destructive bg-destructive/10 px-4 py-3 hover:bg-destructive/15 active:bg-destructive/20">
					<LogOut size={16} color="#ff2a00" strokeWidth={2.4} />
					<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
						SIGN OUT
					</Text>
				</Pressable>
			</ScrollView>

			<AccountSettingsModal
				open={isAccountSettingsOpen}
				onOpenChange={setIsAccountSettingsOpen}
				onDeleteAccountPress={() => {
					setIsAccountSettingsOpen(false);
					setIsDeleteAccountDialogOpen(true);
				}}
			/>

			<BlockedUsersModal
				open={isBlockedUsersOpen}
				onOpenChange={setIsBlockedUsersOpen}
			/>

			<MobileAlertSheet
				open={isSignOutDialogOpen}
				onOpenChange={setIsSignOutDialogOpen}
				title="Sign Out"
				type="warning"
				description={
					signOutError ||
					"Are you sure you want to sign out of your Impulse account?"
				}
				actions={[
					{
						label: "Sign Out",
						onPress: handleConfirmSignOut,
						variant: "destructive",
						loading: isSigningOut,
					},
					{
						label: "Cancel",
						onPress: () => setIsSignOutDialogOpen(false),
						variant: "outline",
					},
				]}
			/>

			<MobileAlertSheet
				open={isDeleteAccountDialogOpen}
				onOpenChange={setIsDeleteAccountDialogOpen}
				title="Delete Account"
				type="error"
				description={
					deleteAccountError ||
					"Are you sure you want to permanently delete your account? Your profile, posts, and comments will be permanently deleted. This action cannot be undone."
				}
				actions={[
					{
						label: "Delete Permanently",
						onPress: handleConfirmDeleteAccount,
						variant: "destructive",
						loading: isDeletingAccount,
					},
					{
						label: "Cancel",
						onPress: () => setIsDeleteAccountDialogOpen(false),
						variant: "outline",
					},
				]}
			/>
		</View>
	);
}
