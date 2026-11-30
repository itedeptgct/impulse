import { signOut } from "@auth/api";
import { PasswordRequirementsList } from "@auth/components/PasswordRequirementsList";
import { useUpdatePassword } from "@auth/hooks/useUpdatePassword";
import { resetPasswordSchema } from "@auth/schemas";
import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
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
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NeoButton, NeoInput } from "@/components/ui";
import { toast } from "@/lib/toast";

export default function ResetPasswordScreen() {
	const insets = useSafeAreaInsets();
	const confirmPasswordRef = useRef<TextInput>(null);

	const session = useAuthStore((state) => state.session);
	const setPasswordRecovery = useAuthStore(
		(state) => state.setPasswordRecovery,
	);
	const clearSession = useAuthStore((state) => state.clearSession);

	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [showConfirmPassword, setShowConfirmPassword] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [fieldErrors, setFieldErrors] = useState<{
		password?: string;
		confirmPassword?: string;
	}>({});
	const [isComplete, setIsComplete] = useState(false);

	const updatePasswordMutation = useUpdatePassword();

	const handleCancel = async () => {
		setPasswordRecovery(false);
		try {
			await signOut();
		} catch {
			clearSession();
		}
		router.replace("/(auth)/sign-in");
	};

	const handleSubmit = async () => {
		setErrorMessage(null);
		setFieldErrors({});

		const validation = resetPasswordSchema.safeParse({
			password,
			confirmPassword,
		});

		if (!validation.success) {
			const formatted = validation.error.flatten().fieldErrors;
			setFieldErrors({
				password: formatted.password?.[0],
				confirmPassword: formatted.confirmPassword?.[0],
			});
			setErrorMessage(
				validation.error.issues[0]?.message ||
					"Please check your new password.",
			);
			return;
		}

		try {
			await updatePasswordMutation.mutateAsync(validation.data.password);
			if (Platform.OS !== "web") {
				void Haptics.notificationAsync(
					Haptics.NotificationFeedbackType.Success,
				).catch(() => {});
			}
			setPasswordRecovery(false);
			setIsComplete(true);
			toast.success("Your password has been updated.", "Password Reset");
		} catch (err: unknown) {
			const error = err as Error;
			if (Platform.OS !== "web") {
				void Haptics.notificationAsync(
					Haptics.NotificationFeedbackType.Error,
				).catch(() => {});
			}
			setErrorMessage(
				error?.message ||
					"Failed to update password. Please request a new recovery link.",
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
						maxWidth: 460,
						width: "100%",
						alignSelf: "center",
					}}
					keyboardShouldPersistTaps="handled"
					showsVerticalScrollIndicator={false}>
					<View className="flex-row items-center justify-between pb-6">
						{!isComplete ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Cancel password reset"
								onPress={handleCancel}
								hitSlop={6}
								className="size-12 items-center justify-center border-2 border-border bg-surface shadow-neo-sm active:translate-x-0.5 active:translate-y-0.5 active:shadow-none">
								<ArrowLeft
									size={20}
									color="#000000"
									strokeWidth={2.5}
								/>
							</Pressable>
						) : (
							<View className="size-12" />
						)}

						<Text className="font-ndot-caps text-xl tracking-tight text-foreground uppercase">
							IMPULSE<Text className="text-destructive">.</Text>
						</Text>
					</View>

					{isComplete ? (
						<Animated.View
							entering={FadeInDown.duration(220)}
							className="my-auto border-2 border-border bg-card p-6 shadow-neo">
							<View className="mb-4 size-14 items-center justify-center border-2 border-border bg-neo-green shadow-neo-sm">
								<CheckCircle2
									size={28}
									color="#000000"
									strokeWidth={2.4}
								/>
							</View>
							<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
								PASSWORD UPDATED
							</Text>
							<Text className="mt-3 font-mono text-xs leading-relaxed text-muted-foreground">
								Your password has been reset successfully. You
								are signed in and ready to continue.
							</Text>

							<View className="mt-5 border-2 border-border bg-surface">
								{session?.user?.email ? (
									<View className="border-b-2 border-border px-3.5 py-2.5">
										<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
											ACCOUNT
										</Text>
										<Text
											numberOfLines={1}
											className="mt-0.5 font-bold text-xs text-foreground">
											{session.user.email}
										</Text>
									</View>
								) : null}
								<View className="flex-row items-center justify-between px-3.5 py-2.5">
									<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
										STATUS
									</Text>
									<Text className="font-bold text-2xs tracking-widest text-neo-green-dark uppercase">
										SECURED · SIGNED IN
									</Text>
								</View>
							</View>

							<View className="mt-6">
								<NeoButton
									variant="primary"
									size="lg"
									className="h-13 w-full"
									onPress={() => router.replace("/(tabs)")}
									endContent={
										<ArrowRight
											size={18}
											color="#faf9f5"
											strokeWidth={2.5}
										/>
									}>
									CONTINUE TO IMPULSE
								</NeoButton>
							</View>
						</Animated.View>
					) : !session ? (
						<View className="my-auto border-2 border-border bg-card p-6 shadow-neo">
							<View className="mb-4 size-14 items-center justify-center border-2 border-destructive bg-destructive/10 shadow-neo-sm">
								<AlertCircle
									size={28}
									color="#ff2a00"
									strokeWidth={2.4}
								/>
							</View>
							<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
								LINK EXPIRED
							</Text>
							<Text className="mt-3 font-mono text-xs leading-relaxed text-muted-foreground">
								This password recovery session is invalid or has
								expired. Request a new reset link from the sign
								in screen.
							</Text>
							<View className="mt-6">
								<NeoButton
									variant="primary"
									size="lg"
									className="h-13 w-full"
									onPress={() =>
										router.replace("/(auth)/sign-in")
									}>
									RETURN TO SIGN IN
								</NeoButton>
							</View>
						</View>
					) : (
						<>
							<View className="pb-6">
								<Text className="font-display text-4xl leading-none tracking-tight text-foreground uppercase">
									RESET PASSWORD
								</Text>
								<Text className="mt-2 font-mono text-xs leading-relaxed text-muted-foreground">
									Choose a strong new password for your
									Impulse account.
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
										label="NEW PASSWORD"
										placeholder="Enter a new password"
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
										autoComplete="new-password"
										returnKeyType="next"
										onSubmitEditing={() =>
											confirmPasswordRef.current?.focus()
										}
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
													setShowPassword(
														!showPassword,
													)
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

									<PasswordRequirementsList
										password={password}
									/>

									<NeoInput
										ref={confirmPasswordRef}
										label="CONFIRM PASSWORD"
										placeholder="Re-enter your new password"
										value={confirmPassword}
										onChangeText={(text) => {
											setConfirmPassword(text);
											if (fieldErrors.confirmPassword) {
												setFieldErrors((prev) => ({
													...prev,
													confirmPassword: undefined,
												}));
											}
										}}
										secureTextEntry={!showConfirmPassword}
										autoCapitalize="none"
										autoCorrect={false}
										autoComplete="new-password"
										returnKeyType="done"
										onSubmitEditing={handleSubmit}
										error={fieldErrors.confirmPassword}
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
													showConfirmPassword
														? "Hide confirm password"
														: "Show confirm password"
												}
												onPress={() =>
													setShowConfirmPassword(
														!showConfirmPassword,
													)
												}
												hitSlop={12}
												className="size-8 items-center justify-center active:opacity-70">
												{showConfirmPassword ? (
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

									<View className="pt-1">
										<NeoButton
											variant="primary"
											size="lg"
											className="h-13 w-full"
											loading={
												updatePasswordMutation.isPending
											}
											onPress={handleSubmit}
											endContent={
												<ArrowRight
													size={18}
													color="#faf9f5"
													strokeWidth={2.5}
												/>
											}>
											UPDATE PASSWORD
										</NeoButton>
									</View>
								</View>
							</View>
						</>
					)}
				</ScrollView>
			</KeyboardAvoidingView>
		</View>
	);
}
