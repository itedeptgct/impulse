import { formatFullLegalName } from "@auth/utils/academic";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import {
	AlertCircle,
	ArrowLeft,
	CheckCircle2,
	CheckSquare,
	ExternalLink,
	FlipHorizontal2,
	GraduationCap,
	Maximize2,
	Moon,
	RefreshCw,
	RotateCcw,
	RotateCw,
	Square,
	Sun,
	User,
	XCircle,
	ZoomIn,
	ZoomOut,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Linking,
	Modal,
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";

import {
	KeyboardAvoidingContainer,
	KeyboardAwareScrollView,
	ModalSurface,
	NeoBadge,
	NeoButton,
} from "@/components/ui";
import { PostMediaLightboxModal } from "@/features/posts/components/PostMediaLightboxModal";
import { useThemeColors } from "@/theme";

import { getDocumentPreviewUrl } from "../api";
import type { AdminVerificationItem } from "../types";
import { VERIFICATION_REJECTION_PRESETS } from "../utils/verification";

export interface DocumentInspectorModalProps {
	item: AdminVerificationItem | null;
	open: boolean;
	onClose: () => void;
	onApprove: (id: string) => Promise<void>;
	onReject: (
		id: string,
		reason: string,
		options?: { deleteAccount?: boolean },
	) => Promise<void>;
	isProcessing: boolean;
}

const ZOOM_STEPS = [1, 1.5, 2, 2.5, 3] as const;

export function DocumentInspectorModal({
	item,
	open,
	onClose,
	onApprove,
	onReject,
	isProcessing,
}: DocumentInspectorModalProps) {
	const colors = useThemeColors();
	const [rotation, setRotation] = useState(0);
	const [zoom, setZoom] = useState<number>(1);
	const [flipX, setFlipX] = useState(false);
	const [lightBackdrop, setLightBackdrop] = useState(false);
	const [isLightboxOpen, setIsLightboxOpen] = useState(false);
	const [stageWidth, setStageWidth] = useState(520);
	const [isRejecting, setIsRejecting] = useState(false);
	const [rejectReason, setRejectReason] = useState("");
	const [rejectError, setRejectError] = useState<string | null>(null);
	const [deleteAccount, setDeleteAccount] = useState(false);
	const [fetchedUrl, setFetchedUrl] = useState<string | null>(null);
	const [hasLoadedUrl, setHasLoadedUrl] = useState(false);

	const prevOpenRef = useRef(open);
	const prevItemIdRef = useRef<string | null>(null);

	useEffect(() => {
		if (
			open &&
			(!prevOpenRef.current || prevItemIdRef.current !== item?.id)
		) {
			queueMicrotask(() => {
				setRotation(0);
				setZoom(1);
				setFlipX(false);
				setIsLightboxOpen(false);
				setIsRejecting(false);
				setRejectReason("");
				setRejectError(null);
				setDeleteAccount(false);
				setFetchedUrl(null);
				setHasLoadedUrl(false);
			});
		}
		prevOpenRef.current = open;
		prevItemIdRef.current = item?.id ?? null;
	}, [open, item?.id]);

	useEffect(() => {
		let isMounted = true;
		if (open && item?.document_url && !item.documentSignedUrl) {
			void getDocumentPreviewUrl(item.document_url).then((url) => {
				if (isMounted) {
					setFetchedUrl(url);
					setHasLoadedUrl(true);
				}
			});
		}
		return () => {
			isMounted = false;
		};
	}, [open, item?.id, item?.document_url, item?.documentSignedUrl]);

	if (!item) return null;

	const activeUrl = item.documentSignedUrl || fetchedUrl;
	const isLoadingUrl =
		open && !activeUrl && !hasLoadedUrl && Boolean(item.document_url);

	const handleRotateCw = () => {
		setRotation((prev) => (prev + 90) % 360);
	};

	const handleRotateCcw = () => {
		setRotation((prev) => (prev + 270) % 360);
	};

	const handleZoomIn = () => {
		setZoom((prev) => {
			const next = ZOOM_STEPS.find((step) => step > prev);
			return next ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
		});
	};

	const handleZoomOut = () => {
		setZoom((prev) => {
			const reversed = [...ZOOM_STEPS].reverse();
			const next = reversed.find((step) => step < prev);
			return next ?? 1;
		});
	};

	const handleResetTransforms = () => {
		setRotation(0);
		setZoom(1);
		setFlipX(false);
	};

	const isTransformModified = rotation !== 0 || zoom !== 1 || flipX;

	const handleOpenExternal = () => {
		if (activeUrl) {
			void Linking.openURL(activeUrl);
		}
	};

	const isPending = item.status === "pending";
	const isAlreadyDecided =
		item.status === "approved" || item.status === "rejected";

	const handleConfirmReject = async () => {
		if (!isPending) return;
		if (!rejectReason.trim()) {
			setRejectError(
				"Please provide a reason for rejecting this document.",
			);
			return;
		}
		setRejectError(null);
		await onReject(item.id, rejectReason.trim(), { deleteAccount });
		setIsRejecting(false);
		setRejectReason("");
		setDeleteAccount(false);
		onClose();
	};

	const handleConfirmApprove = async () => {
		if (!isPending) return;
		await onApprove(item.id);
		onClose();
	};

	const handleDismiss = () => {
		if (isLightboxOpen) {
			setIsLightboxOpen(false);
			return;
		}
		setIsRejecting(false);
		setRejectReason("");
		setRejectError(null);
		setDeleteAccount(false);
		onClose();
	};

	const legalName = formatFullLegalName(
		item.profile?.first_name,
		item.profile?.last_name,
	);
	const isInstructorRequest = item.requested_account_type === "instructor";
	const applicantName = item.profile?.username
		? `@${item.profile.username}`
		: "Applicant";
	const applicantEmail = item.profile?.email || "No email available";
	const accountUserId = item.profile?.id || item.user_id;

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
						accessibilityLabel="Close document inspection"
						hitSlop={8}
						onPress={handleDismiss}
						className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
						<ArrowLeft
							size={16}
							color={colors.foreground}
							strokeWidth={2.5}
						/>
					</Pressable>

					<Text className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
						DOCUMENT REVIEW
					</Text>

					<View className="flex-row items-center gap-2">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Rotate document clockwise"
							hitSlop={6}
							onPress={handleRotateCw}
							className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
							<RotateCw
								size={15}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
						{activeUrl ? (
							<>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Open document in full screen media view"
									hitSlop={6}
									onPress={() => setIsLightboxOpen(true)}
									className="size-9 items-center justify-center border-2 border-border bg-neo-green shadow-neo-xs active:translate-x-px active:translate-y-px">
									<Maximize2
										size={15}
										color={colors.inkOnAccent}
										strokeWidth={2.5}
									/>
								</Pressable>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Open document externally"
									hitSlop={6}
									onPress={handleOpenExternal}
									className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
									<ExternalLink
										size={15}
										color={colors.foreground}
										strokeWidth={2.5}
									/>
								</Pressable>
							</>
						) : null}
					</View>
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
							{/* High-Contrast Document Stage */}
							<View
								className={`overflow-hidden border-2 border-border shadow-neo ${
									lightBackdrop
										? "bg-white"
										: "bg-primary-container"
								}`}>
								<View
									onLayout={(e) => {
										const nextWidth = Math.round(
											e.nativeEvent.layout.width,
										);
										if (nextWidth > 0) {
											setStageWidth(nextWidth);
										}
									}}
									className={`min-h-80 w-full items-center justify-center p-3`}>
									{isLoadingUrl ? (
										<View className="items-center justify-center gap-2.5 py-16">
											<ActivityIndicator
												size="large"
												color={
													lightBackdrop
														? colors.inkOnAccent
														: "#f0f6fc"
												}
											/>
											<Text
												className={`font-mono text-xs uppercase ${
													lightBackdrop
														? "text-neo-ink"
														: "text-on-primary-container"
												}`}>
												FETCHING DOCUMENT PREVIEW...
											</Text>
										</View>
									) : activeUrl ? (
										zoom > 1 ? (
											<ScrollView
												style={{
													width: "100%",
													height: 360,
												}}
												nestedScrollEnabled
												showsVerticalScrollIndicator
												contentContainerStyle={{
													alignItems: "center",
													justifyContent: "center",
												}}>
												<ScrollView
													horizontal
													nestedScrollEnabled
													showsHorizontalScrollIndicator>
													<Image
														source={{
															uri: activeUrl,
														}}
														style={{
															width: Math.max(
																240,
																(stageWidth -
																	24) *
																	zoom,
															),
															height: 360 * zoom,
															transform: [
																{
																	rotate: `${rotation}deg`,
																},
																{
																	scaleX: flipX
																		? -1
																		: 1,
																},
															],
														}}
														contentFit="contain"
														transition={200}
													/>
												</ScrollView>
											</ScrollView>
										) : (
											<Pressable
												accessibilityRole="button"
												accessibilityLabel="Tap to open document in full screen media view"
												onPress={() =>
													setIsLightboxOpen(true)
												}
												className="w-full cursor-pointer active:opacity-95">
												<Image
													source={{ uri: activeUrl }}
													style={{
														width: "100%",
														height: 360,
														transform: [
															{
																rotate: `${rotation}deg`,
															},
															{
																scaleX: flipX
																	? -1
																	: 1,
															},
														],
													}}
													contentFit="contain"
													transition={200}
												/>
											</Pressable>
										)
									) : (
										<View className="items-center justify-center gap-2.5 px-4 py-16">
											<AlertCircle
												size={28}
												color={colors.destructive}
												strokeWidth={2.5}
											/>
											<Text
												className={`text-center font-mono text-xs ${
													lightBackdrop
														? "text-neo-ink"
														: "text-white"
												}`}>
												Document image could not be
												loaded or URL has expired.
											</Text>
										</View>
									)}
								</View>

								{/* Inspection Toolbar */}
								<View className="gap-2 border-t-2 border-border bg-card px-3 py-2.5">
									<View className="flex-row items-center justify-between gap-2">
										<Text className="font-mono text-2xs tracking-wider text-muted-foreground uppercase tabular-nums">
											ROT {rotation}° ·{" "}
											{Math.round(zoom * 100)}%
											{flipX ? " · FLIP" : ""}
										</Text>
										{activeUrl ? (
											<Pressable
												accessibilityRole="button"
												accessibilityLabel="Open media viewer"
												onPress={() =>
													setIsLightboxOpen(true)
												}
												className="flex-row items-center gap-1.5 border border-border bg-neo-green px-2.5 py-1 active:opacity-80">
												<Maximize2
													size={11}
													color={colors.inkOnAccent}
													strokeWidth={2.6}
												/>
												<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
													MEDIA VIEW
												</Text>
											</Pressable>
										) : null}
									</View>

									<View className="flex-row flex-wrap items-center gap-1.5">
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Rotate counter-clockwise 90 degrees"
											onPress={handleRotateCcw}
											className="flex-row items-center gap-1 border border-border bg-surface px-2.5 py-1.5 active:opacity-75">
											<RotateCcw
												size={12}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text className="font-bold text-3xs text-foreground uppercase">
												-90°
											</Text>
										</Pressable>

										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Rotate clockwise 90 degrees"
											onPress={handleRotateCw}
											className="flex-row items-center gap-1 border border-border bg-surface px-2.5 py-1.5 active:opacity-75">
											<RotateCw
												size={12}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text className="font-bold text-3xs text-foreground uppercase">
												+90°
											</Text>
										</Pressable>

										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Zoom out"
											disabled={zoom <= 1}
											onPress={handleZoomOut}
											className={`flex-row items-center gap-1 border border-border bg-surface px-2.5 py-1.5 ${
												zoom <= 1
													? "opacity-40"
													: "active:opacity-75"
											}`}>
											<ZoomOut
												size={12}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
										</Pressable>

										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Zoom in"
											disabled={
												zoom >=
												ZOOM_STEPS[
													ZOOM_STEPS.length - 1
												]
											}
											onPress={handleZoomIn}
											className={`flex-row items-center gap-1 border border-border bg-surface px-2.5 py-1.5 ${
												zoom >=
												ZOOM_STEPS[
													ZOOM_STEPS.length - 1
												]
													? "opacity-40"
													: "active:opacity-75"
											}`}>
											<ZoomIn
												size={12}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
										</Pressable>

										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Flip horizontally"
											accessibilityState={{
												selected: flipX,
											}}
											onPress={() =>
												setFlipX((prev) => !prev)
											}
											className={`flex-row items-center gap-1 border px-2.5 py-1.5 active:opacity-75 ${
												flipX
													? "border-border bg-neo-yellow"
													: "border-border bg-surface"
											}`}>
											<FlipHorizontal2
												size={12}
												color={
													flipX
														? colors.inkOnAccent
														: colors.foreground
												}
												strokeWidth={2.4}
											/>
											<Text
												className={`font-bold text-3xs uppercase ${
													flipX
														? "text-neo-ink"
														: "text-foreground"
												}`}>
												FLIP
											</Text>
										</Pressable>

										<Pressable
											accessibilityRole="button"
											accessibilityLabel={
												lightBackdrop
													? "Switch to dark backdrop"
													: "Switch to light backdrop"
											}
											onPress={() =>
												setLightBackdrop(
													(prev) => !prev,
												)
											}
											className={`flex-row items-center gap-1 border px-2.5 py-1.5 active:opacity-75 ${
												lightBackdrop
													? "border-border bg-neo-yellow"
													: "border-border bg-surface"
											}`}>
											{lightBackdrop ? (
												<Moon
													size={12}
													color={colors.inkOnAccent}
													strokeWidth={2.4}
												/>
											) : (
												<Sun
													size={12}
													color={colors.foreground}
													strokeWidth={2.4}
												/>
											)}
											<Text
												className={`font-bold text-3xs uppercase ${
													lightBackdrop
														? "text-neo-ink"
														: "text-foreground"
												}`}>
												{lightBackdrop
													? "DARK BG"
													: "LIGHT BG"}
											</Text>
										</Pressable>

										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Reset image transforms"
											disabled={!isTransformModified}
											onPress={handleResetTransforms}
											className={`flex-row items-center gap-1 border border-border bg-surface px-2.5 py-1.5 ${
												!isTransformModified
													? "opacity-40"
													: "active:opacity-75"
											}`}>
											<RefreshCw
												size={12}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text className="font-bold text-3xs text-foreground uppercase">
												RESET
											</Text>
										</Pressable>
									</View>
								</View>
							</View>

							{/* Applicant Record Card */}
							<View className="gap-2.5 border-2 border-border bg-card p-4 shadow-neo-sm">
								<View className="flex-row items-center justify-between border-b-2 border-border pb-2.5">
									<Text className="font-bold text-xs tracking-widest text-foreground uppercase">
										APPLICANT RECORD
									</Text>
									<NeoBadge
										variant={
											item.status === "approved"
												? "primary"
												: item.status === "rejected"
													? "destructive"
													: "default"
										}
										size="sm">
										{item.status.toUpperCase()}
									</NeoBadge>
								</View>

								<View className="flex-row items-center justify-between gap-3 border-b border-border/20 pb-2">
									<Text className="font-mono text-xs text-muted-foreground">
										Account Type
									</Text>
									<NeoBadge
										variant={
											isInstructorRequest
												? "warning"
												: "outline"
										}
										size="sm"
										className={
											isInstructorRequest
												? "border-2 border-border"
												: "border-2 border-border bg-surface"
										}
										startContent={
											isInstructorRequest ? (
												<GraduationCap
													size={10}
													color={colors.inkOnAccent}
													strokeWidth={2.5}
												/>
											) : (
												<User
													size={10}
													color={colors.foreground}
													strokeWidth={2.5}
												/>
											)
										}>
										{isInstructorRequest
											? "INSTRUCTOR"
											: "STUDENT"}
									</NeoBadge>
								</View>

								{legalName ? (
									<View className="flex-row items-center justify-between gap-3 border-b border-border/20 pb-2">
										<Text className="font-mono text-xs text-muted-foreground">
											Legal Name
										</Text>
										<Text
											numberOfLines={1}
											className="flex-1 text-right font-bold text-xs text-foreground">
											{legalName}
										</Text>
									</View>
								) : null}

								<View className="flex-row items-center justify-between gap-3 border-b border-border/20 pb-2">
									<Text className="font-mono text-xs text-muted-foreground">
										Username
									</Text>
									<Text
										numberOfLines={1}
										className="flex-1 text-right font-bold text-xs text-foreground">
										{applicantName}
									</Text>
								</View>

								<View className="flex-row items-center justify-between gap-3 border-b border-border/20 pb-2">
									<Text className="font-mono text-xs text-muted-foreground">
										Email
									</Text>
									<Text
										numberOfLines={1}
										selectable
										selectionColor={
											colors.selectionHighlight
										}
										className="flex-1 text-right font-mono text-xs text-foreground">
										{applicantEmail}
									</Text>
								</View>

								<View className="flex-row items-center justify-between gap-3 border-b border-border/20 pb-2">
									<Text className="font-mono text-xs text-muted-foreground">
										User ID
									</Text>
									<Text
										numberOfLines={1}
										selectable
										selectionColor={
											colors.selectionHighlight
										}
										className="flex-1 text-right font-code text-2xs text-foreground">
										{accountUserId}
									</Text>
								</View>

								<View className="flex-row items-center justify-between gap-3">
									<Text className="font-mono text-xs text-muted-foreground">
										Submitted
									</Text>
									<Text className="font-mono text-xs text-foreground">
										{new Date(
											item.created_at,
										).toLocaleString()}
									</Text>
								</View>
							</View>

							{item.status === "rejected" &&
								item.rejection_reason && (
									<View className="border-2 border-destructive bg-destructive/10 p-4 shadow-neo-xs">
										<Text className="font-bold text-xs tracking-wider text-destructive uppercase">
											PREVIOUS REJECTION FEEDBACK
										</Text>
										<Text className="mt-1.5 font-mono text-xs leading-relaxed text-destructive">
											{item.rejection_reason}
										</Text>
									</View>
								)}

							{isRejecting && isPending && (
								<View className="border-2 border-destructive bg-surface p-4 shadow-neo">
									<Text className="font-bold text-sm tracking-wider text-foreground uppercase">
										REASON FOR REJECTION
									</Text>
									<Text className="mt-1 font-mono text-xs leading-relaxed text-muted-foreground">
										Select a preset reason or enter custom
										guidance for the applicant:
									</Text>

									<View className="mt-3 flex-col gap-2">
										{VERIFICATION_REJECTION_PRESETS.map(
											(preset, index) => {
												const isSelected =
													rejectReason === preset;
												return (
													<Pressable
														key={index}
														accessibilityRole="button"
														onPress={() => {
															setRejectReason(
																preset,
															);
															if (rejectError)
																setRejectError(
																	null,
																);
														}}
														className={`min-h-10 justify-center border-2 border-border px-3 py-2 active:translate-x-px active:translate-y-px ${
															isSelected
																? "bg-primary shadow-neo-xs"
																: "bg-card"
														}`}>
														<Text
															className={`font-mono text-xs ${
																isSelected
																	? "text-primary-foreground"
																	: "text-foreground"
															}`}>
															{preset}
														</Text>
													</Pressable>
												);
											},
										)}
									</View>

									<TextInput
										value={rejectReason}
										onChangeText={(val) => {
											setRejectReason(val);
											if (rejectError)
												setRejectError(null);
										}}
										placeholder="Explain why the document was rejected..."
										placeholderTextColor={
											colors.placeholder
										}
										multiline
										numberOfLines={3}
										style={{
											minHeight: 88,
											textAlignVertical: "top",
										}}
										className="mt-3 border-2 border-border bg-card p-3 font-mono text-xs leading-relaxed text-foreground"
									/>
									{rejectError && (
										<View className="mt-2 flex-row items-center gap-2 border-2 border-destructive bg-destructive/10 p-2.5">
											<AlertCircle
												size={14}
												color={colors.destructive}
												strokeWidth={2.5}
											/>
											<Text className="flex-1 font-mono text-xs text-destructive">
												{rejectError}
											</Text>
										</View>
									)}

									<Pressable
										onPress={() => {
											if (Platform.OS !== "web") {
												Haptics.impactAsync(
													Haptics.ImpactFeedbackStyle
														.Light,
												).catch(() => {});
											}
											setDeleteAccount((prev) => !prev);
										}}
										accessibilityRole="checkbox"
										accessibilityState={{
											checked: deleteAccount,
										}}
										className={`mt-3 flex-row items-start gap-2.5 border-2 p-3 ${
											deleteAccount
												? "border-destructive bg-destructive/12"
												: "border-border bg-background"
										}`}>
										<View className="mt-0.5">
											{deleteAccount ? (
												<CheckSquare
													size={16}
													color={colors.destructive}
													strokeWidth={2.5}
												/>
											) : (
												<Square
													size={16}
													color={colors.foreground}
													strokeWidth={2.5}
												/>
											)}
										</View>
										<View className="flex-1">
											<Text
												className={`font-bold text-xs ${
													deleteAccount
														? "text-destructive"
														: "text-foreground"
												}`}>
												Also permanently delete user
												account &amp; ID photo
											</Text>
											{deleteAccount && (
												<Text className="mt-1 font-mono text-2xs leading-relaxed text-destructive">
													WARNING: Sends the rejection
													email, then permanently
													deletes this account,
													profile, and uploaded ID
													image. This cannot be
													undone.
												</Text>
											)}
										</View>
									</Pressable>

									<View className="mt-4 flex-row gap-2.5">
										<NeoButton
											size="md"
											variant="outline"
											className="bg-surface"
											onPress={() => {
												setIsRejecting(false);
												setDeleteAccount(false);
											}}>
											Cancel
										</NeoButton>
										<NeoButton
											size="md"
											variant="destructive"
											className="flex-1"
											disabled={
												isProcessing || !isPending
											}
											loading={isProcessing}
											onPress={handleConfirmReject}>
											{deleteAccount
												? "Reject & Delete"
												: "Confirm Rejection"}
										</NeoButton>
									</View>
								</View>
							)}
						</View>
					</KeyboardAwareScrollView>

					<View className="border-t-2 border-border bg-background px-4 py-3">
						<View className="mx-auto w-full max-w-xl gap-2">
							{isAlreadyDecided ? (
								<Text className="text-center font-mono text-2xs tracking-wider text-muted-foreground uppercase">
									{item.status === "approved"
										? "ALREADY APPROVED — REVIEW ACTIONS LOCKED"
										: "ALREADY REJECTED — AWAITING RESUBMISSION"}
								</Text>
							) : null}
							<View className="w-full">
								{!isRejecting || !isPending ? (
									<View
										key="doc-footer-decision-row"
										className="flex-row items-center gap-3">
										<NeoButton
											key="doc-reject-btn"
											size="lg"
											variant="destructive"
											className="flex-1"
											disabled={
												isProcessing || !isPending
											}
											accessibilityLabel={
												isAlreadyDecided
													? `Reject disabled, verification already ${item.status}`
													: "Reject verification"
											}
											startContent={
												<XCircle
													size={16}
													color={
														colors.destructiveForeground
													}
													strokeWidth={2.5}
												/>
											}
											onPress={() =>
												setIsRejecting(true)
											}>
											Reject
										</NeoButton>
										<NeoButton
											key="doc-approve-btn"
											size="lg"
											variant="primary"
											className="flex-1"
											disabled={
												isProcessing || !isPending
											}
											accessibilityLabel={
												isAlreadyDecided
													? `Approve disabled, verification already ${item.status}`
													: "Approve verification"
											}
											loading={isProcessing}
											startContent={
												!isProcessing ? (
													<CheckCircle2
														size={16}
														color={
															colors.primaryForeground
														}
														strokeWidth={2.5}
													/>
												) : undefined
											}
											onPress={handleConfirmApprove}>
											Approve
										</NeoButton>
									</View>
								) : (
									<View
										key="doc-footer-back-row"
										className="flex-row items-center">
										<NeoButton
											key="doc-back-btn"
											size="md"
											variant="outline"
											className="flex-1 bg-surface"
											onPress={() => {
												setIsRejecting(false);
												setDeleteAccount(false);
											}}>
											Back to Inspection
										</NeoButton>
									</View>
								)}
							</View>
						</View>
					</View>
				</KeyboardAvoidingContainer>

				<PostMediaLightboxModal
					visible={isLightboxOpen && Boolean(activeUrl)}
					mediaUrls={activeUrl ? [activeUrl] : []}
					onClose={() => setIsLightboxOpen(false)}
					inlineOverlay={true}
				/>
			</ModalSurface>
		</Modal>
	);
}
