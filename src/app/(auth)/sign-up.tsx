import {
	createIdVerification,
	updatePrivateProfileNames,
	uploadIdDocument,
} from "@auth/api";
import { useSignUp } from "@auth/hooks/useSignUp";
import {
	idDocumentSchema,
	signUpCredentialsSchema,
	signUpIdentitySchema,
} from "@auth/schemas";
import { useAuthStore } from "@auth/store";
import type { AccountType, IdVerification } from "@auth/types";
import { supabase } from "@lib/supabase";
import type { Session } from "@supabase/supabase-js";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import {
	AlertCircle,
	ArrowLeft,
	ArrowRight,
	AtSign,
	BookOpen,
	Camera,
	Check,
	Clock,
	Eye,
	EyeOff,
	FileText,
	GraduationCap,
	ImageIcon,
	Lock,
	Mail,
	RotateCcw,
	UploadCloud,
	User,
} from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
	FadeIn,
	FadeInDown,
	useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	ImpulseWordmark,
	KeyboardAwareScrollView,
	MobileAlertSheet,
	NeoButton,
	NeoInput,
} from "@/components/ui";
import { PasswordRequirementsList } from "@/features/auth/components/PasswordRequirementsList";
import { ThemedStatusBar, useThemeColors } from "@/theme";

type SignUpStep = "identity" | "credentials" | "id_upload" | "pending_approval";

export default function SignUpScreen() {
	const insets = useSafeAreaInsets();
	const reduceMotion = useReducedMotion();
	const colors = useThemeColors();
	const [step, setStep] = useState<SignUpStep>("identity");
	const [accountType, setAccountType] = useState<AccountType>("student");

	const [firstName, setFirstName] = useState("");
	const [lastName, setLastName] = useState("");
	const [useCustomDisplayName, setUseCustomDisplayName] = useState(false);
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
		firstName?: string;
		lastName?: string;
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

	const getResolvedDisplayName = () => {
		if (useCustomDisplayName && displayName.trim()) {
			return displayName.trim();
		}
		return `${firstName.trim()} ${lastName.trim()}`.trim();
	};

	const handleContinueToCredentials = () => {
		setErrorMessage(null);
		setFieldErrors({});

		const trimmedFirstName = firstName.trim();
		const trimmedLastName = lastName.trim();
		const resolvedDisplayName = getResolvedDisplayName();
		const trimmedUsername = username.trim().toLowerCase().replace(/^@/, "");

		const validation = signUpIdentitySchema.safeParse({
			accountType,
			firstName: trimmedFirstName,
			lastName: trimmedLastName,
			displayName: resolvedDisplayName,
			username: trimmedUsername,
		});

		if (!validation.success) {
			const formatted = validation.error.flatten().fieldErrors;
			setFieldErrors({
				firstName: formatted.firstName?.[0],
				lastName: formatted.lastName?.[0],
				displayName: formatted.displayName?.[0],
				username: formatted.username?.[0],
			});
			setErrorMessage(
				validation.error.issues[0]?.message ||
					"Please check your identity details.",
			);
			return;
		}

		setStep("credentials");
	};

	const handleContinueToId = () => {
		setErrorMessage(null);
		setFieldErrors({});

		const trimmedEmail = email.trim();
		const trimmedPassword = password.trim();
		const trimmedConfirmPassword = confirmPassword.trim();

		const validation = signUpCredentialsSchema.safeParse({
			email: trimmedEmail,
			password: trimmedPassword,
			confirmPassword: trimmedConfirmPassword,
		});

		if (!validation.success) {
			const formatted = validation.error.flatten().fieldErrors;
			setFieldErrors({
				email: formatted.email?.[0],
				password: formatted.password?.[0],
				confirmPassword: formatted.confirmPassword?.[0],
			});
			setErrorMessage(
				validation.error.issues[0]?.message ||
					"Please check your credentials.",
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

		const trimmedFirstName = firstName.trim();
		const trimmedLastName = lastName.trim();
		const trimmedDisplayName = getResolvedDisplayName();
		const trimmedUsername = username.trim().toLowerCase().replace(/^@/, "");
		const trimmedEmail = email.trim();
		const trimmedPassword = password.trim();
		const trimmedConfirmPassword = confirmPassword.trim();

		const identityValidation = signUpIdentitySchema.safeParse({
			accountType,
			firstName: trimmedFirstName,
			lastName: trimmedLastName,
			displayName: trimmedDisplayName,
			username: trimmedUsername,
		});

		const credValidation = signUpCredentialsSchema.safeParse({
			email: trimmedEmail,
			password: trimmedPassword,
			confirmPassword: trimmedConfirmPassword,
		});

		if (!identityValidation.success || !credValidation.success) {
			const identityFormatted = identityValidation.success
				? {}
				: identityValidation.error.flatten().fieldErrors;
			const formatted = credValidation.success
				? {}
				: credValidation.error.flatten().fieldErrors;
			setStep(!identityValidation.success ? "identity" : "credentials");
			setFieldErrors({
				firstName: identityFormatted.firstName?.[0],
				lastName: identityFormatted.lastName?.[0],
				displayName: identityFormatted.displayName?.[0],
				username: identityFormatted.username?.[0],
				email: formatted.email?.[0],
				password: formatted.password?.[0],
				confirmPassword: formatted.confirmPassword?.[0],
			});
			setErrorMessage(
				(!identityValidation.success
					? identityValidation.error.issues[0]?.message
					: undefined) ||
					(!credValidation.success
						? credValidation.error.issues[0]?.message
						: undefined) ||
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
					firstName: trimmedFirstName,
					lastName: trimmedLastName,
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
			} else {
				const existingSession =
					useAuthStore.getState().session ??
					(await supabase.auth.getSession()).data.session;
				if (existingSession) {
					activeSession = existingSession;
					await updatePrivateProfileNames(
						currentUserId,
						trimmedFirstName,
						trimmedLastName,
					);
				}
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
					accountType,
				);
			}

			const authStore = useAuthStore.getState();
			const resolvedSession =
				activeSession ??
				authStore.session ??
				(await supabase.auth.getSession()).data.session;

			if (resolvedSession && currentUserId && createdVerification) {
				authStore.setSession(resolvedSession);
				authStore.setVerification(createdVerification);
				await authStore.syncUserData(currentUserId, true);

				if (createdVerification.status === "approved") {
					router.replace("/(tabs)");
					return;
				}
				if (createdVerification.status === "rejected") {
					router.replace("/(auth)/verification-rejected");
					return;
				}
				router.replace("/(auth)/verification-pending");
				return;
			}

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

	const stepNumber = step === "identity" ? 1 : step === "credentials" ? 2 : 3;
	const isInstructor = accountType === "instructor";

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<KeyboardAwareScrollView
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
				<View className="flex-row items-center justify-between pb-3">
					{step !== "pending_approval" ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Go back"
							disabled={isSubmitting}
							onPress={() => {
								setErrorMessage(null);
								if (step === "id_upload") {
									setStep("credentials");
								} else if (step === "credentials") {
									setStep("identity");
								} else if (router.canGoBack()) {
									router.back();
								} else {
									router.replace("/(onboarding)/onboarding");
								}
							}}
							hitSlop={6}
							className={`size-12 items-center justify-center border-2 border-border bg-surface shadow-neo-sm ${
								isSubmitting
									? "opacity-50"
									: "active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
							}`}>
							<ArrowLeft
								size={20}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
					) : (
						<View className="size-12" />
					)}

					{step !== "pending_approval" ? (
						<Text className="font-bold font-mono text-xs tracking-widest text-muted-foreground uppercase tabular-nums">
							0{stepNumber} / 03
						</Text>
					) : (
						<ImpulseWordmark
							variant="ndot"
							showStellaMark
							stellaSize={26}
							textClassName="font-ndot-caps text-xl tracking-tight uppercase"
						/>
					)}
				</View>

				{step !== "pending_approval" ? (
					<View className="mb-5 flex-row gap-1.5">
						<View
							className={`h-1.5 flex-1 border border-border ${
								stepNumber >= 1 ? "bg-primary" : "bg-surface"
							}`}
						/>
						<View
							className={`h-1.5 flex-1 border border-border ${
								stepNumber >= 2 ? "bg-neo-yellow" : "bg-surface"
							}`}
						/>
						<View
							className={`h-1.5 flex-1 border border-border ${
								stepNumber >= 3 ? "bg-neo-green" : "bg-surface"
							}`}
						/>
					</View>
				) : null}

				{step === "identity" && (
					<Animated.View
						key="identity"
						entering={
							reduceMotion
								? FadeIn.duration(180)
								: FadeInDown.duration(220)
						}
						className="flex-1">
						<View className="pb-4">
							<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
								CREATE ACCOUNT
							</Text>
							<Text className="mt-1.5 font-mono text-xs leading-snug text-muted-foreground">
								Your name must match your GCT ID.
							</Text>
						</View>

						{errorMessage ? (
							<View className="mb-3 flex-row items-start gap-2.5 border-2 border-destructive bg-destructive/10 p-3 shadow-neo-xs">
								<AlertCircle
									size={16}
									color={colors.destructive}
									strokeWidth={2.4}
									className="mt-0.5 shrink-0"
								/>
								<Text className="flex-1 font-bold text-xs leading-snug text-destructive">
									{errorMessage}
								</Text>
							</View>
						) : null}

						<View className="mb-4 flex-row border-2 border-border bg-surface p-0.5 shadow-neo-xs">
							<Pressable
								accessibilityRole="radio"
								accessibilityState={{
									checked: accountType === "student",
								}}
								accessibilityLabel="Student account"
								onPress={() => setAccountType("student")}
								className={`min-h-11 flex-1 flex-row items-center justify-center gap-2 px-3 py-2 ${
									accountType === "student"
										? "bg-primary"
										: "bg-transparent"
								}`}>
								<BookOpen
									size={15}
									color={
										accountType === "student"
											? colors.primaryForeground
											: colors.foreground
									}
									strokeWidth={2.4}
								/>
								<Text
									className={`font-bold text-xs tracking-wider uppercase ${
										accountType === "student"
											? "text-primary-foreground"
											: "text-foreground"
									}`}>
									STUDENT
								</Text>
							</Pressable>

							<Pressable
								accessibilityRole="radio"
								accessibilityState={{
									checked: accountType === "instructor",
								}}
								accessibilityLabel="Instructor account"
								onPress={() => setAccountType("instructor")}
								className={`min-h-11 flex-1 flex-row items-center justify-center gap-2 px-3 py-2 ${
									accountType === "instructor"
										? "bg-neo-yellow"
										: "bg-transparent"
								}`}>
								<GraduationCap
									size={15}
									color={
										accountType === "instructor"
											? colors.inkOnAccent
											: colors.foreground
									}
									strokeWidth={2.4}
								/>
								<Text
									className={`font-bold text-xs tracking-wider uppercase ${
										accountType === "instructor"
											? "text-neo-ink"
											: "text-foreground"
									}`}>
									INSTRUCTOR
								</Text>
							</Pressable>
						</View>

						<View className="mb-4 border-2 border-border bg-card p-4 shadow-neo-sm">
							<View className="gap-3">
								<View className="flex-row gap-3">
									<View className="min-w-0 flex-1">
										<NeoInput
											label="FIRST NAME"
											placeholder="Jane"
											value={firstName}
											onChangeText={(text) => {
												setFirstName(text);
												if (fieldErrors.firstName) {
													setFieldErrors((prev) => ({
														...prev,
														firstName: undefined,
													}));
												}
											}}
											autoCapitalize="words"
											autoCorrect={false}
											autoComplete="given-name"
											returnKeyType="next"
											error={fieldErrors.firstName}
											labelClassName="mb-1 text-2xs"
											inputWrapperClassName="h-11 bg-surface"
										/>
									</View>
									<View className="min-w-0 flex-1">
										<NeoInput
											label="LAST NAME"
											placeholder="Doe"
											value={lastName}
											onChangeText={(text) => {
												setLastName(text);
												if (fieldErrors.lastName) {
													setFieldErrors((prev) => ({
														...prev,
														lastName: undefined,
													}));
												}
											}}
											autoCapitalize="words"
											autoCorrect={false}
											autoComplete="family-name"
											returnKeyType="next"
											error={fieldErrors.lastName}
											labelClassName="mb-1 text-2xs"
											inputWrapperClassName="h-11 bg-surface"
										/>
									</View>
								</View>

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
									returnKeyType="done"
									onSubmitEditing={
										handleContinueToCredentials
									}
									error={fieldErrors.username}
									labelClassName="mb-1 text-2xs"
									inputWrapperClassName="h-11 bg-surface"
									startContent={
										<AtSign
											size={15}
											color={colors.foreground}
											strokeWidth={2.2}
										/>
									}
								/>

								{useCustomDisplayName ||
								fieldErrors.displayName ? (
									<View className="gap-1.5">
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
											labelClassName="mb-1 text-2xs"
											inputWrapperClassName="h-11 bg-surface"
											startContent={
												<User
													size={15}
													color={colors.foreground}
													strokeWidth={2.2}
												/>
											}
										/>
										<Pressable
											accessibilityRole="button"
											onPress={() => {
												setUseCustomDisplayName(false);
												setDisplayName("");
												setFieldErrors((prev) => ({
													...prev,
													displayName: undefined,
												}));
											}}
											className="self-start py-0.5 active:opacity-70">
											<Text className="font-mono text-2xs text-muted-foreground underline">
												Use legal name instead
											</Text>
										</Pressable>
									</View>
								) : (
									<Pressable
										accessibilityRole="button"
										onPress={() => {
											if (!displayName.trim()) {
												setDisplayName(
													getResolvedDisplayName(),
												);
											}
											setUseCustomDisplayName(true);
										}}
										className="self-start py-0.5 active:opacity-70">
										<Text className="font-mono text-2xs text-muted-foreground underline">
											+ Customize display name
										</Text>
									</Pressable>
								)}
							</View>
						</View>

						<NeoButton
							size="lg"
							variant="primary"
							className="h-12 w-full"
							textClassName="text-sm"
							endContent={
								<ArrowRight
									size={18}
									color={colors.primaryForeground}
									strokeWidth={2.5}
								/>
							}
							onPress={handleContinueToCredentials}>
							CONTINUE
						</NeoButton>

						<View className="mt-auto flex-row items-center justify-center pt-4">
							<Text className="font-mono text-xs text-muted-foreground">
								Already have an account?{" "}
							</Text>
							<Pressable
								accessibilityRole="button"
								onPress={() => router.push("/(auth)/sign-in")}
								hitSlop={8}
								className="min-h-12 justify-center px-1 active:opacity-70">
								<Text className="font-bold text-xs tracking-wider text-foreground uppercase underline">
									SIGN IN →
								</Text>
							</Pressable>
						</View>
					</Animated.View>
				)}

				{step === "credentials" && (
					<Animated.View
						key="credentials"
						entering={
							reduceMotion
								? FadeIn.duration(180)
								: FadeInDown.duration(220)
						}
						className="flex-1">
						<View className="pb-4">
							<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
								CREDENTIALS
							</Text>
							<Text className="mt-1.5 font-mono text-xs leading-snug text-muted-foreground">
								Email and password for your account.
							</Text>
						</View>

						{errorMessage ? (
							<View className="mb-4 flex-row items-start gap-2.5 border-2 border-destructive bg-destructive/10 p-3 shadow-neo-xs">
								<AlertCircle
									size={16}
									color={colors.destructive}
									strokeWidth={2.4}
									className="mt-0.5 shrink-0"
								/>
								<Text className="flex-1 font-bold text-xs leading-snug text-destructive">
									{errorMessage}
								</Text>
							</View>
						) : null}

						<View className="mb-4 border-2 border-border bg-card p-4 shadow-neo-sm">
							<View className="gap-3">
								<NeoInput
									label="EMAIL ADDRESS"
									placeholder="you@example.com"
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
									labelClassName="mb-1 text-2xs"
									inputWrapperClassName="h-11 bg-surface"
									startContent={
										<Mail
											size={15}
											color={colors.foreground}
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
									labelClassName="mb-1 text-2xs"
									inputWrapperClassName="h-11 bg-surface"
									startContent={
										<Lock
											size={15}
											color={colors.foreground}
											strokeWidth={2.2}
										/>
									}
									endContent={
										<Pressable
											onPress={() =>
												setShowPassword(!showPassword)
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
													color={colors.foreground}
													strokeWidth={2.2}
												/>
											) : (
												<Eye
													size={17}
													color={
														colors.mutedForeground
													}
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
									labelClassName="mb-1 text-2xs"
									inputWrapperClassName="h-11 bg-surface"
									startContent={
										<Lock
											size={15}
											color={colors.foreground}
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
													color={colors.foreground}
													strokeWidth={2.2}
												/>
											) : (
												<Eye
													size={17}
													color={
														colors.mutedForeground
													}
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
							className="h-12 w-full"
							textClassName="text-sm"
							endContent={
								<ArrowRight
									size={18}
									color={colors.primaryForeground}
									strokeWidth={2.5}
								/>
							}
							onPress={handleContinueToId}>
							CONTINUE
						</NeoButton>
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
						<View className="pb-4">
							<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
								{isInstructor ? "FACULTY ID" : "STUDENT ID"}
							</Text>
							<Text className="mt-1.5 font-mono text-xs leading-snug text-muted-foreground">
								Upload a clear front photo of your GCT{" "}
								{isInstructor ? "Faculty" : "Student"} ID.
							</Text>
						</View>

						{!idAsset ? (
							<View className="mb-5 border-2 border-border bg-card p-5 shadow-neo">
								<View className="items-center border-2 border-dashed border-border bg-surface px-5 py-7">
									<View className="mb-3.5 size-14 items-center justify-center border-2 border-border bg-neo-green shadow-neo-xs">
										<UploadCloud
											size={26}
											color={colors.inkOnAccent}
											strokeWidth={2.2}
										/>
									</View>
									<Text className="font-display text-lg tracking-tight text-foreground uppercase">
										{isInstructor
											? "GCT FACULTY ID"
											: "GCT STUDENT ID"}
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
												color={colors.primaryForeground}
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
												color={colors.foreground}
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
											color={colors.foreground}
											strokeWidth={2.2}
										/>
										<Text
											className="flex-1 font-mono text-xs text-foreground"
											numberOfLines={1}
											ellipsizeMode="middle">
											{idAsset.fileName ||
												(isInstructor
													? "GCT_FACULTY_ID.JPG"
													: "GCT_STUDENT_ID.JPG")}
										</Text>
									</View>
									<View className="flex-row items-center gap-1 border border-border bg-neo-green px-2 py-0.5">
										<Check
											size={11}
											color={colors.inkOnAccent}
											strokeWidth={3}
										/>
										<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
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
												color={colors.foreground}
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
												color={colors.foreground}
												strokeWidth={2.2}
											/>
										}
										onPress={handlePickImage}>
										REPLACE
									</NeoButton>
								</View>
							</View>
						)}

						<View className="mt-auto pt-2">
							<NeoButton
								size="lg"
								variant="primary"
								className="h-13 w-full"
								textClassName="text-sm"
								disabled={!idAsset || isSubmitting}
								loading={isSubmitting}
								onPress={handleSubmitVerification}>
								SUBMIT & REGISTER
							</NeoButton>
							<View className="px-2 pt-3">
								<Text className="text-center font-mono text-2xs leading-relaxed text-muted-foreground">
									By creating an account, you agree to our{" "}
									<Text
										onPress={() =>
											router.push("/legal/terms")
										}
										className="font-bold text-foreground underline">
										Terms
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
						<View className="border-2 border-border bg-card p-6 shadow-neo">
							<View className="mb-4 size-14 items-center justify-center border-2 border-border bg-neo-yellow shadow-neo-xs">
								<Clock
									size={26}
									color={colors.inkOnAccent}
									strokeWidth={2.2}
								/>
							</View>
							<Text className="font-display text-3xl leading-none tracking-tight text-foreground uppercase">
								ID SUBMITTED
							</Text>
							<Text className="mt-3 font-mono text-xs leading-relaxed text-muted-foreground">
								We&apos;ll email{" "}
								<Text className="font-bold text-foreground">
									{email || "your inbox"}
								</Text>{" "}
								once an administrator reviews and approves your{" "}
								{isInstructor ? "faculty" : "student"} ID.
							</Text>
						</View>

						<View className="mt-6 w-full gap-3">
							<NeoButton
								size="lg"
								variant="primary"
								className="h-13 w-full"
								onPress={() =>
									router.replace("/(onboarding)/onboarding")
								}>
								DONE
							</NeoButton>
							<NeoButton
								size="lg"
								variant="outline"
								className="h-13 w-full bg-surface"
								onPress={() =>
									router.replace("/(auth)/sign-in")
								}>
								SIGN IN
							</NeoButton>
						</View>
					</Animated.View>
				)}
			</KeyboardAwareScrollView>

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
