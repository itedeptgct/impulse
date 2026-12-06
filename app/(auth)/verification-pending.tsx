import { signOut } from "@auth/api";
import { useAuthStore } from "@auth/store";
import { formatFullLegalName } from "@auth/utils/academic";
import {
	getPostAuthRoute,
	resolveVerificationAccess,
} from "@auth/utils/verification-gate";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Clock, LogOut, RefreshCw } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
	AppState,
	Platform,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";
import Animated, {
	FadeIn,
	FadeInDown,
	useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NeoButton } from "@/components/ui";
import { formatEventDateTime } from "@/lib/date";
import { LAYOUT_WIDTHS } from "@/lib/responsive";
import { toast } from "@/lib/toast";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
			() => {},
		);
	}
};

export default function VerificationPendingScreen() {
	const insets = useSafeAreaInsets();
	const queryClient = useQueryClient();
	const reduceMotion = useReducedMotion();

	const session = useAuthStore((state) => state.session);
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);
	const isLoading = useAuthStore((state) => state.isLoading);
	const loadedUserId = useAuthStore((state) => state.loadedUserId);
	const syncError = useAuthStore((state) => state.syncError);
	const refreshUserData = useAuthStore((state) => state.refreshUserData);
	const clearSession = useAuthStore((state) => state.clearSession);

	const [isChecking, setIsChecking] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);

	useEffect(() => {
		const subscription = AppState.addEventListener(
			"change",
			(nextState) => {
				if (
					nextState === "active" &&
					useAuthStore.getState().user?.id
				) {
					void useAuthStore.getState().refreshUserData();
				}
			},
		);
		return () => {
			subscription.remove();
		};
	}, []);

	const isInstructor =
		verification?.requested_account_type === "instructor" ||
		profile?.account_type === "instructor";
	const idLabel = isInstructor ? "GCT Faculty ID" : "GCT Student ID";
	const accountEmail = profile?.email || user?.email || "Registered account";
	const legalName = formatFullLegalName(
		profile?.first_name,
		profile?.last_name,
	);
	const submittedAt = verification?.created_at
		? formatEventDateTime(verification.created_at)
		: null;

	const handleCheckStatus = async () => {
		triggerHaptic();
		setIsChecking(true);
		try {
			await refreshUserData();
			const nextState = useAuthStore.getState();
			const accessState = resolveVerificationAccess({
				session: nextState.session,
				isLoading: nextState.isLoading,
				loadedUserId: nextState.loadedUserId,
				syncError: nextState.syncError,
				profile: nextState.profile,
				verification: nextState.verification,
			});

			if (accessState === "approved" || accessState === "rejected") {
				router.replace(getPostAuthRoute(accessState));
				return;
			}

			toast.info("Still pending review. We'll email you once approved.");
		} finally {
			setIsChecking(false);
		}
	};

	const handleSignOut = async () => {
		triggerHaptic();
		setIsSigningOut(true);
		try {
			await signOut();
			queryClient.clear();
			clearSession();
			router.replace("/(onboarding)/onboarding");
		} catch {
			clearSession();
			router.replace("/(onboarding)/onboarding");
		} finally {
			setIsSigningOut(false);
		}
	};

	const currentAccessState = resolveVerificationAccess({
		session,
		isLoading,
		loadedUserId,
		syncError,
		profile,
		verification,
	});

	useEffect(() => {
		if (
			currentAccessState === "approved" ||
			currentAccessState === "rejected"
		) {
			router.replace(getPostAuthRoute(currentAccessState));
		}
	}, [currentAccessState]);

	return (
		<View className="flex-1 bg-background">
			<StatusBar style="dark" />
			<ScrollView
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: Math.max(insets.top, 12) + 8,
					paddingBottom: Math.max(insets.bottom, 16) + 24,
					paddingHorizontal: 20,
					maxWidth: LAYOUT_WIDTHS.authCard,
					width: "100%",
					alignSelf: "center",
				}}
				showsVerticalScrollIndicator={false}>
				<View className="flex-row items-center justify-end pb-6">
					<Text className="font-ndot-caps text-xl tracking-tight text-foreground uppercase">
						IMPULSE<Text className="text-destructive">.</Text>
					</Text>
				</View>

				<Animated.View
					entering={
						reduceMotion
							? FadeIn.duration(160)
							: FadeInDown.duration(220)
					}
					className="my-auto gap-5">
					<View className="border-2 border-border bg-card shadow-neo">
						<View className="flex-row items-center gap-2 border-b-2 border-border bg-neo-yellow px-4 py-2.5">
							<View className="size-2 bg-primary" />
							<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
								STATUS: PENDING ADMIN APPROVAL
							</Text>
						</View>

						<View className="p-5">
							<View className="mb-4 size-14 items-center justify-center border-2 border-border bg-neo-yellow shadow-neo-xs">
								<Clock
									size={26}
									color="#000000"
									strokeWidth={2.4}
								/>
							</View>

							<Text className="font-display text-4xl leading-none tracking-tight text-foreground uppercase">
								VERIFICATION PENDING
							</Text>

							<Text className="mt-3 font-mono text-xs leading-relaxed text-muted-foreground">
								{isInstructor
									? "Your GCT Faculty ID is in the queue. Administrators manually verify faculty credentials before unlocking workspace access."
									: "Your GCT Student ID is in the queue. Administrators manually verify every student account before unlocking Impulse."}
							</Text>
						</View>

						<View className="border-t-2 border-border bg-surface">
							<View className="flex-row items-center justify-between border-b border-border/20 px-4 py-3">
								<Text className="font-mono text-xs text-muted-foreground uppercase">
									ACCOUNT
								</Text>
								<Text
									numberOfLines={1}
									className="ml-4 shrink font-bold text-xs text-foreground">
									{accountEmail}
								</Text>
							</View>

							{profile?.username ? (
								<View className="flex-row items-center justify-between border-b border-border/20 px-4 py-3">
									<Text className="font-mono text-xs text-muted-foreground uppercase">
										HANDLE
									</Text>
									<Text className="font-bold text-xs text-foreground">
										@{profile.username}
									</Text>
								</View>
							) : null}

							{legalName ? (
								<View className="flex-row items-center justify-between border-b border-border/20 px-4 py-3">
									<Text className="font-mono text-xs text-muted-foreground uppercase">
										LEGAL NAME
									</Text>
									<Text
										numberOfLines={1}
										className="ml-4 shrink font-bold text-xs text-foreground">
										{legalName}
									</Text>
								</View>
							) : null}

							<View className="flex-row items-center justify-between border-b border-border/20 px-4 py-3">
								<Text className="font-mono text-xs text-muted-foreground uppercase">
									DOCUMENT
								</Text>
								<Text className="font-bold text-xs text-foreground">
									{idLabel}
								</Text>
							</View>

							{submittedAt ? (
								<View className="flex-row items-center justify-between border-b border-border/20 px-4 py-3">
									<Text className="font-mono text-xs text-muted-foreground uppercase">
										SUBMITTED
									</Text>
									<Text className="font-bold text-xs text-foreground">
										{submittedAt}
									</Text>
								</View>
							) : null}

							<View className="flex-row items-center justify-between px-4 py-3">
								<Text className="font-mono text-xs text-muted-foreground uppercase">
									TYPICAL REVIEW
								</Text>
								<Text className="font-bold text-xs text-foreground">
									Within 24 hours
								</Text>
							</View>
						</View>
					</View>

					<View className="gap-2.5 border-2 border-border bg-surface p-4 shadow-neo-xs">
						<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
							WHAT HAPPENS NEXT
						</Text>
						<View className="gap-2">
							<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
								1. Admins verify your {idLabel} against your
								legal name.
							</Text>
							<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
								2. We&apos;ll email you when your decision is
								ready, or check live below.
							</Text>
							<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
								3. Once approved, you&apos;ll unlock Impulse
								with a quick setup and workspace tour.
							</Text>
						</View>
					</View>

					<View className="gap-3">
						<NeoButton
							variant="primary"
							size="lg"
							className="h-13 w-full"
							loading={isChecking}
							disabled={isChecking || isSigningOut}
							onPress={() => void handleCheckStatus()}
							startContent={
								<RefreshCw
									size={16}
									color="#faf9f5"
									strokeWidth={2.4}
								/>
							}>
							CHECK APPROVAL STATUS
						</NeoButton>

						<NeoButton
							variant="outline"
							size="lg"
							className="h-12 w-full bg-surface"
							loading={isSigningOut}
							disabled={isChecking || isSigningOut}
							onPress={() => void handleSignOut()}
							startContent={
								<LogOut
									size={16}
									color="#000000"
									strokeWidth={2.4}
								/>
							}>
							SIGN OUT
						</NeoButton>
					</View>

					<View className="flex-row items-center justify-center gap-4 pt-1">
						<Pressable
							accessibilityRole="link"
							onPress={() => router.push("/legal/terms")}
							className="py-1 active:opacity-70">
							<Text className="font-mono text-2xs text-muted-foreground uppercase underline">
								Terms
							</Text>
						</Pressable>
						<Pressable
							accessibilityRole="link"
							onPress={() => router.push("/legal/privacy")}
							className="py-1 active:opacity-70">
							<Text className="font-mono text-2xs text-muted-foreground uppercase underline">
								Privacy
							</Text>
						</Pressable>
					</View>
				</Animated.View>
			</ScrollView>
		</View>
	);
}
