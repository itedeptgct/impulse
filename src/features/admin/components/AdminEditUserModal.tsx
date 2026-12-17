import { UserRoleBadge } from "@auth/components/UserRoleBadge";
import { formatFullLegalName } from "@auth/utils/academic";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import {
	AlertCircle,
	ArrowLeft,
	AtSign,
	CheckCircle2,
	Lock,
	Mail,
	User,
	X,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";

import {
	KeyboardAvoidingContainer,
	KeyboardAwareScrollView,
	ModalSurface,
	NeoBadge,
	NeoButton,
	NeoInput,
} from "@/components/ui";
import { isReservedUsername } from "@/features/posts/utils/mentions";
import { useThemeColors } from "@/theme";

import { useAdminUpdateUserAccount } from "../hooks/useAdmin";
import type { AdminUpdateUserPayload, AdminUserItem } from "../types";

export interface AdminEditUserModalProps {
	user: AdminUserItem | null;
	open: boolean;
	onClose: () => void;
	onUserUpdated?: () => void;
}

const USERNAME_REGEX = /^[A-Za-z0-9_]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_LEGAL_NAME_LENGTH = 50;

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function AdminEditUserModal({
	user,
	open,
	onClose,
	onUserUpdated,
}: AdminEditUserModalProps) {
	const colors = useThemeColors();
	const updateAccountMutation = useAdminUpdateUserAccount();

	const [firstName, setFirstName] = useState(user?.first_name ?? "");
	const [lastName, setLastName] = useState(user?.last_name ?? "");
	const [username, setUsername] = useState(user?.username || "");
	const [email, setEmail] = useState(user?.email || "");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [success, setSuccess] = useState<string | null>(null);

	const prevOpenRef = useRef(open);
	const prevUserIdRef = useRef<string | null>(null);

	useEffect(() => {
		if (
			open &&
			(!prevOpenRef.current || prevUserIdRef.current !== user?.id)
		) {
			setFirstName(user?.first_name ?? "");
			setLastName(user?.last_name ?? "");
			setUsername(user?.username || "");
			setEmail(user?.email || "");
			setPassword("");
			setError(null);
			setSuccess(null);
		}
		prevOpenRef.current = open;
		prevUserIdRef.current = user?.id ?? null;
	}, [
		open,
		user?.id,
		user?.first_name,
		user?.last_name,
		user?.username,
		user?.email,
	]);

	if (!user) return null;

	const legalName = formatFullLegalName(user.first_name, user.last_name);
	const trimmedFirstName = firstName.trim();
	const trimmedLastName = lastName.trim();
	const trimmedUsername = username.trim();
	const trimmedEmail = email.trim();

	const hasFirstNameChange =
		trimmedFirstName !== (user.first_name ?? "").trim();
	const hasLastNameChange = trimmedLastName !== (user.last_name ?? "").trim();
	const hasUsernameChange =
		trimmedUsername.toLowerCase() !== (user.username || "").toLowerCase();
	const hasEmailChange =
		trimmedEmail.toLowerCase() !== (user.email || "").toLowerCase();
	const hasPasswordChange = password.length > 0;

	const hasChanges =
		hasFirstNameChange ||
		hasLastNameChange ||
		hasUsernameChange ||
		hasEmailChange ||
		hasPasswordChange;

	const handleSave = async () => {
		if (!hasChanges) return;

		setError(null);
		setSuccess(null);

		if (
			hasFirstNameChange &&
			trimmedFirstName.length > MAX_LEGAL_NAME_LENGTH
		) {
			setError(
				`First name cannot exceed ${MAX_LEGAL_NAME_LENGTH} characters.`,
			);
			return;
		}

		if (
			hasLastNameChange &&
			trimmedLastName.length > MAX_LEGAL_NAME_LENGTH
		) {
			setError(
				`Last name cannot exceed ${MAX_LEGAL_NAME_LENGTH} characters.`,
			);
			return;
		}

		if (hasUsernameChange) {
			if (!trimmedUsername) {
				setError("Username cannot be empty.");
				return;
			}
			if (trimmedUsername.length > 20) {
				setError("Username cannot exceed 20 characters.");
				return;
			}
			if (!USERNAME_REGEX.test(trimmedUsername)) {
				setError(
					"Username can only contain letters, numbers, and underscores.",
				);
				return;
			}
			if (isReservedUsername(trimmedUsername)) {
				setError("This username is reserved for a special mention.");
				return;
			}
		}

		if (hasEmailChange) {
			if (!trimmedEmail) {
				setError("Email address cannot be empty.");
				return;
			}
			if (!EMAIL_REGEX.test(trimmedEmail)) {
				setError("Please enter a valid email address.");
				return;
			}
		}

		if (hasPasswordChange) {
			if (password.length < 6) {
				setError("New password must be at least 6 characters.");
				return;
			}
		}

		const payload: AdminUpdateUserPayload = {
			targetUserId: user.id,
		};
		if (hasFirstNameChange) {
			payload.firstName =
				trimmedFirstName.length > 0 ? trimmedFirstName : null;
		}
		if (hasLastNameChange) {
			payload.lastName =
				trimmedLastName.length > 0 ? trimmedLastName : null;
		}
		if (hasUsernameChange) {
			payload.username = trimmedUsername;
		}
		if (hasEmailChange) {
			payload.email = trimmedEmail;
		}
		if (hasPasswordChange) {
			payload.password = password;
		}

		try {
			await updateAccountMutation.mutateAsync(payload);
			setSuccess("Account details successfully updated.");
			onUserUpdated?.();
			setTimeout(() => {
				onClose();
			}, 600);
		} catch (err: unknown) {
			const message =
				err instanceof Error
					? err.message
					: "Failed to update user account.";
			setError(message);
		}
	};

	const handleDismiss = () => {
		if (updateAccountMutation.isPending) return;
		setError(null);
		setSuccess(null);
		onClose();
	};

	return (
		<Modal
			visible={open}
			animationType="slide"
			presentationStyle="fullScreen"
			statusBarTranslucent={true}
			navigationBarTranslucent={true}
			onRequestClose={handleDismiss}>
			<ModalSurface>
				{/* Clean 3-Slot Header */}
				<View className="flex-row items-center justify-between border-b-2 border-border bg-background px-4 py-3">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Close user edit modal"
						hitSlop={8}
						disabled={updateAccountMutation.isPending}
						onPress={() => {
							triggerHaptic();
							handleDismiss();
						}}
						className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
						<ArrowLeft
							size={16}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					</Pressable>

					<Text className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
						EDIT ACCOUNT
					</Text>

					<View className="size-9" />
				</View>

				<KeyboardAvoidingContainer className="flex-1">
					<KeyboardAwareScrollView
						avoidKeyboard={false}
						contentContainerStyle={{
							flexGrow: 1,
							paddingBottom: 32,
						}}
						showsVerticalScrollIndicator={false}
						keyboardShouldPersistTaps="handled"
						className="flex-1 px-4 pt-4">
						<View className="mx-auto w-full max-w-xl gap-5">
							{/* Member Identity Card */}
							<View className="border-2 border-border bg-card p-4 shadow-neo-sm">
								<View className="flex-row items-center gap-3.5">
									<View className="size-13 shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-surface">
										{user.avatar_url &&
										user.avatar_url.startsWith("http") ? (
											<ExpoImage
												source={{
													uri: user.avatar_url,
												}}
												style={{
													width: "100%",
													height: "100%",
												}}
												contentFit="cover"
											/>
										) : (
											<Text className="font-bold text-sm text-foreground">
												{user.username
													?.slice(0, 2)
													.toUpperCase() || "MB"}
											</Text>
										)}
									</View>

									<View className="min-w-0 flex-1">
										<View className="flex-row flex-wrap items-center justify-between gap-2">
											<Text
												numberOfLines={1}
												className="min-w-0 shrink font-display text-base text-foreground uppercase">
												{user.username || "User"}
											</Text>
											<View className="flex-row flex-wrap items-center gap-1">
												<NeoBadge
													variant="default"
													size="sm">
													{user.role.toUpperCase()}
												</NeoBadge>
												{user.account_type ===
												"instructor" ? (
													<UserRoleBadge
														accountType="instructor"
														size="sm"
													/>
												) : null}
											</View>
										</View>
										{legalName ? (
											<Text
												numberOfLines={1}
												className="mt-0.5 font-bold text-xs text-foreground">
												{legalName}
											</Text>
										) : null}
										<Text
											numberOfLines={1}
											className="mt-0.5 font-mono text-xs text-muted-foreground">
											{user.email || "No email on record"}
										</Text>
										<Text
											numberOfLines={1}
											selectable
											selectionColor={
												colors.selectionHighlight
											}
											className="mt-1 font-code text-2xs text-muted-foreground">
											ID: {user.id}
										</Text>
									</View>
								</View>
							</View>

							{error && (
								<View className="flex-row items-center gap-2.5 border-2 border-destructive bg-destructive/10 p-3">
									<AlertCircle
										size={16}
										color={colors.destructive}
										strokeWidth={2.5}
									/>
									<Text className="flex-1 font-mono text-xs text-destructive">
										{error}
									</Text>
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Dismiss error"
										onPress={() => setError(null)}
										hitSlop={8}>
										<X
											size={14}
											color={colors.destructive}
										/>
									</Pressable>
								</View>
							)}

							{success && (
								<View className="flex-row items-center gap-2.5 border-2 border-border bg-neo-green/25 p-3">
									<CheckCircle2
										size={16}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
									<Text className="flex-1 font-mono text-xs text-foreground">
										{success}
									</Text>
								</View>
							)}

							{/* Credentials & Legal Name Form Section */}
							<View className="gap-4 border-2 border-border bg-surface p-4 shadow-neo-sm">
								<View className="gap-1.5">
									<View className="flex-row items-center justify-between">
										<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
											FIRST NAME (OPTIONAL)
										</Text>
										<Text className="font-mono text-2xs text-muted-foreground">
											{trimmedFirstName.length}/
											{MAX_LEGAL_NAME_LENGTH}
										</Text>
									</View>
									<NeoInput
										value={firstName}
										onChangeText={setFirstName}
										maxLength={MAX_LEGAL_NAME_LENGTH}
										autoCapitalize="words"
										autoCorrect={false}
										placeholder="e.g. Juan"
										startContent={
											<User
												size={15}
												color={colors.foreground}
												strokeWidth={2.5}
											/>
										}
									/>
									<Text className="font-mono text-2xs text-muted-foreground">
										Legal first name on GCT ID (max 50
										chars; leave blank to clear).
									</Text>
								</View>

								<View className="gap-1.5">
									<View className="flex-row items-center justify-between">
										<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
											LAST NAME (OPTIONAL)
										</Text>
										<Text className="font-mono text-2xs text-muted-foreground">
											{trimmedLastName.length}/
											{MAX_LEGAL_NAME_LENGTH}
										</Text>
									</View>
									<NeoInput
										value={lastName}
										onChangeText={setLastName}
										maxLength={MAX_LEGAL_NAME_LENGTH}
										autoCapitalize="words"
										autoCorrect={false}
										placeholder="e.g. Dela Cruz"
										startContent={
											<User
												size={15}
												color={colors.foreground}
												strokeWidth={2.5}
											/>
										}
									/>
									<Text className="font-mono text-2xs text-muted-foreground">
										Legal last name on GCT ID (max 50 chars;
										leave blank to clear).
									</Text>
								</View>

								<View className="gap-1.5">
									<View className="flex-row items-center justify-between">
										<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
											USERNAME
										</Text>
										<Text className="font-mono text-2xs text-muted-foreground">
											{trimmedUsername.length}/20
										</Text>
									</View>
									<NeoInput
										value={username}
										onChangeText={setUsername}
										maxLength={20}
										autoCapitalize="none"
										autoCorrect={false}
										placeholder="e.g. campus_coder"
										startContent={
											<AtSign
												size={15}
												color={colors.foreground}
												strokeWidth={2.5}
											/>
										}
									/>
									<Text className="font-mono text-2xs text-muted-foreground">
										Max 20 chars. Letters, numbers, and
										underscores only.
									</Text>
								</View>

								<View className="gap-1.5">
									<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
										EMAIL ADDRESS
									</Text>
									<NeoInput
										value={email}
										onChangeText={setEmail}
										keyboardType="email-address"
										autoCapitalize="none"
										autoCorrect={false}
										placeholder="e.g. member@gct.edu.ph"
										startContent={
											<Mail
												size={15}
												color={colors.foreground}
												strokeWidth={2.5}
											/>
										}
									/>
									<Text className="font-mono text-2xs text-muted-foreground">
										Direct authentication and notification
										email.
									</Text>
								</View>

								<View className="gap-1.5">
									<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
										NEW PASSWORD (OPTIONAL)
									</Text>
									<NeoInput
										value={password}
										onChangeText={setPassword}
										secureTextEntry
										autoCapitalize="none"
										autoCorrect={false}
										placeholder="Leave blank to keep unchanged"
										startContent={
											<Lock
												size={15}
												color={colors.foreground}
												strokeWidth={2.5}
											/>
										}
									/>
									<Text className="font-mono text-2xs text-muted-foreground">
										Must be at least 6 characters if
										updating the password.
									</Text>
								</View>
							</View>
						</View>
					</KeyboardAwareScrollView>

					<View className="border-t-2 border-border bg-background px-4 py-3">
						<View className="mx-auto w-full max-w-xl flex-row items-center gap-3">
							<NeoButton
								size="md"
								variant="outline"
								className="flex-1 bg-surface"
								onPress={handleDismiss}
								disabled={updateAccountMutation.isPending}>
								Cancel
							</NeoButton>
							<NeoButton
								size="md"
								variant="primary"
								className="flex-1"
								loading={updateAccountMutation.isPending}
								disabled={
									!hasChanges ||
									updateAccountMutation.isPending
								}
								onPress={handleSave}>
								Save Changes
							</NeoButton>
						</View>
					</View>
				</KeyboardAvoidingContainer>
			</ModalSurface>
		</Modal>
	);
}
