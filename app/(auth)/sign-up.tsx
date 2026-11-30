import { createIdVerification, signOut, uploadIdDocument } from "@auth/api";
import { useSignUp } from "@auth/hooks/useSignUp";
import { idDocumentSchema, signUpCredentialsSchema } from "@auth/schemas";
import { useAuthStore } from "@auth/store";
import type { IdVerification } from "@auth/types";
import { supabase } from "@lib/supabase";
import type { Session } from "@supabase/supabase-js";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
	AlertCircle,
	ArrowLeft,
	ArrowRight,
	AtSign,
	Camera,
	Check,
	CheckCircle2,
	Clock,
	Eye,
	EyeOff,
	FileText,
	ImageIcon,
	Lock,
	Mail,
	RotateCcw,
	ShieldCheck,
	UploadCloud,
	User,
} from "lucide-react-native";
import { useState } from "react";
import {
	KeyboardAvoidingView,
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

import { MobileAlertSheet, NeoButton, NeoInput } from "@/components/ui";
import { PasswordRequirementsList } from "@/features/auth/components/PasswordRequirementsList";

type SignUpStep = "credentials" | "id_upload" | "pending_approval";

const APPROVAL_GUIDELINES = [
	"Ensure the front of your GCT Student ID is clearly visible.",
	"Avoid harsh lighting, glare, or blurred captures.",
	"Chat Jan Leigh Muñoz on Facebook to confirm your student ID if you need it fast.",
] as const;

export default function SignUpScreen() {
	const insets = useSafeAreaInsets();
	const reduceMotion = useReducedMotion();
	const [step, setStep] = useState<SignUpStep>("credentials");

	const [displayName, setDisplayName] = useState("");
	const [username, setUsername] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [showConfirmPassword, setShowConfirmPassword] = useState(false);
	const [registeredUserId, setRegisteredUserId] = useState<string | null>(
		null,
	);
	const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [fieldErrors, setFieldErrors] = useState<{
		displayName?: string;
		username?: string;
		email?: string;
		password?: string;
		confirmPassword?: string;
	}>({});

	const [idAsset, setIdAsset] = useState<ImagePicker.ImagePickerAsset | null>(
		null,
	);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const [dialogState, setDialogState] = useState<{
		open: boolean;
		title: string;
		description: string;
	}>({ open: false, title: "", description: "" });

	const showDialog = (title: string, description: string) => {
		setDialogState({ open: true, title, description });
	};

	const signUpMutation = useSignUp();

	const handleContinueToId = () => {
		setErrorMessage(null);
		setFieldErrors({});

		const trimmedDisplayName = displayName.trim();
		const trimmedUsername = username.trim().toLowerCase().replace(/^@/, "");
		const trimmedEmail = email.trim();
		const trimmedPassword = password.trim();
		const trimmedConfirmPassword = confirmPassword.trim();

		const validation = signUpCredentialsSchema.safeParse({
			displayName: trimmedDisplayName,
			username: trimmedUsername,
			email: trimmedEmail,
			password: trimmedPassword,
			confirmPassword: trimmedConfirmPassword,
		});

		if (!validation.success) {
			const formatted = validation.error.flatten().fieldErrors;
			setFieldErrors({
				displayName: formatted.displayName?.[0],
				username: formatted.username?.[0],
				email: formatted.email?.[0],
				password: formatted.password?.[0],
				confirmPassword: formatted.confirmPassword?.[0],
			});
			setErrorMessage(
				validation.error.issues[0]?.message ||
					"Please check your inputs.",
			);
			return;
		}

		setStep("id_upload");
	};

	const handleTakePhoto = async () => {
		try {
			const permission =
				await ImagePicker.requestCameraPermissionsAsync();
			if (!permission.granted) {
				showDialog(
					"Camera Permission Needed",
					"Camera access is required to capture your identity document.",
				);
				return;
			}

			const result = await ImagePicker.launchCameraAsync({
				allowsEditing: true,
				quality: 0.85,
			});

			if (!result.canceled && result.assets && result.assets[0]) {
				setIdAsset(result.assets[0]);
			}
		} catch {
			showDialog(
				"Camera Error",
				"Unable to access camera. You can select an image from your library instead.",
			);
		}
	};

	const handlePickImage = async () => {
		try {
			const permission =
				await ImagePicker.requestMediaLibraryPermissionsAsync();
			if (!permission.granted) {
				showDialog(
					"Media Library Permission Needed",
					"Photo library access is required to select your identity document.",
				);
				return;
			}

			const result = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images"],
				allowsEditing: true,
				quality: 0.85,
			});

			if (!result.canceled && result.assets && result.assets[0]) {
				setIdAsset(result.assets[0]);
			}
		} catch {
			showDialog(
				"Library Error",
				"Unable to open photo library. Please try again.",
			);
		}
	};

	const handleSubmitVerification = async () => {
		if (!idAsset) {
			showDialog(
				"Document Required",
				"Please upload or capture your photo ID before submitting.",
			);
			return;
		}

		const idValidation = idDocumentSchema.safeParse({
			uri: idAsset.uri,
			width: idAsset.width,
			height: idAsset.height,
			fileName: idAsset.fileName,
			fileSize: idAsset.fileSize,
		});

		if (!idValidation.success) {
			showDialog(
				"Invalid Document",
				idValidation.error.issues[0]?.message ||
					"Invalid document asset.",
			);
			return;
		}

		const trimmedDisplayName = displayName.trim();
		const trimmedUsername = username.trim().toLowerCase().replace(/^@/, "");
		const trimmedEmail = email.trim();
		const trimmedPassword = password.trim();
		const trimmedConfirmPassword = confirmPassword.trim();

		const credValidation = signUpCredentialsSchema.safeParse({
			displayName: trimmedDisplayName,
			username: trimmedUsername,
			email: trimmedEmail,
			password: trimmedPassword,
			confirmPassword: trimmedConfirmPassword,
		});

		if (!credValidation.success) {
			setStep("credentials");
			const formatted = credValidation.error.flatten().fieldErrors;
			setFieldErrors({
				displayName: formatted.displayName?.[0],
				username: formatted.username?.[0],
				email: formatted.email?.[0],
				password: formatted.password?.[0],
				confirmPassword: formatted.confirmPassword?.[0],
			});
			setErrorMessage(
				credValidation.error.issues[0]?.message ||
					"Please check your inputs.",
			);
			return;
		}

		setIsSubmitting(true);
		setErrorMessage(null);

		try {
			let currentUserId = registeredUserId;
			let activeSession: Session | null = null;

			if (!currentUserId || registeredEmail !== trimmedEmail) {
				const signUpData = await signUpMutation.mutateAsync({
					displayName: trimmedDisplayName,
					username: trimmedUsername,
					email: trimmedEmail,
					password: trimmedPassword,
				});

				if (
					signUpData?.user &&
					signUpData.user.identities &&
					signUpData.user.identities.length === 0
				) {
					setStep("credentials");
					setFieldErrors({
						email: "An account with this email already exists.",
					});
					setErrorMessage(
						"An account with this email already exists. Please log in or use another email.",
					);
					showDialog(
						"Account Exists",
						"An account with this email already exists. Please log in or use another email.",
					);
					return;
				}

				currentUserId = signUpData?.user?.id ?? null;
				activeSession = signUpData?.session ?? null;
				if (!currentUserId) {
					throw new Error(
						"Unable to create account. Please try again.",
					);
				}

				setRegisteredUserId(currentUserId);
				setRegisteredEmail(trimmedEmail);
			}

			let createdVerification: IdVerification | null = null;
			if (currentUserId && idAsset) {
				const documentPath = await uploadIdDocument(
					currentUserId,
					idAsset.uri,
					idAsset.fileName,
				);
				createdVerification = await createIdVerification(
					currentUserId,
					documentPath,
				);
			}

			const isAutoDecided =
				createdVerification?.status === "approved" ||
				createdVerification?.status === "rejected";

			if (isAutoDecided && currentUserId && createdVerification) {
				const authStore = useAuthStore.getState();
				const resolvedSession =
					activeSession ??
					authStore.session ??
					(await supabase.auth.getSession()).data.session;

				if (resolvedSession) {
					authStore.setSession(resolvedSession);
					authStore.setVerification(createdVerification);
					await authStore.syncUserData(currentUserId, true);
					router.replace("/(tabs)");
					return;
				}
			}

			try {
				await signOut();
				useAuthStore.getState().clearSession();
			} catch {}

			setStep("pending_approval");
		} catch (err: unknown) {
			const error = err as Error & { code?: string; status?: number };
			const msg = error?.message || "";
			const isDuplicate =
				error?.code === "user_already_exists" ||
				error?.status === 422 ||
				msg.toLowerCase().includes("already registered") ||
				msg.toLowerCase().includes("already exists");

			if (isDuplicate) {
				setStep("credentials");
				setFieldErrors({
					email: "An account with this email already exists.",
				});
				setErrorMessage(
					"An account with this email already exists. Please log in or use another email.",
				);
				showDialog(
					"Account Exists",
					"An account with this email already exists. Please log in or use another email.",
				);
			} else {
				setErrorMessage(
					msg || "Failed to create account. Please try again.",
				);
				showDialog(
					"Registration Error",
					msg || "Failed to create account. Please try again.",
				);
			}
		} finally {
			setIsSubmitting(false);
		}
	};

	const stepNumber =
		step === "credentials" ? 1 : step === "id_upload" ? 2 : 3;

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
						maxWidth: 480,
						width: "100%",
						alignSelf: "center",
					}}
					keyboardShouldPersistTaps="handled"
					showsVerticalScrollIndicator={false}>
					<View className="flex-row items-center justify-between pb-4">
						{step !== "pending_approval" ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Go back"
								onPress={() => {
									if (step === "id_upload") {
										setStep("credentials");
									} else if (router.canGoBack()) {
										router.back();
									} else {
										router.replace(
											"/(onboarding)/onboarding",
										);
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
						) : (
							<View className="size-12" />
						)}

						{step !== "pending_approval" ? (
							<View className="border-2 border-border bg-surface px-3 py-1.5 shadow-neo-xs">
								<Text className="font-bold text-2xs tracking-wider text-foreground uppercase tabular-nums">
									STEP {stepNumber} OF 2 ·{" "}
									{step === "credentials"
										? "ACCOUNT"
										: "STUDENT ID"}
								</Text>
							</View>
						) : (
							<View className="flex-row items-center gap-1.5 border-2 border-border bg-neo-green px-3 py-1.5 shadow-neo-xs">
								<Check
									size={12}
									color="#000000"
									strokeWidth={3}
								/>
								<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
									SUBMITTED
								</Text>
							</View>
						)}
					</View>

					{step !== "pending_approval" ? (
						<View className="mb-6 flex-row gap-2">
							<View
								className={`h-2 flex-1 border-2 border-border ${
									stepNumber >= 1
										? "bg-primary"
										: "bg-surface"
								}`}
							/>
							<View
								className={`h-2 flex-1 border-2 border-border ${
									stepNumber >= 2
										? "bg-neo-green"
										: "bg-surface"
								}`}
							/>
						</View>
					) : null}

					{step === "credentials" && (
						<Animated.View
							key="credentials"
							entering={
								reduceMotion
									? FadeIn.duration(180)
									: FadeInDown.duration(220)
							}
							className="flex-1">
							<View className="pb-5">
								<Text className="font-display text-4xl leading-none tracking-tight text-foreground uppercase">
									CREATE ACCOUNT
								</Text>
								<Text className="mt-2 font-mono text-xs leading-relaxed text-muted-foreground">
									Set up your student profile and sign-in
									details.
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

							<View className="mb-4 border-2 border-border bg-card p-4 shadow-neo-sm">
								<Text className="mb-3.5 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
									STUDENT PROFILE
								</Text>
								<View className="gap-4">
									<NeoInput
										label="DISPLAY NAME"
										placeholder="Jane Doe"
										value={displayName}
										onChangeText={(text) => {
											setDisplayName(text);
											if (fieldErrors.displayName) {
												setFieldErrors((prev) => ({
													...prev,
													displayName: undefined,
												}));
											}
										}}
										autoCapitalize="words"
										autoCorrect={false}
										autoComplete="name"
										returnKeyType="next"
										error={fieldErrors.displayName}
										inputWrapperClassName="h-12 bg-surface"
										startContent={
											<User
												size={16}
												color="#000000"
												strokeWidth={2.2}
											/>
										}
									/>

									<NeoInput
										label="USERNAME"
										placeholder="janedoe"
										value={username}
										maxLength={20}
										onChangeText={(text) => {
											const clean = text
												.toLowerCase()
												.replace(/[^a-z0-9_]/g, "");
											setUsername(clean);
											if (fieldErrors.username) {
												setFieldErrors((prev) => ({
													...prev,
													username: undefined,
												}));
											}
										}}
										autoCapitalize="none"
										autoCorrect={false}
										returnKeyType="next"
										error={fieldErrors.username}
										helperText={`${username.length}/20 characters · letters, numbers, underscores`}
										inputWrapperClassName="h-12 bg-surface"
										startContent={
											<AtSign
												size={16}
												color="#000000"
												strokeWidth={2.2}
											/>
										}
									/>
								</View>
							</View>

							<View className="mb-5 border-2 border-border bg-card p-4 shadow-neo-sm">
								<Text className="mb-3.5 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
									ACCOUNT CREDENTIALS
								</Text>
								<View className="gap-4">
									<NeoInput
										label="EMAIL ADDRESS"
										placeholder="student@example.com"
										value={email}
										onChangeText={(text) => {
											setEmail(text);
											if (registeredUserId) {
												setRegisteredUserId(null);
												setRegisteredEmail(null);
											}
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

									<NeoInput
										label="PASSWORD"
										placeholder="At least 8 characters"
										value={password}
										onChangeText={(text) => {
											setPassword(text);
											if (
												fieldErrors.password ||
												fieldErrors.confirmPassword ===
													"Passwords do not match."
											) {
												setFieldErrors((prev) => ({
													...prev,
													password: undefined,
													...(prev.confirmPassword ===
													"Passwords do not match."
														? {
																confirmPassword:
																	undefined,
															}
														: {}),
												}));
											}
											if (
												errorMessage ===
												"Passwords do not match."
											) {
												setErrorMessage(null);
											}
										}}
										secureTextEntry={!showPassword}
										autoCapitalize="none"
										autoCorrect={false}
										autoComplete="new-password"
										returnKeyType="next"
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
												onPress={() =>
													setShowPassword(
														!showPassword,
													)
												}
												hitSlop={12}
												accessibilityRole="button"
												accessibilityLabel={
													showPassword
														? "Hide password"
														: "Show password"
												}
												className="size-8 items-center justify-center active:opacity-70">
												{showPassword ? (
													<EyeOff
														size={17}
														color="#000000"
														strokeWidth={2.2}
													/>
												) : (
													<Eye
														size={17}
														color="#4c4546"
														strokeWidth={2.2}
													/>
												)}
											</Pressable>
										}
									/>

									{password.length > 0 ? (
										<Animated.View
											entering={
												reduceMotion
													? FadeIn.duration(150)
													: FadeInDown.duration(200)
											}>
											<PasswordRequirementsList
												password={password}
											/>
										</Animated.View>
									) : null}

									<NeoInput
										label="CONFIRM PASSWORD"
										placeholder="Re-enter password"
										value={confirmPassword}
										onChangeText={(text) => {
											setConfirmPassword(text);
											if (fieldErrors.confirmPassword) {
												setFieldErrors((prev) => ({
													...prev,
													confirmPassword: undefined,
												}));
											}
											if (
												errorMessage ===
												"Passwords do not match."
											) {
												setErrorMessage(null);
											}
										}}
										secureTextEntry={!showConfirmPassword}
										autoCapitalize="none"
										autoCorrect={false}
										returnKeyType="done"
										onSubmitEditing={handleContinueToId}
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
												onPress={() =>
													setShowConfirmPassword(
														!showConfirmPassword,
													)
												}
												hitSlop={12}
												accessibilityRole="button"
												accessibilityLabel={
													showConfirmPassword
														? "Hide confirm password"
														: "Show confirm password"
												}
												className="size-8 items-center justify-center active:opacity-70">
												{showConfirmPassword ? (
													<EyeOff
														size={17}
														color="#000000"
														strokeWidth={2.2}
													/>
												) : (
													<Eye
														size={17}
														color="#4c4546"
														strokeWidth={2.2}
													/>
												)}
											</Pressable>
										}
									/>
								</View>
							</View>

							<NeoButton
								size="lg"
								variant="primary"
								className="h-13 w-full"
								endContent={
									<ArrowRight
										size={18}
										color="#faf9f5"
										strokeWidth={2.5}
									/>
								}
								onPress={handleContinueToId}>
								CONTINUE TO ID VERIFICATION
							</NeoButton>

							<View className="px-2 pt-3">
								<Text className="text-center font-mono text-2xs leading-relaxed text-muted-foreground">
									By creating an account, you agree to our{" "}
									<Text
										onPress={() =>
											router.push("/legal/terms")
										}
										className="font-bold text-foreground underline">
										Terms of Service
									</Text>{" "}
									and{" "}
									<Text
										onPress={() =>
											router.push("/legal/privacy")
										}
										className="font-bold text-foreground underline">
										Privacy Policy
									</Text>
									.
								</Text>
							</View>

							<View className="mt-auto flex-row items-center justify-center pt-6">
								<Text className="font-mono text-xs text-muted-foreground">
									Already have an account?{" "}
								</Text>
								<Pressable
									accessibilityRole="button"
									onPress={() =>
										router.push("/(auth)/sign-in")
									}
									hitSlop={8}
									className="min-h-12 justify-center px-1 active:opacity-70">
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase underline">
										SIGN IN →
									</Text>
								</Pressable>
							</View>
						</Animated.View>
					)}

					{step === "id_upload" && (
						<Animated.View
							key="id_upload"
							entering={
								reduceMotion
									? FadeIn.duration(180)
									: FadeInDown.duration(220)
							}
							className="flex-1">
							<View className="pb-5">
								<Text className="font-display text-4xl leading-none tracking-tight text-foreground uppercase">
									VERIFY STUDENT ID
								</Text>
								<Text className="mt-2 font-mono text-xs leading-relaxed text-muted-foreground">
									Upload a clear photo of your official GCT
									Student ID card for admin approval.
								</Text>
							</View>

							{!idAsset ? (
								<View className="mb-5 border-2 border-border bg-card p-5 shadow-neo">
									<View className="items-center border-2 border-dashed border-border bg-surface px-5 py-7">
										<View className="mb-3.5 size-14 items-center justify-center border-2 border-border bg-neo-green shadow-neo-xs">
											<UploadCloud
												size={26}
												color="#000000"
												strokeWidth={2.2}
											/>
										</View>
										<Text className="font-display text-lg tracking-tight text-foreground uppercase">
											FRONT OF GCT STUDENT ID
										</Text>
										<Text className="mt-1 text-center font-mono text-xs text-muted-foreground">
											JPG or PNG · Uncropped and readable
										</Text>
									</View>

									<View className="mt-4 flex-row gap-3">
										<NeoButton
											variant="primary"
											size="md"
											className="h-12 flex-1"
											startContent={
												<Camera
													size={16}
													color="#faf9f5"
													strokeWidth={2.2}
												/>
											}
											onPress={handleTakePhoto}>
											TAKE PHOTO
										</NeoButton>
										<NeoButton
											variant="outline"
											size="md"
											className="h-12 flex-1 bg-surface"
											startContent={
												<ImageIcon
													size={16}
													color="#000000"
													strokeWidth={2.2}
												/>
											}
											onPress={handlePickImage}>
											BROWSE
										</NeoButton>
									</View>
								</View>
							) : (
								<View className="mb-5 border-2 border-border bg-card p-4 shadow-neo">
									<View className="overflow-hidden border-2 border-border bg-surface">
										<Image
											source={{ uri: idAsset.uri }}
											style={{
												width: "100%",
												height: 210,
											}}
											contentFit="cover"
											transition={200}
										/>
									</View>

									<View className="mt-3 flex-row items-center justify-between gap-2">
										<View className="min-w-0 flex-1 flex-row items-center gap-2">
											<FileText
												size={16}
												color="#000000"
												strokeWidth={2.2}
											/>
											<Text
												className="flex-1 font-mono text-xs text-foreground"
												numberOfLines={1}
												ellipsizeMode="middle">
												{idAsset.fileName ||
													"GCT_STUDENT_ID.JPG"}
											</Text>
										</View>
										<View className="flex-row items-center gap-1 border border-border bg-neo-green px-2 py-0.5">
											<Check
												size={11}
												color="#000000"
												strokeWidth={3}
											/>
											<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
												ATTACHED
											</Text>
										</View>
									</View>

									<View className="mt-3.5 flex-row gap-2.5 border-t-2 border-border pt-3.5">
										<NeoButton
											variant="outline"
											size="md"
											className="h-11 flex-1 bg-surface"
											startContent={
												<RotateCcw
													size={15}
													color="#000000"
													strokeWidth={2.2}
												/>
											}
											onPress={handleTakePhoto}>
											RETAKE
										</NeoButton>
										<NeoButton
											variant="outline"
											size="md"
											className="h-11 flex-1 bg-surface"
											startContent={
												<ImageIcon
													size={15}
													color="#000000"
													strokeWidth={2.2}
												/>
											}
											onPress={handlePickImage}>
											REPLACE
										</NeoButton>
									</View>
								</View>
							)}

							<View className="mb-6 border-2 border-border bg-surface p-4 shadow-neo-xs">
								<View className="mb-3 flex-row items-center gap-2">
									<ShieldCheck
										size={15}
										color="#000000"
										strokeWidth={2.4}
									/>
									<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
										GUIDELINES FOR FAST APPROVAL
									</Text>
								</View>
								<View className="gap-2.5">
									{APPROVAL_GUIDELINES.map((guideline) => (
										<View
											key={guideline}
											className="flex-row items-start gap-2.5">
											<CheckCircle2
												size={15}
												color="#000000"
												strokeWidth={2.2}
												className="mt-0.5 shrink-0"
											/>
											<Text className="flex-1 font-mono text-xs leading-relaxed text-muted-foreground">
												{guideline}
											</Text>
										</View>
									))}
								</View>
							</View>

							<View className="mt-auto pt-2">
								<NeoButton
									size="lg"
									variant="primary"
									className="h-13 w-full"
									disabled={!idAsset || isSubmitting}
									loading={isSubmitting}
									onPress={handleSubmitVerification}>
									SUBMIT & REGISTER ACCOUNT
								</NeoButton>
								<View className="px-2 pt-3">
									<Text className="text-center font-mono text-2xs leading-relaxed text-muted-foreground">
										By creating an account, you agree to our{" "}
										<Text
											onPress={() =>
												router.push("/legal/terms")
											}
											className="font-bold text-foreground underline">
											Terms of Service
										</Text>{" "}
										and{" "}
										<Text
											onPress={() =>
												router.push("/legal/privacy")
											}
											className="font-bold text-foreground underline">
											Privacy Policy
										</Text>
										.
									</Text>
								</View>
							</View>
						</Animated.View>
					)}

					{step === "pending_approval" && (
						<Animated.View
							key="pending_approval"
							entering={
								reduceMotion
									? FadeIn.duration(180)
									: FadeInDown.duration(220)
							}
							className="flex-1 justify-center py-4">
							<View className="items-center">
								<View className="mb-5 size-20 items-center justify-center border-2 border-border bg-neo-yellow shadow-neo">
									<Clock
										size={36}
										color="#000000"
										strokeWidth={2.2}
									/>
								</View>
								<Text className="text-center font-display text-4xl leading-none tracking-tight text-foreground uppercase">
									VERIFICATION PENDING
								</Text>
								<Text className="mt-3 px-2 text-center font-mono text-xs leading-relaxed text-muted-foreground">
									Your GCT Student ID has been received.
									Administrators manually verify every student
									account before activation.
								</Text>
							</View>

							<View className="my-6 border-2 border-border bg-card shadow-neo">
								<View className="flex-row items-center justify-between border-b-2 border-border px-4 py-3.5">
									<Text className="font-mono text-xs text-muted-foreground uppercase">
										ACCOUNT
									</Text>
									<Text
										numberOfLines={1}
										className="ml-4 shrink font-bold text-xs text-foreground">
										{email || "Registered account"}
									</Text>
								</View>
								<View className="flex-row items-center justify-between border-b-2 border-border px-4 py-3.5">
									<Text className="font-mono text-xs text-muted-foreground uppercase">
										TYPICAL REVIEW
									</Text>
									<Text className="font-bold text-xs text-foreground">
										Within 24 hours
									</Text>
								</View>
								<View className="flex-row items-center justify-between px-4 py-3.5">
									<Text className="font-mono text-xs text-muted-foreground uppercase">
										STATUS
									</Text>
									<View className="flex-row items-center gap-1.5 border-2 border-border bg-neo-yellow px-2.5 py-0.5">
										<View className="size-1.5 bg-primary" />
										<Text className="font-bold text-2xs text-foreground uppercase">
											PENDING ADMIN APPROVAL
										</Text>
									</View>
								</View>
							</View>

							<Text className="mb-6 px-2 text-center font-mono text-xs leading-relaxed text-muted-foreground">
								You&apos;ll receive an email notification as
								soon as your account is activated.
							</Text>

							<View className="w-full gap-3">
								<NeoButton
									size="lg"
									variant="primary"
									className="h-13 w-full"
									onPress={() =>
										router.replace(
											"/(onboarding)/onboarding",
										)
									}>
									BACK TO HOME
								</NeoButton>
								<NeoButton
									size="lg"
									variant="outline"
									className="h-13 w-full bg-surface"
									onPress={() =>
										router.replace("/(auth)/sign-in")
									}>
									SIGN IN TO EXISTING ACCOUNT
								</NeoButton>
							</View>
						</Animated.View>
					)}
				</ScrollView>
			</KeyboardAvoidingView>

			<MobileAlertSheet
				open={dialogState.open}
				onOpenChange={(open) =>
					setDialogState((prev) => ({ ...prev, open }))
				}
				title={dialogState.title}
				description={dialogState.description}
				actions={[
					{
						label: "Okay",
						onPress: () =>
							setDialogState((prev) => ({
								...prev,
								open: false,
							})),
						variant: "primary",
					},
				]}
			/>
		</View>
	);
}
