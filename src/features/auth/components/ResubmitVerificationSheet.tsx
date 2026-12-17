import {
	createIdVerification,
	updatePrivateProfileNames,
	uploadIdDocument,
} from "@auth/api";
import { idDocumentSchema, resubmitVerificationSchema } from "@auth/schemas";
import { useAuthStore } from "@auth/store";
import type { AccountType, IdVerification } from "@auth/types";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import {
	AlertCircle,
	BookOpen,
	Camera,
	Check,
	GraduationCap,
	ImageIcon,
	RotateCcw,
} from "lucide-react-native";
import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { MobileSheet, NeoButton, NeoInput } from "@/components/ui";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

interface ResubmitVerificationSheetProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSubmitted?: (verification: IdVerification) => void;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
			() => {},
		);
	}
};

export function ResubmitVerificationSheet({
	open,
	onOpenChange,
	onSubmitted,
}: ResubmitVerificationSheetProps) {
	const themeColors = useThemeColors();
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const verification = useAuthStore((state) => state.verification);
	const setVerification = useAuthStore((state) => state.setVerification);
	const refreshUserData = useAuthStore((state) => state.refreshUserData);

	const [accountTypeDraft, setAccountTypeDraft] =
		useState<AccountType | null>(null);
	const [firstNameDraft, setFirstNameDraft] = useState<string | null>(null);
	const [lastNameDraft, setLastNameDraft] = useState<string | null>(null);
	const [fieldErrors, setFieldErrors] = useState<{
		firstName?: string;
		lastName?: string;
	}>({});
	const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(
		null,
	);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const accountType: AccountType =
		accountTypeDraft ??
		verification?.requested_account_type ??
		profile?.account_type ??
		"student";
	const firstName = firstNameDraft ?? profile?.first_name ?? "";
	const lastName = lastNameDraft ?? profile?.last_name ?? "";

	const handleOpenChange = (nextOpen: boolean) => {
		if (!nextOpen) {
			setAccountTypeDraft(null);
			setFirstNameDraft(null);
			setLastNameDraft(null);
			setFieldErrors({});
			setAsset(null);
			setErrorMessage(null);
		}
		onOpenChange(nextOpen);
	};

	const isFaculty = accountType === "instructor";

	const handleTakePhoto = async () => {
		triggerHaptic();
		setErrorMessage(null);
		try {
			const permission =
				await ImagePicker.requestCameraPermissionsAsync();
			if (!permission.granted) {
				setErrorMessage(
					"Camera permission is required to capture your ID. You can choose an image from your device instead.",
				);
				return;
			}
			const result = await ImagePicker.launchCameraAsync({
				allowsEditing: true,
				quality: 0.85,
			});
			if (!result.canceled && result.assets && result.assets[0]) {
				setAsset(result.assets[0]);
			}
		} catch {
			setErrorMessage(
				"Unable to access the camera right now. Please choose an image from your device instead.",
			);
		}
	};

	const handlePickImage = async () => {
		triggerHaptic();
		setErrorMessage(null);
		try {
			const permission =
				await ImagePicker.requestMediaLibraryPermissionsAsync();
			if (!permission.granted) {
				setErrorMessage(
					"Photo library access is required to attach your ID document.",
				);
				return;
			}
			const result = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images"],
				allowsEditing: true,
				quality: 0.85,
			});
			if (!result.canceled && result.assets && result.assets[0]) {
				setAsset(result.assets[0]);
			}
		} catch {
			setErrorMessage(
				"Unable to open your photo library. Please try again.",
			);
		}
	};

	const handleSubmit = async () => {
		if (!user?.id) return;

		const trimmedFirst = firstName.trim();
		const trimmedLast = lastName.trim();
		const validation = resubmitVerificationSchema.safeParse({
			requestedAccountType: accountType,
			firstName: trimmedFirst,
			lastName: trimmedLast,
		});

		if (!validation.success) {
			const formatted = validation.error.flatten().fieldErrors;
			setFieldErrors({
				firstName: formatted.firstName?.[0],
				lastName: formatted.lastName?.[0],
			});
			setErrorMessage(
				validation.error.issues[0]?.message ||
					"Please enter your legal first and last name.",
			);
			return;
		}

		if (!asset) {
			setErrorMessage("Please capture or choose a photo of your ID.");
			return;
		}

		const idValidation = idDocumentSchema.safeParse({
			uri: asset.uri,
			width: asset.width,
			height: asset.height,
			fileName: asset.fileName,
			fileSize: asset.fileSize,
		});

		if (!idValidation.success) {
			setErrorMessage(
				idValidation.error.issues[0]?.message ||
					"Invalid ID document selected.",
			);
			return;
		}

		setIsSubmitting(true);
		setErrorMessage(null);
		setFieldErrors({});

		try {
			await updatePrivateProfileNames(user.id, trimmedFirst, trimmedLast);
			const filePath = await uploadIdDocument(
				user.id,
				asset.uri,
				asset.fileName,
			);
			const newVerification = await createIdVerification(
				user.id,
				filePath,
				accountType,
			);
			setVerification(newVerification);
			await refreshUserData();
			if (Platform.OS !== "web") {
				void Haptics.notificationAsync(
					Haptics.NotificationFeedbackType.Success,
				).catch(() => {});
			}
			toast.success(
				newVerification.status === "approved"
					? "Your GCT ID has been approved."
					: "ID submitted for administrator review.",
			);
			handleOpenChange(false);
			onSubmitted?.(newVerification);
		} catch (err: unknown) {
			const error = err as Error;
			setErrorMessage(
				error?.message || "Failed to upload ID document. Try again.",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<MobileSheet
			open={open}
			onOpenChange={handleOpenChange}
			title={isFaculty ? "RESUBMIT FACULTY ID" : "RESUBMIT STUDENT ID"}
			subtitle={
				isFaculty
					? "Confirm your legal name and attach a clear photo of your Garcia College of Technology (GCT) Faculty ID."
					: "Confirm your legal name and attach a clear photo of your Garcia College of Technology (GCT) Student ID."
			}>
			<MobileSheet.Body
				showsVerticalScrollIndicator={false}
				keyboardShouldPersistTaps="handled">
				<View className="gap-4 py-2">
					{errorMessage ? (
						<View className="flex-row items-start gap-2.5 border-2 border-destructive bg-destructive-subtle p-3">
							<AlertCircle
								size={16}
								color="#ff2a00"
								strokeWidth={2.4}
								className="mt-0.5 shrink-0"
							/>
							<Text className="flex-1 font-bold text-xs leading-relaxed text-destructive">
								{errorMessage}
							</Text>
						</View>
					) : null}

					<View>
						<Text className="mb-1.5 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
							ACCOUNT TYPE
						</Text>
						<View className="flex-row border-2 border-border bg-surface">
							<Pressable
								accessibilityRole="radio"
								accessibilityState={{
									checked: accountType === "student",
								}}
								accessibilityLabel="Student account"
								onPress={() => {
									triggerHaptic();
									setAccountTypeDraft("student");
								}}
								className={`h-11 flex-1 flex-row items-center justify-center gap-1.5 border-r-2 border-border px-2 ${
									accountType === "student"
										? "bg-primary"
										: "bg-surface active:bg-secondary"
								}`}>
								<BookOpen
									size={14}
									color={
										accountType === "student"
											? themeColors.primaryForeground
											: themeColors.foreground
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
								onPress={() => {
									triggerHaptic();
									setAccountTypeDraft("instructor");
								}}
								className={`h-11 flex-1 flex-row items-center justify-center gap-1.5 px-2 ${
									accountType === "instructor"
										? "bg-neo-yellow"
										: "bg-surface active:bg-secondary"
								}`}>
								<GraduationCap
									size={14}
									color={
										accountType === "instructor"
											? themeColors.inkOnAccent
											: themeColors.foreground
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
					</View>

					<View className="flex-row gap-2.5">
						<View className="min-w-0 flex-1">
							<NeoInput
								label="FIRST NAME"
								placeholder="Jane"
								value={firstName}
								onChangeText={(text) => {
									setFirstNameDraft(text);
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
									setLastNameDraft(text);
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
								returnKeyType="done"
								error={fieldErrors.lastName}
								labelClassName="mb-1 text-2xs"
								inputWrapperClassName="h-11 bg-surface"
							/>
						</View>
					</View>

					{asset ? (
						<View className="border-2 border-border bg-card p-3 shadow-neo-xs">
							<View className="overflow-hidden border-2 border-border bg-surface">
								<Image
									source={{ uri: asset.uri }}
									style={{ width: "100%", height: 170 }}
									contentFit="cover"
								/>
							</View>
							<View className="mt-2.5 flex-row items-center justify-between">
								<View className="flex-row items-center gap-1.5 border border-border bg-neo-green px-2 py-0.5">
									<Check
										size={12}
										color={themeColors.inkOnAccent}
										strokeWidth={3}
									/>
									<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
										ATTACHED
									</Text>
								</View>
								<Text
									numberOfLines={1}
									className="ml-3 flex-1 text-right font-mono text-2xs text-muted-foreground">
									{asset.fileName ||
										(isFaculty
											? "GCT Faculty ID"
											: "GCT Student ID")}
								</Text>
							</View>

							<View className="mt-3 flex-row gap-2.5 border-t-2 border-border pt-3">
								<NeoButton
									size="sm"
									variant="outline"
									className="h-10 flex-1 bg-surface"
									startContent={
										<RotateCcw
											size={14}
											color="#000000"
											strokeWidth={2.2}
										/>
									}
									onPress={() => void handleTakePhoto()}>
									RETAKE
								</NeoButton>
								<NeoButton
									size="sm"
									variant="outline"
									className="h-10 flex-1 bg-surface"
									startContent={
										<ImageIcon
											size={14}
											color="#000000"
											strokeWidth={2.2}
										/>
									}
									onPress={() => void handlePickImage()}>
									REPLACE
								</NeoButton>
							</View>
						</View>
					) : (
						<View className="border-2 border-dashed border-border bg-card p-4">
							<Text className="mb-3 text-center font-mono text-xs text-muted-foreground">
								{isFaculty
									? "Attach the front of your GCT Faculty ID"
									: "Attach the front of your GCT Student ID"}
							</Text>
							<View className="flex-row gap-2.5">
								<NeoButton
									size="md"
									variant="outline"
									className="h-11 flex-1 bg-surface"
									startContent={
										<Camera
											size={15}
											color="#000000"
											strokeWidth={2.3}
										/>
									}
									onPress={() => void handleTakePhoto()}>
									TAKE PHOTO
								</NeoButton>
								<NeoButton
									size="md"
									variant="outline"
									className="h-11 flex-1 bg-surface"
									startContent={
										<ImageIcon
											size={15}
											color="#000000"
											strokeWidth={2.3}
										/>
									}
									onPress={() => void handlePickImage()}>
									CHOOSE IMAGE
								</NeoButton>
							</View>
						</View>
					)}

					<View className="flex-row gap-2.5 border-t-2 border-border pt-3">
						<NeoButton
							size="md"
							variant="outline"
							className="h-12 flex-1 bg-surface"
							disabled={isSubmitting}
							onPress={() => handleOpenChange(false)}>
							CANCEL
						</NeoButton>
						<NeoButton
							size="md"
							variant="primary"
							className="h-12 flex-1"
							loading={isSubmitting}
							disabled={!asset || isSubmitting}
							onPress={() => void handleSubmit()}>
							SUBMIT ID
						</NeoButton>
					</View>
				</View>
			</MobileSheet.Body>
		</MobileSheet>
	);
}
