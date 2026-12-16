import {
	changeUsername,
	updateUserProfile,
	uploadAvatar,
	uploadBanner,
} from "@auth/api";
import { useAuthStore } from "@auth/store";
import type {
	Course,
	Profile,
	ProfileSocialLinks as ProfileSocialLinksType,
	SocialPlatform,
	YearLevel,
} from "@auth/types";
import { formatAcademicLabel, YEAR_LEVEL_OPTIONS } from "@auth/utils/academic";
import {
	areSocialLinksEqual,
	normalizeSocialLinkInput,
	SOCIAL_PLATFORMS,
} from "@auth/utils/social-links";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import {
	AlertCircle,
	ArrowLeft,
	AtSign,
	Camera,
	Check,
	FileText,
	GraduationCap,
	Image as ImageIcon,
	Link2,
	Trash2,
	User,
	X,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Modal,
	Platform,
	Pressable,
	Text,
	View,
} from "react-native";

import {
	KeyboardAvoidingContainer,
	KeyboardAwareScrollView,
	ModalSurface,
	NeoInput,
} from "@/components/ui";
import { isReservedUsername } from "@/features/posts/utils/mentions";
import { useThemeColors } from "@/theme";

import { ProfileBannerCover } from "./ProfileBannerCover";
import { SocialBrandIcon } from "./SocialBrandIcon";

function buildSocialInputs(
	links?: ProfileSocialLinksType | null,
): Record<SocialPlatform, string> {
	return {
		github: links?.github || "",
		instagram: links?.instagram || "",
		facebook: links?.facebook || "",
		x: links?.x || "",
		linkedin: links?.linkedin || "",
		website: links?.website || "",
	};
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export interface EditProfileModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onProfileUpdated?: (updatedProfile: Profile) => void;
}

export function EditProfileModal({
	open,
	onOpenChange,
	onProfileUpdated,
}: EditProfileModalProps) {
	const colors = useThemeColors();
	const user = useAuthStore((state) => state.user);
	const profile = useAuthStore((state) => state.profile);
	const setProfile = useAuthStore((state) => state.setProfile);

	const [username, setUsername] = useState(profile?.username || "");
	const [displayName, setDisplayName] = useState(
		profile?.display_name || profile?.username || "",
	);
	const [course, setCourse] = useState<Course | null>(
		profile?.course || null,
	);
	const [yearLevel, setYearLevel] = useState<YearLevel | null>(
		profile?.year_level || null,
	);
	const [bio, setBio] = useState(profile?.bio || "");
	const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || "");
	const [bannerUrl, setBannerUrl] = useState(profile?.banner_url || "");
	const [socialInputs, setSocialInputs] = useState<
		Record<SocialPlatform, string>
	>(() => buildSocialInputs(profile?.social_links));
	const [socialErrors, setSocialErrors] = useState<
		Partial<Record<SocialPlatform, string>>
	>({});
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
	const [isUploadingBanner, setIsUploadingBanner] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [initialValues, setInitialValues] = useState({
		username: profile?.username || "",
		displayName: profile?.display_name || profile?.username || "",
		course: profile?.course || null,
		yearLevel: profile?.year_level || null,
		bio: profile?.bio || "",
		avatarUrl: profile?.avatar_url || "",
		bannerUrl: profile?.banner_url || "",
		socialLinks: buildSocialInputs(profile?.social_links),
	});

	const prevOpenRef = useRef(open);

	useEffect(() => {
		if (open && !prevOpenRef.current && profile) {
			const nextSocials = buildSocialInputs(profile.social_links);
			setUsername(profile.username || "");
			setDisplayName(profile.display_name || profile.username || "");
			setCourse(profile.course || null);
			setYearLevel(profile.year_level || null);
			setBio(profile.bio || "");
			setAvatarUrl(profile.avatar_url || "");
			setBannerUrl(profile.banner_url || "");
			setSocialInputs(nextSocials);
			setSocialErrors({});
			setInitialValues({
				username: profile.username || "",
				displayName: profile.display_name || profile.username || "",
				course: profile.course || null,
				yearLevel: profile.year_level || null,
				bio: profile.bio || "",
				avatarUrl: profile.avatar_url || "",
				bannerUrl: profile.banner_url || "",
				socialLinks: nextSocials,
			});
			setError(null);
		}
		prevOpenRef.current = open;
	}, [open, profile]);

	const hasChanges =
		username.trim().toLowerCase() !==
			initialValues.username.trim().toLowerCase() ||
		displayName.trim() !== initialValues.displayName.trim() ||
		course !== initialValues.course ||
		yearLevel !== initialValues.yearLevel ||
		bio.trim() !== initialValues.bio.trim() ||
		avatarUrl.trim() !== initialValues.avatarUrl.trim() ||
		bannerUrl.trim() !== initialValues.bannerUrl.trim() ||
		!areSocialLinksEqual(socialInputs, initialValues.socialLinks);

	const handlePickAvatar = async () => {
		try {
			const permission =
				await ImagePicker.requestMediaLibraryPermissionsAsync();
			if (!permission.granted) {
				setError(
					"Photo library permission is required to select an avatar.",
				);
				return;
			}

			const result = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images"],
				allowsEditing: true,
				aspect: [1, 1],
				quality: 0.85,
			});

			if (!result.canceled && result.assets[0]?.uri && user?.id) {
				setIsUploadingAvatar(true);
				setError(null);
				try {
					const publicUrl = await uploadAvatar(
						user.id,
						result.assets[0].uri,
						result.assets[0].fileName,
					);
					setAvatarUrl(publicUrl);
				} catch (err: unknown) {
					const e = err as Error;
					setError(e.message || "Failed to upload avatar image.");
				} finally {
					setIsUploadingAvatar(false);
				}
			}
		} catch (err: unknown) {
			const e = err as Error;
			setError(e.message || "Unable to open photo picker.");
		}
	};

	const handleRemoveAvatar = () => {
		setAvatarUrl("");
	};

	const handlePickBanner = async () => {
		try {
			const permission =
				await ImagePicker.requestMediaLibraryPermissionsAsync();
			if (!permission.granted) {
				setError(
					"Photo library permission is required to select a banner.",
				);
				return;
			}

			const result = await ImagePicker.launchImageLibraryAsync({
				mediaTypes: ["images"],
				allowsEditing: true,
				aspect: [3, 1],
				quality: 0.85,
			});

			if (!result.canceled && result.assets[0]?.uri && user?.id) {
				setIsUploadingBanner(true);
				setError(null);
				try {
					const publicUrl = await uploadBanner(
						user.id,
						result.assets[0].uri,
						result.assets[0].fileName,
					);
					setBannerUrl(publicUrl);
				} catch (err: unknown) {
					const e = err as Error;
					setError(e.message || "Failed to upload banner image.");
				} finally {
					setIsUploadingBanner(false);
				}
			}
		} catch (err: unknown) {
			const e = err as Error;
			setError(e.message || "Unable to open photo picker.");
		}
	};

	const handleRemoveBanner = () => {
		setBannerUrl("");
	};

	const handleSave = async () => {
		if (!user?.id) return;
		const cleanUsername = username.trim().toLowerCase();
		if (cleanUsername.length < 1 || cleanUsername.length > 20) {
			setError("Username must be between 1 and 20 characters.");
			return;
		}
		if (!/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
			setError(
				"Username can only contain letters, numbers, and underscores.",
			);
			return;
		}
		if (isReservedUsername(cleanUsername)) {
			setError("This username is reserved for a special mention.");
			return;
		}
		if (displayName.trim().length > 50) {
			setError("Display name must be 50 characters or less.");
			return;
		}
		if (displayName.trim().length < 2) {
			setError("Display name must be at least 2 characters.");
			return;
		}
		if (bio.trim().length > 250) {
			setError("Bio must be 250 characters or less.");
			return;
		}

		const nextSocialErrors: Partial<Record<SocialPlatform, string>> = {};
		const normalizedSocialLinks: ProfileSocialLinksType = {};

		for (const platform of SOCIAL_PLATFORMS) {
			const result = normalizeSocialLinkInput(
				platform.key,
				socialInputs[platform.key] || "",
			);
			if (!result.ok) {
				nextSocialErrors[platform.key] = result.error;
			} else if (result.value) {
				normalizedSocialLinks[platform.key] = result.value;
			}
		}

		if (Object.keys(nextSocialErrors).length > 0) {
			setSocialErrors(nextSocialErrors);
			setError("Please fix invalid social media links before saving.");
			return;
		}

		setSocialErrors({});
		setIsSubmitting(true);
		setError(null);

		try {
			if (cleanUsername !== initialValues.username.toLowerCase()) {
				await changeUsername(user.id, cleanUsername);
			}

			const updated = await updateUserProfile(user.id, {
				username: cleanUsername,
				display_name: displayName.trim(),
				course: course,
				year_level: yearLevel,
				bio: bio.trim(),
				avatar_url: avatarUrl.trim() || null,
				banner_url: bannerUrl.trim() || null,
				social_links: normalizedSocialLinks,
			});
			setProfile(updated);
			onProfileUpdated?.(updated);
			onOpenChange(false);
		} catch (err: unknown) {
			const e = err as Error;
			setError(e.message || "Failed to update profile.");
		} finally {
			setIsSubmitting(false);
		}
	};

	const isInstructor = profile?.account_type === "instructor";
	const initials = (displayName || profile?.username || "MB")
		.slice(0, 2)
		.toUpperCase();
	const academicPreview = formatAcademicLabel({
		course,
		year_level: yearLevel,
	});
	const filledSocialCount = SOCIAL_PLATFORMS.filter(
		(p) => (socialInputs[p.key] || "").trim().length > 0,
	).length;
	const isSaveDisabled =
		!hasChanges || isSubmitting || isUploadingAvatar || isUploadingBanner;

	return (
		<Modal
			visible={open}
			animationType="slide"
			presentationStyle="fullScreen"
			statusBarTranslucent={true}
			navigationBarTranslucent={true}
			onRequestClose={() => onOpenChange(false)}>
			<ModalSurface>
				{/* Clean Non-Overlapping Header */}
				<View className="flex-row items-center justify-between border-b-2 border-border bg-background px-4 py-3">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Cancel editing profile"
						hitSlop={8}
						onPress={() => {
							triggerHaptic();
							onOpenChange(false);
						}}
						className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
						<ArrowLeft
							size={16}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					</Pressable>

					<View className="items-center">
						<Text className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
							EDIT PROFILE
						</Text>
						{isInstructor ? (
							<Text className="font-mono text-3xs tracking-widest text-muted-foreground uppercase">
								FACULTY PROFILE
							</Text>
						) : null}
					</View>

					<View className="size-9" />
				</View>

				{error && (
					<View className="mx-4 mt-3 flex-row items-center gap-2.5 border-2 border-destructive bg-destructive/10 p-3">
						<AlertCircle
							size={16}
							color={colors.destructive}
							strokeWidth={2.4}
						/>
						<Text className="flex-1 font-mono text-xs text-destructive">
							{error}
						</Text>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Dismiss error"
							onPress={() => setError(null)}
							hitSlop={8}>
							<X size={14} color={colors.destructive} />
						</Pressable>
					</View>
				)}

				<KeyboardAvoidingContainer className="flex-1">
					<KeyboardAwareScrollView
						avoidKeyboard={false}
						contentContainerStyle={{
							flexGrow: 1,
							paddingBottom: 28,
						}}
						showsVerticalScrollIndicator={false}
						keyboardShouldPersistTaps="handled"
						className="flex-1 px-4 pt-4">
						<View className="mx-auto w-full max-w-xl gap-5">
							{/* Section 1: Live User Identity Preview, Banner & Avatar */}
							<View className="bg-card shadow-neo">
								<View className="overflow-hidden border-2 border-border bg-card">
									<ProfileBannerCover
										bannerUrl={bannerUrl || null}
										guild={profile?.guild}
										accountType={profile?.account_type}
										height={104}>
										{isUploadingBanner ? (
											<View className="absolute inset-0 items-center justify-center bg-black/65">
												<ActivityIndicator
													color="#FFFFFF"
													size="small"
												/>
											</View>
										) : null}
									</ProfileBannerCover>

									<View className="border-t-2 border-border bg-card px-4 pb-4">
										<View className="flex-row items-end gap-3.5">
											<View className="-mt-9 size-18 items-center justify-center overflow-hidden border-2 border-border bg-surface">
												{isUploadingAvatar ? (
													<ActivityIndicator
														color={
															colors.foreground
														}
														size="small"
													/>
												) : avatarUrl &&
												  avatarUrl.startsWith(
														"http",
												  ) ? (
													<ExpoImage
														source={{
															uri: avatarUrl,
														}}
														style={{
															width: "100%",
															height: "100%",
														}}
														contentFit="cover"
													/>
												) : (
													<Text className="font-display text-2xl text-foreground uppercase">
														{initials}
													</Text>
												)}
											</View>

											<View className="min-w-0 flex-1 pt-2">
												<Text
													numberOfLines={1}
													className="font-ndot-caps text-lg leading-none text-foreground uppercase">
													{displayName.trim() ||
														profile?.username ||
														(isInstructor
															? "INSTRUCTOR"
															: "STUDENT")}
												</Text>
												<Text
													numberOfLines={1}
													className="mt-1 font-mono text-xs text-muted-foreground">
													@
													{username.trim() ||
														profile?.username ||
														"handle"}
												</Text>
											</View>
										</View>
									</View>

									{/* Docked Photo & Banner Action Rail */}
									<View className="flex-row border-t-2 border-border bg-surface">
										<View className="flex-1 flex-row border-r-2 border-border">
											<Pressable
												accessibilityRole="button"
												accessibilityLabel="Choose new profile photo"
												disabled={
													isUploadingAvatar ||
													isUploadingBanner
												}
												onPress={() => {
													triggerHaptic();
													void handlePickAvatar();
												}}
												className="min-h-11 flex-1 cursor-pointer flex-row items-center justify-center gap-1.5 px-2 active:bg-secondary">
												<Camera
													size={14}
													color={colors.foreground}
													strokeWidth={2.3}
												/>
												<Text
													numberOfLines={1}
													className="font-bold text-2xs tracking-widest text-foreground uppercase">
													{isUploadingAvatar
														? "UPLOADING..."
														: "PHOTO"}
												</Text>
											</Pressable>

											{avatarUrl ? (
												<Pressable
													accessibilityRole="button"
													accessibilityLabel="Remove profile photo"
													disabled={
														isUploadingAvatar ||
														isUploadingBanner
													}
													onPress={() => {
														triggerHaptic();
														handleRemoveAvatar();
													}}
													className="min-h-11 w-11 cursor-pointer items-center justify-center border-l-2 border-border active:bg-destructive/10">
													<Trash2
														size={14}
														color={
															colors.destructive
														}
														strokeWidth={2.3}
													/>
												</Pressable>
											) : null}
										</View>

										<View className="flex-1 flex-row">
											<Pressable
												accessibilityRole="button"
												accessibilityLabel={
													bannerUrl
														? "Change profile banner"
														: "Upload custom banner"
												}
												disabled={
													isUploadingAvatar ||
													isUploadingBanner
												}
												onPress={() => {
													triggerHaptic();
													void handlePickBanner();
												}}
												className="min-h-11 flex-1 cursor-pointer flex-row items-center justify-center gap-1.5 px-2 active:bg-secondary">
												<ImageIcon
													size={14}
													color={colors.foreground}
													strokeWidth={2.3}
												/>
												<Text
													numberOfLines={1}
													className="font-bold text-2xs tracking-widest text-foreground uppercase">
													{isUploadingBanner
														? "UPLOADING..."
														: bannerUrl
															? "BANNER"
															: "SET BANNER"}
												</Text>
											</Pressable>

											{bannerUrl ? (
												<Pressable
													accessibilityRole="button"
													accessibilityLabel="Reset banner to default animation"
													disabled={
														isUploadingAvatar ||
														isUploadingBanner
													}
													onPress={() => {
														triggerHaptic();
														handleRemoveBanner();
													}}
													className="min-h-11 w-11 cursor-pointer items-center justify-center border-l-2 border-border active:bg-destructive/10">
													<Trash2
														size={14}
														color={
															colors.destructive
														}
														strokeWidth={2.3}
													/>
												</Pressable>
											) : null}
										</View>
									</View>
								</View>
							</View>

							{/* Section 2: Identity & Bio */}
							<View className="bg-card shadow-neo">
								<View className="overflow-hidden border-2 border-border bg-card">
									<View className="flex-row items-center gap-2 border-b-2 border-border bg-surface px-4 py-2.5">
										<User
											size={14}
											color={colors.foreground}
											strokeWidth={2.4}
										/>
										<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
											IDENTITY &amp; BIO
										</Text>
									</View>

									<View className="gap-4 bg-card p-4">
										<NeoInput
											label="USERNAME (HANDLE)"
											value={username}
											onChangeText={(text) => {
												const clean = text
													.toLowerCase()
													.replace(/[^a-z0-9_]/g, "");
												setUsername(clean);
											}}
											placeholder="janedoe"
											maxLength={20}
											autoCapitalize="none"
											autoCorrect={false}
											startContent={
												<AtSign
													size={15}
													color={colors.foreground}
													strokeWidth={2.2}
												/>
											}
											helperText={`${username.length}/20 · Letters, numbers, underscores`}
										/>

										<NeoInput
											label="DISPLAY NAME"
											value={displayName}
											onChangeText={setDisplayName}
											placeholder="e.g. Alex Rivera"
											maxLength={50}
											startContent={
												<User
													size={15}
													color={colors.foreground}
													strokeWidth={2.2}
												/>
											}
										/>

										<NeoInput
											label="BIO / INTEL"
											value={bio}
											onChangeText={setBio}
											placeholder={
												isInstructor
													? "Briefly describe your courses taught, research focus, or office hours..."
													: "Briefly describe your campus focus, stack, or projects..."
											}
											multiline
											numberOfLines={4}
											maxLength={250}
											textAlignVertical="top"
											inputWrapperClassName="items-start py-1"
											className="min-h-24"
											startContent={
												<View className="pt-2">
													<FileText
														size={15}
														color={
															colors.foreground
														}
														strokeWidth={2.2}
													/>
												</View>
											}
											helperText={`${bio.length}/250 characters`}
										/>
									</View>
								</View>
							</View>

							{/* Section 3: Social Links */}
							<View className="bg-card shadow-neo">
								<View className="overflow-hidden border-2 border-border bg-card">
									<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-4 py-2.5">
										<View className="flex-row items-center gap-2">
											<Link2
												size={14}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
												SOCIAL LINKS
											</Text>
										</View>
										{filledSocialCount > 0 ? (
											<View className="border border-border bg-primary px-2 py-0.5">
												<Text className="font-bold text-3xs tracking-widest text-primary-foreground uppercase tabular-nums">
													{filledSocialCount} /{" "}
													{SOCIAL_PLATFORMS.length}
												</Text>
											</View>
										) : null}
									</View>

									<View className="gap-3.5 bg-card p-4">
										<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
											Add usernames or full URLs. Blank
											fields stay hidden on your profile.
										</Text>

										{SOCIAL_PLATFORMS.map((platform) => {
											const val =
												socialInputs[platform.key] ||
												"";
											return (
												<NeoInput
													key={platform.key}
													label={platform.label}
													value={val}
													onChangeText={(text) => {
														setSocialInputs(
															(prev) => ({
																...prev,
																[platform.key]:
																	text,
															}),
														);
														if (
															socialErrors[
																platform.key
															]
														) {
															setSocialErrors(
																(prev) => ({
																	...prev,
																	[platform.key]:
																		undefined,
																}),
															);
														}
													}}
													placeholder={
														platform.placeholder
													}
													autoCapitalize="none"
													autoCorrect={false}
													keyboardType="url"
													error={
														socialErrors[
															platform.key
														]
													}
													startContent={
														<SocialBrandIcon
															platform={
																platform.key
															}
															size={15}
															color={
																colors.foreground
															}
														/>
													}
													endContent={
														val.trim().length >
														0 ? (
															<Pressable
																accessibilityRole="button"
																accessibilityLabel={`Clear ${platform.label} link`}
																hitSlop={8}
																onPress={() => {
																	setSocialInputs(
																		(
																			prev,
																		) => ({
																			...prev,
																			[platform.key]:
																				"",
																		}),
																	);
																	if (
																		socialErrors[
																			platform
																				.key
																		]
																	) {
																		setSocialErrors(
																			(
																				prev,
																			) => ({
																				...prev,
																				[platform.key]:
																					undefined,
																			}),
																		);
																	}
																}}
																className="cursor-pointer p-1">
																<X
																	size={14}
																	color={
																		colors.mutedForeground
																	}
																	strokeWidth={
																		2.3
																	}
																/>
															</Pressable>
														) : null
													}
												/>
											);
										})}
									</View>
								</View>
							</View>

							{/* Section 4: Academic Classification */}
							<View className="bg-card shadow-neo">
								<View className="overflow-hidden border-2 border-border bg-card">
									<View className="flex-row items-center justify-between border-b-2 border-border bg-surface px-4 py-2.5">
										<View className="flex-row items-center gap-2">
											<GraduationCap
												size={14}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text className="font-mono text-2xs tracking-widest text-muted-foreground uppercase">
												ACADEMIC CLASSIFICATION
											</Text>
										</View>
										{academicPreview ? (
											<View className="border border-border bg-primary px-2 py-0.5">
												<Text className="font-bold text-3xs tracking-widest text-primary-foreground uppercase">
													{academicPreview}
												</Text>
											</View>
										) : null}
									</View>

									<View className="gap-4 bg-card p-4">
										{/* Degree Course Segmented Control */}
										<View>
											<Text className="mb-1.5 font-bold text-2xs tracking-widest text-foreground uppercase">
												{isInstructor
													? "PROGRAM / DEGREE"
													: "DEGREE COURSE"}
											</Text>
											<View className="flex-row overflow-hidden border-2 border-border bg-surface">
												{(
													["BSIT", "BSCS"] as Course[]
												).map((c, idx) => {
													const isSelected =
														course === c;
													return (
														<Pressable
															key={c}
															accessibilityRole="radio"
															accessibilityState={{
																checked:
																	isSelected,
															}}
															onPress={() => {
																triggerHaptic();
																setCourse(
																	isSelected
																		? null
																		: c,
																);
															}}
															className={`h-11 flex-1 items-center justify-center ${
																idx === 0
																	? "border-r-2 border-border"
																	: ""
															} ${
																isSelected
																	? "bg-primary"
																	: "bg-surface active:bg-secondary"
															}`}>
															<Text
																className={`font-bold text-xs tracking-widest uppercase ${
																	isSelected
																		? "text-primary-foreground"
																		: "text-foreground"
																}`}>
																{c}
															</Text>
														</Pressable>
													);
												})}
											</View>
										</View>

										{/* Year Level Segmented Control */}
										<View>
											<Text className="mb-1.5 font-bold text-2xs tracking-widest text-foreground uppercase">
												YEAR LEVEL
											</Text>
											<View className="flex-row overflow-hidden border-2 border-border bg-surface">
												{YEAR_LEVEL_OPTIONS.map(
													(option, idx) => {
														const isSelected =
															yearLevel ===
															option.value;
														const isLast =
															idx ===
															YEAR_LEVEL_OPTIONS.length -
																1;
														return (
															<Pressable
																key={
																	option.value
																}
																accessibilityRole="radio"
																accessibilityLabel={
																	option.longLabel
																}
																accessibilityState={{
																	checked:
																		isSelected,
																}}
																onPress={() => {
																	triggerHaptic();
																	setYearLevel(
																		isSelected
																			? null
																			: option.value,
																	);
																}}
																className={`h-11 flex-1 items-center justify-center px-1 ${
																	!isLast
																		? "border-r-2 border-border"
																		: ""
																} ${
																	isSelected
																		? "bg-primary"
																		: "bg-surface active:bg-secondary"
																}`}>
																<Text
																	numberOfLines={
																		1
																	}
																	className={`font-bold text-xs tracking-wider uppercase ${
																		isSelected
																			? "text-primary-foreground"
																			: "text-foreground"
																	}`}>
																	{
																		option.shortLabel
																	}
																</Text>
															</Pressable>
														);
													},
												)}
											</View>
										</View>
									</View>
								</View>
							</View>
						</View>
					</KeyboardAwareScrollView>

					{/* Sticky Bottom Save Bar */}
					<View className="border-t-2 border-border bg-card px-4 py-3">
						<View className="mx-auto w-full max-w-xl flex-row gap-2.5">
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Cancel"
								onPress={() => {
									triggerHaptic();
									onOpenChange(false);
								}}
								className="h-12 items-center justify-center border-2 border-border bg-surface px-4 active:bg-secondary">
								<Text className="font-bold text-xs tracking-widest text-foreground uppercase">
									CANCEL
								</Text>
							</Pressable>

							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Save profile changes"
								disabled={isSaveDisabled}
								onPress={() => {
									triggerHaptic();
									void handleSave();
								}}
								className={`h-12 flex-1 flex-row items-center justify-center gap-2 border-2 border-border px-4 active:opacity-85 ${
									isSaveDisabled
										? "bg-secondary"
										: "bg-neo-green"
								}`}>
								{isSubmitting ||
								isUploadingAvatar ||
								isUploadingBanner ? (
									<ActivityIndicator
										size="small"
										color={
											isSaveDisabled
												? colors.mutedForeground
												: colors.inkOnAccent
										}
									/>
								) : (
									<>
										<Check
											size={15}
											color={
												isSaveDisabled
													? colors.mutedForeground
													: colors.inkOnAccent
											}
											strokeWidth={2.8}
										/>
										<Text
											className={`font-bold text-xs tracking-widest uppercase ${
												isSaveDisabled
													? "text-muted-foreground"
													: "text-neo-ink"
											}`}>
											SAVE CHANGES
										</Text>
									</>
								)}
							</Pressable>
						</View>
					</View>
				</KeyboardAvoidingContainer>
			</ModalSurface>
		</Modal>
	);
}
