import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Haptics from "expo-haptics";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Bug, Check, ExternalLink, Wrench, X } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import {
	SafeAreaProvider,
	useSafeAreaInsets,
} from "react-native-safe-area-context";

import { useThemeColors } from "@/theme";

import { NeoButton } from "./NeoButton";

function WipNoticeBackdrop({ children }: { children: React.ReactNode }) {
	const insets = useSafeAreaInsets();
	return (
		<View
			style={{
				paddingTop: insets.top + 16,
				paddingBottom: insets.bottom + 16,
			}}
			className="flex-1 items-center justify-center bg-black/60 px-5">
			{children}
		</View>
	);
}

export const WIP_NOTICE_STORAGE_KEY = "app_wip_notice_dismissed_v1";
export const IMPULSE_GITHUB_URL = "https://github.com/itedeptgct/impulse";

let dismissedForSession = false;

interface WipNoticeDialogProps {
	/** Delay displaying the dialog when another blocking modal (e.g. session expired) is active. */
	suppressed?: boolean;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function WipNoticeDialog({ suppressed = false }: WipNoticeDialogProps) {
	const [visible, setVisible] = useState(false);
	const [dontShowAgain, setDontShowAgain] = useState(false);
	const colors = useThemeColors();

	const appVersion = Constants.expoConfig?.version ?? "1.0.0";

	useEffect(() => {
		if (suppressed || dismissedForSession) return;
		let cancelled = false;
		let showTimer: ReturnType<typeof setTimeout> | null = null;

		const checkDismissed = async () => {
			try {
				const dismissed = await AsyncStorage.getItem(
					WIP_NOTICE_STORAGE_KEY,
				);
				if (
					!cancelled &&
					!dismissedForSession &&
					dismissed !== "true"
				) {
					showTimer = setTimeout(() => {
						if (!cancelled && !dismissedForSession) {
							setVisible(true);
						}
					}, 350);
				}
			} catch {
				if (!cancelled && !dismissedForSession) {
					setVisible(true);
				}
			}
		};

		void checkDismissed();

		return () => {
			cancelled = true;
			if (showTimer) {
				clearTimeout(showTimer);
			}
		};
	}, [suppressed]);

	const handleClose = useCallback(async () => {
		dismissedForSession = true;
		triggerHaptic();
		setVisible(false);
		if (dontShowAgain) {
			try {
				await AsyncStorage.setItem(WIP_NOTICE_STORAGE_KEY, "true");
			} catch {
				// Ignore storage failures so dismissal never blocks the user
			}
		}
	}, [dontShowAgain]);

	const handleOpenGitHub = useCallback(async () => {
		triggerHaptic();
		try {
			if (Platform.OS === "web") {
				await Linking.openURL(IMPULSE_GITHUB_URL);
				return;
			}
			await WebBrowser.openBrowserAsync(IMPULSE_GITHUB_URL);
		} catch {
			await Linking.openURL(IMPULSE_GITHUB_URL).catch(() => {});
		}
	}, []);

	if (!visible || suppressed) {
		return null;
	}

	return (
		<Modal
			visible={visible}
			transparent
			animationType="fade"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={() => {
				void handleClose();
			}}>
			<SafeAreaProvider>
				<WipNoticeBackdrop>
					<Animated.View
						entering={FadeIn.duration(180)}
						className="w-full max-w-md border-2 border-border bg-background shadow-neo-lg">
						{/* Top Status Strip */}
						<View className="flex-row items-center justify-between border-b-2 border-border bg-neo-yellow px-4 py-2.5">
							<View className="flex-row items-center gap-2">
								<Wrench
									size={15}
									color={colors.inkOnAccent}
									strokeWidth={2.5}
								/>
								<Text className="font-bold text-xs tracking-wider text-neo-ink uppercase">
									WORK IN PROGRESS
								</Text>
							</View>
							<View className="flex-row items-center gap-2">
								<View className="border border-border bg-background px-1.5 py-0.5">
									<Text className="font-code text-3xs text-foreground">
										v{appVersion}
									</Text>
								</View>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Close dialog"
									hitSlop={8}
									onPress={() => {
										void handleClose();
									}}
									className="size-7 items-center justify-center border-2 border-border bg-surface active:translate-x-px active:translate-y-px">
									<X
										size={14}
										color={colors.foreground}
										strokeWidth={2.6}
									/>
								</Pressable>
							</View>
						</View>

						{/* Dialog Body */}
						<View className="p-5">
							<Text className="font-display text-2xl leading-none tracking-tight text-foreground uppercase">
								IMPULSE IS STILL BEING BUILT
							</Text>
							<Text className="mt-2.5 font-mono text-xs leading-relaxed text-muted-foreground">
								You&apos;re using an early build of Impulse.
								Things may shift, break, or look rough around
								the edges as we ship updates.
							</Text>

							{/* GitHub Issue Link Card */}
							<Pressable
								accessibilityRole="link"
								accessibilityLabel="Report issues on GitHub at github.com/itedeptgct/impulse"
								onPress={() => {
									void handleOpenGitHub();
								}}
								className="mt-4 flex-row items-center justify-between gap-3 border-2 border-border bg-surface p-3.5 shadow-neo-xs active:translate-x-px active:translate-y-px">
								<View className="min-w-0 flex-1 flex-row items-center gap-3">
									<View className="size-10 shrink-0 items-center justify-center border-2 border-border bg-primary">
										<Bug
											size={18}
											color={colors.primaryForeground}
											strokeWidth={2.4}
										/>
									</View>
									<View className="min-w-0 flex-1">
										<Text className="font-bold text-xs tracking-wide text-foreground uppercase">
											REPORT ISSUES ON GITHUB
										</Text>
										<Text
											numberOfLines={1}
											className="mt-0.5 font-code text-2xs text-muted-foreground">
											github.com/itedeptgct/impulse
										</Text>
									</View>
								</View>
								<ExternalLink
									size={16}
									color={colors.foreground}
									strokeWidth={2.4}
								/>
							</Pressable>

							{/* Don't Show Again Checkbox */}
							<Pressable
								accessibilityRole="checkbox"
								accessibilityState={{ checked: dontShowAgain }}
								accessibilityLabel="Don't show this again"
								onPress={() => {
									triggerHaptic();
									setDontShowAgain((prev) => !prev);
								}}
								className="mt-4 flex-row items-center gap-2.5 py-1">
								<View
									className={`size-5 items-center justify-center border-2 border-border ${
										dontShowAgain
											? "bg-primary"
											: "bg-surface"
									}`}>
									{dontShowAgain ? (
										<Check
											size={13}
											color={colors.primaryForeground}
											strokeWidth={3}
										/>
									) : null}
								</View>
								<Text className="font-mono text-xs text-foreground">
									Don&apos;t show this again
								</Text>
							</Pressable>

							{/* Action Footer */}
							<View className="mt-5 border-t-2 border-border pt-4">
								<NeoButton
									variant="primary"
									size="lg"
									className="w-full"
									onPress={() => {
										void handleClose();
									}}>
									GOT IT
								</NeoButton>
							</View>
						</View>
					</Animated.View>
				</WipNoticeBackdrop>
			</SafeAreaProvider>
		</Modal>
	);
}
