import { signOut } from "@auth/api";
import { ResubmitVerificationSheet } from "@auth/components/ResubmitVerificationSheet";
import { useAuthStore } from "@auth/store";
import type { IdVerification } from "@auth/types";
import { formatFullLegalName } from "@auth/utils/academic";
import {
	getPostAuthRoute,
	resolveVerificationAccess,
} from "@auth/utils/verification-gate";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
	AlertCircle,
	CheckCircle2,
	LogOut,
	RefreshCw,
	ShieldX,
	UploadCloud,
} from "lucide-react-native";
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

export default function VerificationRejectedScreen() {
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

	const [isResubmitOpen, setIsResubmitOpen] = useState(false);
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
	const reviewedAt = verification?.reviewed_at
		? formatEventDateTime(verification.reviewed_at)
		: null;
	const rejectionReason =
		verification?.rejection_reason?.trim() ||
		(isInstructor
			? "Your faculty credentials could not be verified. Please upload a clear, valid Garcia College of Technology (GCT) Faculty ID."
			: "Your student credentials could not be verified. Please upload a clear, valid Garcia College of Technology (GCT) Student ID.");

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

			if (accessState === "approved" || accessState === "pending") {
				router.replace(getPostAuthRoute(accessState));
				return;
			}

			toast.info(
				"Verification is still rejected. Please resubmit your ID.",
			);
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

	const handleSubmitted = (newVerification: IdVerification) => {
		if (newVerification.status === "approved") {
			router.replace("/(tabs)");
		} else if (newVerification.status === "pending") {
			router.replace("/(auth)/verification-pending");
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
			currentAccessState === "pending"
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
						<View className="flex-row items-center gap-2 border-b-2 border-border bg-destructive px-4 py-2.5">
							<View className="size-2 bg-background" />
							<Text className="font-bold text-2xs tracking-wider text-destructive-solid-foreground uppercase">
								STATUS: VERIFICATION REJECTED
							</Text>
						</View>

						<View className="p-5">
							<View className="mb-4 size-14 items-center justify-center border-2 border-border bg-destructive shadow-neo-xs">
								<ShieldX
									size={26}
									color="#faf9f5"
									strokeWidth={2.4}
								/>
							</View>

							<Text className="font-display text-4xl leading-none tracking-tight text-foreground uppercase">
								VERIFICATION REJECTED
							</Text>

							<Text className="mt-3 font-mono text-xs leading-relaxed text-muted-foreground">
								Access to Impulse requires an approved {idLabel}
								. Review the note below and submit a new photo
								to re-enter the review queue.
							</Text>

							<View className="mt-4 border-2 border-destructive bg-destructive-subtle p-3.5 shadow-neo-xs">
								<View className="flex-row items-center gap-1.5">
									<AlertCircle
										size={14}
										color="#ff2a00"
										strokeWidth={2.5}
									/>
									<Text className="font-bold text-2xs tracking-wider text-destructive uppercase">
										REVIEWER NOTE
									</Text>
								</View>
								<Text className="mt-1.5 font-mono text-xs leading-relaxed text-foreground">
									{rejectionReason}
								</Text>
							</View>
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
									REQUESTED ROLE
								</Text>
								<Text className="font-bold text-xs text-foreground">
									{isInstructor ? "Instructor" : "Student"}
								</Text>
							</View>

							{reviewedAt ? (
								<View className="flex-row items-center justify-between border-b border-border/20 px-4 py-3">
									<Text className="font-mono text-xs text-muted-foreground uppercase">
										REVIEWED
									</Text>
									<Text className="font-bold text-xs text-foreground">
										{reviewedAt}
									</Text>
								</View>
							) : null}

							<View className="flex-row items-center justify-between px-4 py-3">
								<Text className="font-mono text-xs text-muted-foreground uppercase">
									STATUS
								</Text>
								<View className="border-2 border-border bg-destructive px-2 py-0.5">
									<Text className="font-bold text-3xs tracking-wider text-destructive-solid-foreground uppercase">
										REJECTED
									</Text>
								</View>
							</View>
						</View>
					</View>

					<View className="gap-2.5 border-2 border-border bg-surface p-4 shadow-neo-xs">
						<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
							RESUBMISSION CHECKLIST
						</Text>
						<View className="gap-2">
							{[
								`Capture the front of a valid ${idLabel}.`,
								"Avoid glare, shadows, cropping, or motion blur.",
								"Ensure your legal first and last name match the card.",
							].map((item) => (
								<View
									key={item}
									className="flex-row items-start gap-2">
									<CheckCircle2
										size={14}
										color="#000000"
										strokeWidth={2.3}
										className="mt-0.5 shrink-0"
									/>
									<Text className="flex-1 font-mono text-xs leading-relaxed text-muted-foreground">
										{item}
									</Text>
								</View>
							))}
						</View>
					</View>

					<View className="gap-3">
						<NeoButton
							variant="destructive"
							size="lg"
							className="h-13 w-full"
							disabled={isChecking || isSigningOut}
							onPress={() => {
								triggerHaptic();
								setIsResubmitOpen(true);
							}}
							startContent={
								<UploadCloud
									size={18}
									color="#faf9f5"
									strokeWidth={2.4}
								/>
							}>
							RESUBMIT ID DOCUMENT
						</NeoButton>

						<View className="flex-row gap-3">
							<NeoButton
								variant="outline"
								size="md"
								className="h-12 flex-1 bg-surface"
								loading={isChecking}
								disabled={isChecking || isSigningOut}
								onPress={() => void handleCheckStatus()}
								startContent={
									<RefreshCw
										size={15}
										color="#000000"
										strokeWidth={2.4}
									/>
								}>
								CHECK STATUS
							</NeoButton>

							<NeoButton
								variant="outline"
								size="md"
								className="h-12 flex-1 bg-surface"
								loading={isSigningOut}
								disabled={isChecking || isSigningOut}
								onPress={() => void handleSignOut()}
								startContent={
									<LogOut
										size={15}
										color="#000000"
										strokeWidth={2.4}
									/>
								}>
								SIGN OUT
							</NeoButton>
						</View>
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

			<ResubmitVerificationSheet
				open={isResubmitOpen}
				onOpenChange={setIsResubmitOpen}
				onSubmitted={handleSubmitted}
			/>
		</View>
	);
}
