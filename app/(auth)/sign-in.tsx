import { useResetPassword } from "@auth/hooks/useResetPassword";
import { useSignIn } from "@auth/hooks/useSignIn";
import { forgotPasswordSchema, signInSchema } from "@auth/schemas";
import { useAuthStore } from "@auth/store";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
	AlertCircle,
	ArrowLeft,
	ArrowRight,
	CheckCircle2,
	Eye,
	EyeOff,
	Lock,
	Mail,
} from "lucide-react-native";
import { useRef, useState } from "react";
import {
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	Text,
	type TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MobileSheet, NeoButton, NeoInput } from "@/components/ui";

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
	const [forgotStatus, setForgotStatus] = useState<
		"idle" | "success" | "error"
	>("idle");
	const [forgotMessage, setForgotMessage] = useState<string | null>(null);

	const signInMutation = useSignIn();
	const resetPasswordMutation = useResetPassword();
	const setSession = useAuthStore((state) => state.setSession);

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

		try {
			const data = await signInMutation.mutateAsync({
				email: validation.data.email,
				password: validation.data.password,
			});
			if (data?.session) {
				setSession(data.session);
				router.replace("/(tabs)");
			}
		} catch (err: unknown) {
			const error = err as Error;
			setErrorMessage(
				error?.message ||
					"Invalid email or password. Please try again.",
			);
		}
	};

	const handleResetPassword = async () => {
		setForgotStatus("idle");
		setForgotMessage(null);

		const validation = forgotPasswordSchema.safeParse({
			email: forgotEmail,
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
			setForgotStatus("success");
			setForgotMessage(
				"Password reset email sent. Check your inbox for the recovery link.",
			);
		} catch (err: unknown) {
			const error = err as Error;
			setForgotStatus("error");
			setForgotMessage(
				error?.message || "Failed to send password reset email.",
			);
		}
	};

	return (
		<View className="flex-1 bg-background">
			<StatusBar style="dark" />
			<KeyboardAvoidingView
				behavior={Platform.OS === "ios" ? "padding" : "height"}
				className="flex-1">
				<ScrollView
					contentContainerStyle={{
						flexGrow: 1,
						paddingTop: Math.max(insets.top, 12) + 8,
						paddingBottom: Math.max(insets.bottom, 16) + 20,
						paddingHorizontal: 20,
					}}
					keyboardShouldPersistTaps="handled"
					showsVerticalScrollIndicator={false}>
					<View className="flex-row items-center justify-between pb-6">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Go back"
							onPress={() => router.back()}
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
							Sign in with your verified GCT student account.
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
								placeholder="student@example.com"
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
											setForgotStatus("idle");
											setForgotMessage(null);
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
									loading={signInMutation.isPending}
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
							New student?{" "}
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
				</ScrollView>
			</KeyboardAvoidingView>

			<MobileSheet
				open={isForgotPasswordOpen}
				onOpenChange={setIsForgotPasswordOpen}
				title="RESET PASSWORD"
				subtitle="Enter your email address to receive a password recovery link.">
				<MobileSheet.Body
					keyboardShouldPersistTaps="handled"
					contentContainerStyle={{ paddingBottom: 12 }}>
					{forgotMessage ? (
						<View
							className={`mb-4 flex-row items-start gap-3 border-2 p-3.5 shadow-neo-xs ${
								forgotStatus === "success"
									? "border-border bg-neo-green/20"
									: "border-destructive bg-destructive/10"
							}`}>
							{forgotStatus === "success" ? (
								<CheckCircle2
									size={18}
									color="#000000"
									strokeWidth={2.4}
									className="mt-0.5 shrink-0"
								/>
							) : (
								<AlertCircle
									size={18}
									color="#ff2a00"
									strokeWidth={2.4}
									className="mt-0.5 shrink-0"
								/>
							)}
							<Text
								className={`flex-1 text-xs leading-relaxed ${
									forgotStatus === "success"
										? "font-bold text-foreground"
										: "font-bold text-destructive"
								}`}>
								{forgotMessage}
							</Text>
						</View>
					) : null}

					<NeoInput
						label="EMAIL ADDRESS"
						placeholder="student@example.com"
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
						onSubmitEditing={handleResetPassword}
						inputWrapperClassName="h-12 bg-surface"
						startContent={
							<Mail size={16} color="#000000" strokeWidth={2.2} />
						}
					/>

					<View className="mt-5 flex-row gap-3">
						<NeoButton
							variant="outline"
							size="md"
							className="h-12 flex-1 bg-surface"
							onPress={() => setIsForgotPasswordOpen(false)}>
							{forgotStatus === "success" ? "DONE" : "CANCEL"}
						</NeoButton>
						<NeoButton
							variant="primary"
							size="md"
							className="h-12 flex-1"
							loading={resetPasswordMutation.isPending}
							onPress={handleResetPassword}>
							{forgotStatus === "success"
								? "RESEND LINK"
								: "SEND LINK"}
						</NeoButton>
					</View>
				</MobileSheet.Body>
			</MobileSheet>
		</View>
	);
}
