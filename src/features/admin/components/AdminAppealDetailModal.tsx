import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import {
	ArrowLeft,
	ArrowUpRight,
	CheckCircle2,
	Clock,
	Lock,
	MessageSquareQuote,
	Shield,
	ShieldCheck,
	XCircle,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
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
	type NeoBadgeVariant,
	NeoButton,
} from "@/components/ui";
import { GuildBadge } from "@/features/guilds/components/GuildBadge";
import type {
	AdminModerationAppeal,
	ModerationAppealStatus,
	ModerationAuditActionType,
} from "@/features/moderation/types";
import { isRestrictAction } from "@/features/moderation/utils/restrictions";
import { formatRelativeTime } from "@/lib/date";
import { useThemeColors } from "@/theme";

export interface AdminAppealDetailModalProps {
	appeal: AdminModerationAppeal | null;
	open: boolean;
	initialDecision?: "approved" | "rejected" | null;
	onClose: () => void;
	onSubmitDecision: (params: {
		appealId: string;
		decision: "approved" | "rejected";
		reviewNote?: string;
	}) => Promise<void>;
	isSubmitting: boolean;
}

const APPEAL_STATUS_BADGE: Record<
	ModerationAppealStatus,
	{ label: string; variant: NeoBadgeVariant }
> = {
	pending: { label: "PENDING", variant: "accent" },
	approved: { label: "APPROVED", variant: "green" },
	rejected: { label: "REJECTED", variant: "destructive" },
};

const ACTION_BADGE_CONFIG: Partial<
	Record<
		ModerationAuditActionType,
		{ label: string; variant: NeoBadgeVariant }
	>
> = {
	warn: { label: "WARNED", variant: "warning" },
	restrict_1h: { label: "RESTRICTED 1H", variant: "destructive" },
	restrict_6h: { label: "RESTRICTED 6H", variant: "destructive" },
	restrict_24h: { label: "RESTRICTED 1D", variant: "destructive" },
	restrict_3d: { label: "RESTRICTED 3D", variant: "destructive" },
	restrict_7d: { label: "RESTRICTED 1W", variant: "destructive" },
	remove_content: { label: "PURGED", variant: "primary" },
	dismiss: { label: "DISMISSED", variant: "outline" },
	lift_restriction: { label: "RESTRICTION LIFTED", variant: "green" },
};

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

function hasActiveRestriction(restrictedUntil?: string | null): boolean {
	if (!restrictedUntil) return false;
	const ts = Date.parse(restrictedUntil);
	return !Number.isNaN(ts) && ts > Date.now();
}

export function AdminAppealDetailModal({
	appeal,
	open,
	initialDecision = null,
	onClose,
	onSubmitDecision,
	isSubmitting,
}: AdminAppealDetailModalProps) {
	const colors = useThemeColors();
	const [decision, setDecision] = useState<"approved" | "rejected" | null>(
		initialDecision,
	);
	const [reviewNote, setReviewNote] = useState("");

	const prevOpenRef = useRef(open);
	const prevAppealIdRef = useRef<string | null>(null);

	useEffect(() => {
		if (
			open &&
			(!prevOpenRef.current || prevAppealIdRef.current !== appeal?.id)
		) {
			queueMicrotask(() => {
				setDecision(initialDecision);
				setReviewNote("");
			});
		}
		prevOpenRef.current = open;
		prevAppealIdRef.current = appeal?.id ?? null;
	}, [open, appeal?.id, initialDecision]);

	if (!appeal) return null;

	const isPending = appeal.status === "pending";
	const statusBadge = APPEAL_STATUS_BADGE[appeal.status];
	const actionBadge = appeal.action
		? (ACTION_BADGE_CONFIG[appeal.action.action] ?? {
				label: appeal.action.action.replace(/_/g, " ").toUpperCase(),
				variant: "outline" as NeoBadgeVariant,
			})
		: null;
	const guildId = appeal.appellant?.guild ?? appeal.action?.guild ?? null;
	const appellantHandle = appeal.appellant?.username || "member";
	const appellantDisplay = appeal.appellant?.display_name || appellantHandle;
	const reviewerHandle = appeal.reviewer?.username || "staff";
	const actorHandle = appeal.action?.actor?.username || "staff";
	const isRestricted = hasActiveRestriction(
		appeal.appellant?.restricted_until,
	);
	const actionIsRestriction = isRestrictAction(appeal.action?.action);

	const handleDismiss = () => {
		if (isSubmitting) return;
		onClose();
	};

	const handleConfirm = async () => {
		if (!isPending || !decision || isSubmitting) return;
		triggerHaptic();
		await onSubmitDecision({
			appealId: appeal.id,
			decision,
			reviewNote: reviewNote.trim() || undefined,
		});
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
				{/* Header */}
				<View className="flex-row items-center justify-between border-b-2 border-border bg-background px-4 py-3">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Close appeal review"
						hitSlop={8}
						disabled={isSubmitting}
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
						APPEAL REVIEW
					</Text>

					<NeoBadge size="sm" variant={statusBadge.variant}>
						{statusBadge.label}
					</NeoBadge>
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
						<View className="mx-auto w-full max-w-xl gap-4">
							{/* Appellant Card */}
							<View className="border-2 border-border bg-card p-4 shadow-neo-sm">
								<View className="flex-row items-center justify-between gap-3">
									<View className="min-w-0 flex-1 flex-row items-center gap-3">
										<View className="size-12 shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-primary">
											{appeal.appellant?.avatar_url?.startsWith(
												"http",
											) ? (
												<ExpoImage
													source={{
														uri: appeal.appellant
															.avatar_url,
													}}
													style={{
														width: "100%",
														height: "100%",
													}}
													contentFit="cover"
												/>
											) : (
												<Text className="font-bold text-xs text-primary-foreground">
													{appellantHandle
														.slice(0, 2)
														.toUpperCase()}
												</Text>
											)}
										</View>
										<View className="min-w-0 flex-1">
											<View className="flex-row flex-wrap items-center gap-1.5">
												<Text
													numberOfLines={1}
													className="font-bold text-sm text-foreground">
													@{appellantHandle}
												</Text>
												{guildId ? (
													<GuildBadge
														guildId={guildId}
														size="sm"
													/>
												) : null}
											</View>
											<Text
												numberOfLines={1}
												className="mt-0.5 font-mono text-xs text-muted-foreground">
												{appellantDisplay}
											</Text>
										</View>
									</View>

									{appeal.appellant?.username ? (
										<Pressable
											accessibilityRole="button"
											accessibilityLabel={`Open @${appellantHandle} profile`}
											onPress={() => {
												triggerHaptic();
												onClose();
												router.push(
													`/u/${appeal.appellant?.username}` as any,
												);
											}}
											className="min-h-9 flex-row items-center gap-1 border-2 border-border bg-surface px-2.5 py-1.5 shadow-neo-xs active:bg-secondary">
											<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
												PROFILE
											</Text>
											<ArrowUpRight
												size={12}
												color={colors.foreground}
												strokeWidth={2.5}
											/>
										</Pressable>
									) : null}
								</View>

								{isRestricted ? (
									<View className="mt-3 flex-row items-center gap-1.5 border-2 border-destructive bg-destructive/10 px-2.5 py-1.5">
										<Lock
											size={12}
											color={colors.destructive}
											strokeWidth={2.5}
										/>
										<Text className="font-bold text-2xs tracking-wider text-destructive uppercase">
											ACTIVE POSTING RESTRICTION
										</Text>
									</View>
								) : null}
							</View>

							{/* Appeal Statement */}
							<View className="border-2 border-border bg-surface p-4 shadow-neo-sm">
								<View className="mb-2 flex-row items-center justify-between gap-2 border-b-2 border-border pb-2">
									<View className="flex-row items-center gap-1.5">
										<MessageSquareQuote
											size={14}
											color={colors.foreground}
											strokeWidth={2.4}
										/>
										<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
											APPEAL STATEMENT
										</Text>
									</View>
									<View className="flex-row items-center gap-1">
										<Clock
											size={11}
											color={colors.foreground}
											strokeWidth={2.2}
										/>
										<Text className="font-mono text-2xs text-muted-foreground">
											{formatRelativeTime(
												appeal.created_at,
											)}
										</Text>
									</View>
								</View>
								<Text className="font-mono text-xs leading-relaxed text-foreground select-text">
									{appeal.reason}
								</Text>
							</View>

							{/* Original Moderation Action Context */}
							{appeal.action ? (
								<View className="gap-3 border-2 border-border bg-card p-4 shadow-neo-sm">
									<View className="flex-row flex-wrap items-center justify-between gap-2 border-b-2 border-border pb-2">
										<View className="flex-row items-center gap-1.5">
											<Shield
												size={14}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
												LINKED ACTION
											</Text>
										</View>
										{actionBadge ? (
											<NeoBadge
												size="sm"
												variant={actionBadge.variant}>
												{actionBadge.label}
											</NeoBadge>
										) : null}
									</View>

									<View className="flex-row flex-wrap items-center justify-between gap-2">
										<Text className="font-mono text-xs text-muted-foreground">
											Issued by{" "}
											<Text className="font-bold text-foreground">
												@{actorHandle}
											</Text>{" "}
											·{" "}
											{appeal.action.target_type.toUpperCase()}
										</Text>
										<Text className="font-mono text-2xs text-muted-foreground">
											{formatRelativeTime(
												appeal.action.created_at,
											)}
										</Text>
									</View>

									{appeal.action.public_explanation ? (
										<View className="border-2 border-border bg-secondary p-3">
											<Text className="mb-1 font-bold text-3xs tracking-wider text-muted-foreground uppercase">
												PUBLIC EXPLANATION
											</Text>
											<Text className="font-mono text-xs leading-relaxed text-foreground">
												{
													appeal.action
														.public_explanation
												}
											</Text>
										</View>
									) : null}

									{appeal.action.moderator_note ? (
										<View className="border-2 border-border bg-neo-yellow/20 p-3">
											<View className="mb-1 flex-row items-center gap-1.5">
												<Lock
													size={11}
													color={colors.foreground}
													strokeWidth={2.4}
												/>
												<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
													INTERNAL MOD NOTE
												</Text>
											</View>
											<Text className="font-mono text-xs leading-relaxed text-foreground">
												{appeal.action.moderator_note}
											</Text>
										</View>
									) : null}
								</View>
							) : null}

							{/* Pending Decision Form OR Reviewed Outcome */}
							{isPending ? (
								<View className="gap-3 border-2 border-border bg-surface p-4 shadow-neo-sm">
									<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
										REVIEW DECISION
									</Text>

									<View className="flex-row gap-2.5">
										<Pressable
											accessibilityRole="button"
											accessibilityState={{
												selected:
													decision === "approved",
											}}
											disabled={isSubmitting}
											onPress={() => {
												triggerHaptic();
												setDecision("approved");
											}}
											className={`flex-1 flex-row items-center justify-center gap-1.5 border-2 border-border px-3 py-3 ${
												decision === "approved"
													? "bg-neo-green shadow-neo-xs"
													: "bg-card active:bg-secondary"
											}`}>
											<CheckCircle2
												size={15}
												color={
													decision === "approved"
														? colors.inkOnAccent
														: colors.foreground
												}
												strokeWidth={2.5}
											/>
											<Text
												className={`font-bold text-xs tracking-wider uppercase ${
													decision === "approved"
														? "text-neo-ink"
														: "text-foreground"
												}`}>
												APPROVE
											</Text>
										</Pressable>

										<Pressable
											accessibilityRole="button"
											accessibilityState={{
												selected:
													decision === "rejected",
											}}
											disabled={isSubmitting}
											onPress={() => {
												triggerHaptic();
												setDecision("rejected");
											}}
											className={`flex-1 flex-row items-center justify-center gap-1.5 border-2 border-border px-3 py-3 ${
												decision === "rejected"
													? "bg-destructive shadow-neo-xs"
													: "bg-card active:bg-secondary"
											}`}>
											<XCircle
												size={15}
												color={
													decision === "rejected"
														? colors.destructiveForeground
														: colors.destructive
												}
												strokeWidth={2.5}
											/>
											<Text
												className={`font-bold text-xs tracking-wider uppercase ${
													decision === "rejected"
														? "text-destructive-solid-foreground"
														: "text-destructive"
												}`}>
												REJECT
											</Text>
										</Pressable>
									</View>

									{decision === "approved" &&
									actionIsRestriction ? (
										<View className="border-2 border-border bg-neo-green/20 p-3">
											<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
												{isRestricted
													? "ACTIVE RESTRICTION WILL BE LIFTED"
													: "RESTRICTION LIFT INCLUDED"}
											</Text>
											<Text className="mt-1 font-mono text-2xs leading-relaxed text-foreground">
												{isRestricted
													? `Approving this appeal will lift @${appellantHandle}'s active posting restriction and record a lift_restriction entry in the audit log.`
													: "Approving this appeal clears any remaining restriction from this action and logs a lift_restriction audit entry."}
											</Text>
										</View>
									) : null}

									<View>
										<Text className="mb-1.5 font-bold text-2xs tracking-wider text-muted-foreground uppercase">
											REVIEW NOTE (OPTIONAL)
										</Text>
										<TextInput
											value={reviewNote}
											onChangeText={setReviewNote}
											placeholder={
												decision === "approved"
													? "Explain why this appeal is being approved (optional)..."
													: decision === "rejected"
														? "Explain why this appeal is being rejected (optional)..."
														: "Optional note sent to the appellant..."
											}
											placeholderTextColor={
												colors.placeholder
											}
											multiline
											maxLength={1000}
											editable={!isSubmitting}
											accessibilityLabel="Optional appeal review note"
											style={{
												minHeight: 96,
												textAlignVertical: "top",
											}}
											className="border-2 border-border bg-card p-3 font-mono text-xs leading-relaxed text-foreground"
										/>
										<Text className="mt-1.5 font-mono text-2xs text-muted-foreground">
											Included in the outcome notification
											sent to the appellant.
										</Text>
									</View>
								</View>
							) : (
								<View className="gap-2 border-2 border-border bg-card p-4 shadow-neo-sm">
									<View className="flex-row items-center justify-between gap-2">
										<View className="flex-row items-center gap-1.5">
											<ShieldCheck
												size={14}
												color={colors.foreground}
												strokeWidth={2.4}
											/>
											<Text className="font-bold text-xs text-foreground uppercase">
												REVIEWED BY @{reviewerHandle}
											</Text>
										</View>
										{appeal.reviewed_at ? (
											<Text className="font-mono text-2xs text-muted-foreground">
												{formatRelativeTime(
													appeal.reviewed_at,
												)}
											</Text>
										) : null}
									</View>
									{appeal.review_note ? (
										<Text className="font-mono text-xs leading-relaxed text-muted-foreground">
											Note: {appeal.review_note}
										</Text>
									) : (
										<Text className="font-mono text-xs text-muted-foreground">
											No review note recorded.
										</Text>
									)}
								</View>
							)}
						</View>
					</KeyboardAwareScrollView>

					{/* Footer */}
					<View className="border-t-2 border-border bg-background px-4 py-3">
						<View className="mx-auto w-full max-w-xl">
							{isPending ? (
								<View
									key="appeal-decision-footer"
									className="flex-row items-center gap-3">
									<NeoButton
										key="appeal-cancel-btn"
										size="md"
										variant="outline"
										className="flex-1 bg-surface"
										disabled={isSubmitting}
										onPress={handleDismiss}>
										Cancel
									</NeoButton>
									<NeoButton
										key="appeal-submit-btn"
										size="md"
										variant={
											decision === "rejected"
												? "destructive"
												: "primary"
										}
										className="flex-1"
										loading={isSubmitting}
										disabled={!decision || isSubmitting}
										textClassName={
											decision === "rejected"
												? "font-bold text-destructive-solid-foreground"
												: undefined
										}
										onPress={() => void handleConfirm()}>
										{decision === "approved"
											? "Confirm Approve"
											: decision === "rejected"
												? "Confirm Reject"
												: "Select Decision"}
									</NeoButton>
								</View>
							) : (
								<View
									key="appeal-readonly-footer"
									className="flex-row items-center">
									<NeoButton
										key="appeal-close-btn"
										size="md"
										variant="outline"
										className="flex-1 bg-surface"
										onPress={handleDismiss}>
										Close
									</NeoButton>
								</View>
							)}
						</View>
					</View>
				</KeyboardAvoidingContainer>
			</ModalSurface>
		</Modal>
	);
}
