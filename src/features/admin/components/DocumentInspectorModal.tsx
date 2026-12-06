import { formatFullLegalName } from "@auth/utils/academic";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import {
	AlertCircle,
	ArrowLeft,
	CheckCircle2,
	CheckSquare,
	ExternalLink,
	GraduationCap,
	RotateCw,
	Square,
	User,
	XCircle,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Linking,
	Modal,
	Platform,
	Pressable,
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

export function DocumentInspectorModal({
	item,
	open,
	onClose,
	onApprove,
	onReject,
	isProcessing,
}: DocumentInspectorModalProps) {
	const [rotation, setRotation] = useState(0);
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
			setRotation(0);
			setIsRejecting(false);
			setRejectReason("");
			setRejectError(null);
			setDeleteAccount(false);
			setFetchedUrl(null);
			setHasLoadedUrl(false);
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

	const handleRotate = () => {
		setRotation((prev) => (prev + 90) % 360);
	};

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
							color="#000000"
							strokeWidth={2.5}
						/>
					</Pressable>

					<Text className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
						DOCUMENT REVIEW
					</Text>

					<View className="flex-row items-center gap-2">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Rotate document image"
							hitSlop={6}
							onPress={handleRotate}
							className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
							<RotateCw
								size={15}
								color="#000000"
								strokeWidth={2.5}
							/>
						</Pressable>
						{activeUrl ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Open document externally"
								hitSlop={6}
								onPress={handleOpenExternal}
								className="size-9 items-center justify-center border-2 border-border bg-surface shadow-neo-xs active:translate-x-px active:translate-y-px">
								<ExternalLink
									size={15}
									color="#000000"
									strokeWidth={2.5}
								/>
							</Pressable>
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
							<View className="overflow-hidden border-2 border-border bg-primary-container shadow-neo">
								<View className="min-h-80 w-full items-center justify-center p-3">
									{isLoadingUrl ? (
										<View className="items-center justify-center gap-2.5 py-16">
											<ActivityIndicator
												size="large"
												color="#faf9f5"
											/>
											<Text className="font-mono text-xs text-inverse-primary uppercase">
												FETCHING DOCUMENT PREVIEW...
											</Text>
										</View>
									) : activeUrl ? (
										<Image
											source={{ uri: activeUrl }}
											style={{
												width: "100%",
												height: 360,
												transform: [
													{
														rotate: `${rotation}deg`,
													},
												],
											}}
											contentFit="contain"
											transition={200}
										/>
									) : (
										<View className="items-center justify-center gap-2.5 px-4 py-16">
											<AlertCircle
												size={28}
												color="#ff2a00"
												strokeWidth={2.5}
											/>
											<Text className="text-center font-mono text-xs text-inverse-on-surface">
												Document image could not be
												loaded or URL has expired.
											</Text>
										</View>
									)}
								</View>

								<View className="flex-row items-center justify-between border-t-2 border-border bg-inverse-surface px-3.5 py-2">
									<Text className="font-mono text-2xs tracking-wider text-inverse-primary uppercase">
										ORIENTATION: {rotation}°
									</Text>
									<Pressable
										accessibilityRole="button"
										onPress={handleRotate}
										className="flex-row items-center gap-1.5 border border-inverse-primary/40 bg-primary-container px-2.5 py-1 active:opacity-75">
										<RotateCw
											size={11}
											color="#faf9f5"
											strokeWidth={2.5}
										/>
										<Text className="font-bold text-2xs tracking-wider text-inverse-on-surface uppercase">
											ROTATE 90°
										</Text>
									</Pressable>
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
													color="#000000"
													strokeWidth={2.5}
												/>
											) : (
												<User
													size={10}
													color="#000000"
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
										placeholderTextColor="rgba(0, 0, 0, 0.45)"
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
												color="#ff2a00"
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
													color="#ff2a00"
													strokeWidth={2.5}
												/>
											) : (
												<Square
													size={16}
													color="#000000"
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
							<View className="flex-row items-center gap-3">
								{!isRejecting || !isPending ? (
									<>
										<NeoButton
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
													color="#faf9f5"
													strokeWidth={2.5}
												/>
											}
											onPress={() =>
												setIsRejecting(true)
											}>
											Reject
										</NeoButton>
										<NeoButton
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
														color="#faf9f5"
														strokeWidth={2.5}
													/>
												) : undefined
											}
											onPress={handleConfirmApprove}>
											Approve
										</NeoButton>
									</>
								) : (
									<NeoButton
										size="md"
										variant="outline"
										className="w-full bg-surface"
										onPress={() => {
											setIsRejecting(false);
											setDeleteAccount(false);
										}}>
										Back to Inspection
									</NeoButton>
								)}
							</View>
						</View>
					</View>
				</KeyboardAvoidingContainer>
			</ModalSurface>
		</Modal>
	);
}
