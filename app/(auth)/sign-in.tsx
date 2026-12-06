import { useResetPassword } from "@auth/hooks/useResetPassword";
import { useSignIn } from "@auth/hooks/useSignIn";
import { forgotPasswordSchema, signInSchema } from "@auth/schemas";
import { useAuthStore } from "@auth/store";
import {
	getPostAuthRoute,
	resolveVerificationAccess,
} from "@auth/utils/verification-gate";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
	AlertCircle,
	ArrowLeft,
	ArrowRight,
	Eye,
	EyeOff,
	Lock,
	Mail,
	MailCheck,
	RefreshCw,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, type TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	KeyboardAwareScrollView,
	MobileSheet,
	NeoButton,
	NeoInput,
} from "@/components/ui";
import { LAYOUT_WIDTHS } from "@/lib/responsive";

const RESEND_COOLDOWN_SECONDS = 30;

export default function SignInScreen() {
	const insets = useSafeAreaInsets();
	const passwordInputRef = useRef<TextInput>(null);

	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [fieldErrors, setFieldErrors] = useState<{
		email?: string;
		password?: string;
	}>({});

	const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
	const [forgotEmail, setForgotEmail] = useState("");
	const [forgotSentEmail, setForgotSentEmail] = useState<string | null>(null);
	const [forgotStatus, setForgotStatus] = useState<
		"idle" | "success" | "error"
	>("idle");
	const [forgotMessage, setForgotMessage] = useState<string | null>(null);
	const [resendCooldown, setResendCooldown] = useState(0);
	const [resendCount, setResendCount] = useState(0);

	const signInMutation = useSignIn();
	const resetPasswordMutation = useResetPassword();
	const setSession = useAuthStore((state) => state.setSession);
	const [isCompletingSignIn, setIsCompletingSignIn] = useState(false);

	useEffect(() => {
		if (!isForgotPasswordOpen || resendCooldown <= 0) return;
		const timer = setInterval(() => {
			setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
		}, 1000);
		return () => clearInterval(timer);
	}, [isForgotPasswordOpen, resendCooldown]);

	const handleSignIn = async () => {
		setErrorMessage(null);
		setFieldErrors({});

		const validation = signInSchema.safeParse({
			email,
			password,
		});

		if (!validation.success) {
			const formatted = validation.error.flatten().fieldErrors;
			setFieldErrors({
				email: formatted.email?.[0],
				password: formatted.password?.[0],
			});
			setErrorMessage(
				validation.error.issues[0]?.message ||
					"Please check your inputs.",
			);
			return;
		}

		setIsCompletingSignIn(true);
		try {
			const data = await signInMutation.mutateAsync({
				email: validation.data.email,
				password: validation.data.password,
			});
			if (data?.session) {
				setSession(data.session);
				const { profile, verification } = await useAuthStore
					.getState()
					.syncUserData(data.session.user.id, true);
				const state = useAuthStore.getState();
				const accessState = resolveVerificationAccess({
					session: data.session,
					isLoading: false,
					loadedUserId: state.loadedUserId,
					syncError: state.syncError,
					profile,
					verification,
				});
				router.replace(getPostAuthRoute(accessState));
			}
		} catch (err: unknown) {
			const error = err as Error;
			setErrorMessage(
				error?.message ||
					"Invalid email or password. Please try again.",
			);
		} finally {
			setIsCompletingSignIn(false);
		}
	};

	const handleResetPassword = async (overrideEmail?: string) => {
		setForgotMessage(null);

		const targetEmail = overrideEmail ?? forgotEmail;
		const validation = forgotPasswordSchema.safeParse({
			email: targetEmail,
		});
		if (!validation.success) {
			setForgotStatus("error");
			setForgotMessage(
				validation.error.issues[0]?.message || "Invalid email address.",
			);
			return;
		}

		try {
			await resetPasswordMutation.mutateAsync(validation.data.email);
			if (Platform.OS !== "web") {
				void Haptics.notificationAsync(
					Haptics.NotificationFeedbackType.Success,
				).catch(() => {});
			}
			setForgotSentEmail(validation.data.email);
			setForgotStatus("success");
			setResendCooldown(RESEND_COOLDOWN_SECONDS);
			setResendCount((prev) => prev + 1);
		} catch (err: unknown) {
			const error = err as Error;
			if (Platform.OS !== "web") {
				void Haptics.notificationAsync(
					Haptics.NotificationFeedbackType.Error,
				).catch(() => {});
			}
			setForgotStatus("error");
			setForgotMessage(
				error?.message || "Failed to send password reset email.",
			);
		}
	};

	return (
		<View className="flex-1 bg-background">
			<StatusBar style="dark" />
			<KeyboardAwareScrollView
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: Math.max(insets.top, 12) + 8,
					paddingBottom: Math.max(insets.bottom, 16) + 20,
					paddingHorizontal: 20,
					maxWidth: LAYOUT_WIDTHS.authCard,
					width: "100%",
					alignSelf: "center",
				}}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}>
				<View className="flex-row items-center justify-between pb-6">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Go back"
						onPress={() => {
							if (router.canGoBack()) {
								router.back();
							} else {
								router.replace("/(onboarding)/onboarding");
							}
						}}
						hitSlop={6}
						className="size-12 items-center justify-center border-2 border-border bg-surface shadow-neo-sm active:translate-x-0.5 active:translate-y-0.5 active:shadow-none">
						<ArrowLeft
							size={20}
							color="#000000"
							strokeWidth={2.5}
						/>
					</Pressable>

					<Text className="font-ndot-caps text-xl tracking-tight text-foreground uppercase">
						IMPULSE<Text className="text-destructive">.</Text>
					</Text>
				</View>

				<View className="pb-6">
					<Text className="font-display text-4xl leading-none tracking-tight text-foreground uppercase">
						SIGN IN
					</Text>
					<Text className="mt-2 font-mono text-xs leading-relaxed text-muted-foreground">
						Sign in with your verified GCT account.
					</Text>
				</View>

				{errorMessage ? (
					<View className="mb-5 flex-row items-start gap-3 border-2 border-destructive bg-destructive/10 p-3.5 shadow-neo-xs">
						<AlertCircle
							size={18}
							color="#ff2a00"
							strokeWidth={2.4}
							className="mt-0.5 shrink-0"
						/>
						<Text className="flex-1 font-bold text-xs leading-relaxed text-destructive">
							{errorMessage}
						</Text>
					</View>
				) : null}

				<View className="border-2 border-border bg-card p-5 shadow-neo">
					<View className="gap-5">
						<NeoInput
							label="EMAIL ADDRESS"
							placeholder="you@example.com"
							value={email}
							onChangeText={(text) => {
								setEmail(text);
								if (fieldErrors.email) {
									setFieldErrors((prev) => ({
										...prev,
										email: undefined,
									}));
								}
							}}
							autoCapitalize="none"
							autoCorrect={false}
							autoComplete="email"
							keyboardType="email-address"
							returnKeyType="next"
							onSubmitEditing={() =>
								passwordInputRef.current?.focus()
							}
							error={fieldErrors.email}
							inputWrapperClassName="h-12 bg-surface"
							startContent={
								<Mail
									size={16}
									color="#000000"
									strokeWidth={2.2}
								/>
							}
						/>

						<View>
							<View className="mb-1.5 flex-row items-center justify-between">
								<Text className="font-bold text-xs tracking-wider text-muted-foreground uppercase">
									PASSWORD
								</Text>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Forgot password"
									onPress={() => {
										setForgotEmail(email);
										setForgotSentEmail(null);
										setForgotStatus("idle");
										setForgotMessage(null);
										setResendCooldown(0);
										setResendCount(0);
										setIsForgotPasswordOpen(true);
									}}
									hitSlop={10}
									className="py-1 active:opacity-70">
									<Text className="font-bold text-xs text-foreground underline">
										FORGOT PASSWORD?
									</Text>
								</Pressable>
							</View>

							<NeoInput
								ref={passwordInputRef}
								placeholder="Enter your password"
								value={password}
								onChangeText={(text) => {
									setPassword(text);
									if (fieldErrors.password) {
										setFieldErrors((prev) => ({
											...prev,
											password: undefined,
										}));
									}
								}}
								secureTextEntry={!showPassword}
								autoCapitalize="none"
								autoCorrect={false}
								autoComplete="password"
								returnKeyType="done"
								onSubmitEditing={handleSignIn}
								error={fieldErrors.password}
								inputWrapperClassName="h-12 bg-surface"
								startContent={
									<Lock
										size={16}
										color="#000000"
										strokeWidth={2.2}
									/>
								}
								endContent={
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={
											showPassword
												? "Hide password"
												: "Show password"
										}
										onPress={() =>
											setShowPassword(!showPassword)
										}
										hitSlop={12}
										className="size-8 items-center justify-center active:opacity-70">
										{showPassword ? (
											<EyeOff
												size={17}
												strokeWidth={2.2}
												color="#000000"
											/>
										) : (
											<Eye
												size={17}
												strokeWidth={2.2}
												color="#4c4546"
											/>
										)}
									</Pressable>
								}
							/>
						</View>

						<View className="pt-1">
							<NeoButton
								variant="primary"
								size="lg"
								className="h-13 w-full"
								loading={
									signInMutation.isPending ||
									isCompletingSignIn
								}
								onPress={handleSignIn}
								endContent={
									<ArrowRight
										size={18}
										color="#faf9f5"
										strokeWidth={2.5}
									/>
								}>
								SIGN IN
							</NeoButton>
						</View>
					</View>
				</View>

				<View className="mt-auto flex-row items-center justify-center pt-8">
					<Text className="font-mono text-xs text-muted-foreground">
						New to Impulse?{" "}
					</Text>
					<Pressable
						accessibilityRole="button"
						onPress={() => router.push("/(auth)/sign-up")}
						hitSlop={8}
						className="min-h-12 justify-center px-1 active:opacity-70">
						<Text className="font-bold text-xs tracking-wider text-foreground uppercase underline">
							CREATE ACCOUNT →
						</Text>
					</Pressable>
				</View>
			</KeyboardAwareScrollView>

			<MobileSheet
				open={isForgotPasswordOpen}
				onOpenChange={setIsForgotPasswordOpen}
				title={
					forgotStatus === "success"
						? "CHECK YOUR INBOX"
						: "RESET PASSWORD"
				}
				subtitle={
					forgotStatus === "success"
						? undefined
						: "Enter your email address to receive a password recovery link."
				}>
				<MobileSheet.Body
					keyboardShouldPersistTaps="handled"
					contentContainerStyle={{ paddingBottom: 12 }}>
					{forgotStatus === "success" && forgotSentEmail ? (
						<Animated.View
							entering={FadeInDown.duration(180)}
							className="gap-4">
							<View className="flex-row items-start gap-3.5">
								<View className="size-12 shrink-0 items-center justify-center border-2 border-border bg-neo-green shadow-neo-xs">
									<MailCheck
										size={22}
										color="#000000"
										strokeWidth={2.4}
									/>
								</View>
								<View className="flex-1">
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										{resendCount > 1
											? "RECOVERY LINK RESENT"
											: "RECOVERY LINK SENT"}
									</Text>
									<Text className="mt-1 font-mono text-xs leading-relaxed text-muted-foreground">
										Open the email on this device and tap
										the link to choose a new password.
									</Text>
								</View>
							</View>

							<View className="border-2 border-border bg-surface px-3.5 py-2.5">
								<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
									SENT TO
								</Text>
								<Text
									numberOfLines={1}
									className="mt-0.5 font-bold text-xs text-foreground">
									{forgotSentEmail}
								</Text>
							</View>

							<View className="gap-2 border-l border-border/30 pl-3">
								<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
									1. Check your inbox or spam folder.
								</Text>
								<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
									2. Tap the recovery link to return to
									Impulse.
								</Text>
								<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
									3. Set your new password to sign back in.
								</Text>
							</View>

							<View className="mt-1 flex-row gap-3">
								<NeoButton
									variant="outline"
									size="md"
									className="h-12 flex-1 bg-surface"
									disabled={resendCooldown > 0}
									loading={resetPasswordMutation.isPending}
									onPress={() =>
										void handleResetPassword(
											forgotSentEmail,
										)
									}
									startContent={
										<RefreshCw
											size={14}
											color="#000000"
											strokeWidth={2.4}
										/>
									}>
									{resendCooldown > 0
										? `RESEND (${resendCooldown}S)`
										: "RESEND"}
								</NeoButton>
								<NeoButton
									variant="primary"
									size="md"
									className="h-12 flex-1"
									onPress={() =>
										setIsForgotPasswordOpen(false)
									}>
									DONE
								</NeoButton>
							</View>

							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Use a different email address"
								hitSlop={8}
								onPress={() => {
									setForgotStatus("idle");
									setForgotMessage(null);
									setResendCooldown(0);
									setResendCount(0);
								}}
								className="self-center py-1 active:opacity-70">
								<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase underline">
									USE A DIFFERENT EMAIL
								</Text>
							</Pressable>
						</Animated.View>
					) : (
						<>
							{forgotMessage ? (
								<View className="mb-4 flex-row items-start gap-3 border-2 border-destructive bg-destructive/10 p-3.5 shadow-neo-xs">
									<AlertCircle
										size={18}
										color="#ff2a00"
										strokeWidth={2.4}
										className="mt-0.5 shrink-0"
									/>
									<Text className="flex-1 font-bold text-xs leading-relaxed text-destructive">
										{forgotMessage}
									</Text>
								</View>
							) : null}

							<NeoInput
								label="EMAIL ADDRESS"
								placeholder="you@example.com"
								value={forgotEmail}
								onChangeText={(text) => {
									setForgotEmail(text);
									if (forgotStatus === "error") {
										setForgotStatus("idle");
										setForgotMessage(null);
									}
								}}
								autoCapitalize="none"
								autoCorrect={false}
								autoComplete="email"
								keyboardType="email-address"
								returnKeyType="send"
								onSubmitEditing={() =>
									void handleResetPassword()
								}
								inputWrapperClassName="h-12 bg-surface"
								startContent={
									<Mail
										size={16}
										color="#000000"
										strokeWidth={2.2}
									/>
								}
							/>

							<View className="mt-5 flex-row gap-3">
								<NeoButton
									variant="outline"
									size="md"
									className="h-12 flex-1 bg-surface"
									onPress={() =>
										setIsForgotPasswordOpen(false)
									}>
									CANCEL
								</NeoButton>
								<NeoButton
									variant="primary"
									size="md"
									className="h-12 flex-1"
									loading={resetPasswordMutation.isPending}
									onPress={() => void handleResetPassword()}>
									SEND LINK
								</NeoButton>
							</View>
						</>
					)}
				</MobileSheet.Body>
			</MobileSheet>
		</View>
	);
}
