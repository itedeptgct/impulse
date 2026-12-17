import * as Haptics from "expo-haptics";
import { AlertCircle, CheckCircle2, Flag } from "lucide-react-native";
import { useState } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";

import { MobileSheet, NeoButton } from "@/components/ui";
import type { GuildId } from "@/features/guilds/types";
import { useThemeColors } from "@/theme";

import { submitReport, validateReportInput } from "../api";
import {
	REPORT_REASONS,
	type ReportReason,
	type ReportTargetType,
} from "../types";

export interface ReportModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	targetType: ReportTargetType;
	targetId: string;
	guild?: GuildId | null;
	targetTitle?: string;
	onReportSubmitted?: () => void;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

function ReportModalForm({
	targetType,
	targetId,
	guild,
	targetTitle,
	onClose,
	onReportSubmitted,
}: {
	targetType: ReportTargetType;
	targetId: string;
	guild?: GuildId | null;
	targetTitle?: string;
	onClose: () => void;
	onReportSubmitted?: () => void;
}) {
	const colors = useThemeColors();
	const [reason, setReason] = useState<ReportReason>("spam");
	const [details, setDetails] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [isSuccess, setIsSuccess] = useState(false);

	const handleSubmit = async () => {
		if (isSubmitting || isSuccess) return;

		const validationError = validateReportInput({
			targetType,
			targetId,
			reason,
			details,
		});

		if (validationError) {
			setError(validationError);
			triggerHaptic();
			return;
		}

		setIsSubmitting(true);
		setError(null);
		triggerHaptic();

		try {
			await submitReport({
				targetType,
				targetId,
				reason,
				details,
				guild,
			});

			setIsSuccess(true);
			if (Platform.OS !== "web") {
				Haptics.notificationAsync(
					Haptics.NotificationFeedbackType.Success,
				).catch(() => {});
			}

			setTimeout(() => {
				onReportSubmitted?.();
				onClose();
			}, 1400);
		} catch (err: unknown) {
			const e = err as Error;
			setError(e.message || "Failed to submit report. Please try again.");
			if (Platform.OS !== "web") {
				Haptics.notificationAsync(
					Haptics.NotificationFeedbackType.Error,
				).catch(() => {});
			}
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<>
			<MobileSheet.Body
				keyboardShouldPersistTaps="handled"
				automaticallyAdjustKeyboardInsets
				contentContainerStyle={{ paddingBottom: 20 }}>
				<View className="gap-4 pb-2">
					{targetTitle && (
						<View className="border-2 border-border bg-card p-3 shadow-neo-xs">
							<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
								REPORTED CONTENT
							</Text>
							<Text
								numberOfLines={2}
								className="mt-1 font-bold text-xs leading-snug text-foreground">
								{targetTitle}
							</Text>
						</View>
					)}

					{isSuccess ? (
						<View className="items-center border-2 border-border bg-neo-green/20 p-5 shadow-neo-sm">
							<View className="size-11 items-center justify-center border-2 border-border bg-neo-green shadow-neo-xs">
								<CheckCircle2
									size={22}
									color="#000000"
									strokeWidth={2.5}
								/>
							</View>
							<Text className="mt-3 font-ndot-caps text-base tracking-wider text-foreground uppercase">
								REPORT SUBMITTED
							</Text>
							<Text className="mt-1.5 text-center font-mono text-xs leading-relaxed text-muted-foreground">
								Thank you for alerting campus moderators. Our
								team will inspect this content promptly.
							</Text>
						</View>
					) : (
						<>
							<View className="gap-2">
								<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
									SELECT PRIMARY REASON
								</Text>

								<View className="gap-2">
									{REPORT_REASONS.map((opt) => {
										const isSelected = reason === opt.value;
										return (
											<Pressable
												key={opt.value}
												accessibilityRole="radio"
												accessibilityState={{
													checked: isSelected,
												}}
												accessibilityLabel={opt.label}
												onPress={() => {
													triggerHaptic();
													setReason(opt.value);
													setError(null);
												}}
												className={`min-h-12 flex-row items-start gap-3 border-2 border-border p-3 ${
													isSelected
														? "bg-card shadow-neo-xs"
														: "bg-surface active:bg-secondary"
												}`}>
												<View
													className={`mt-0.5 size-4 shrink-0 items-center justify-center border-2 border-border ${
														isSelected
															? "bg-primary"
															: "bg-surface"
													}`}>
													{isSelected && (
														<View className="size-1.5 bg-primary-foreground" />
													)}
												</View>
												<View className="min-w-0 flex-1">
													<Text className="font-bold text-xs tracking-wide text-foreground uppercase">
														{opt.label}
													</Text>
													<Text className="mt-0.5 font-mono text-2xs leading-snug text-muted-foreground">
														{opt.description}
													</Text>
												</View>
											</Pressable>
										);
									})}
								</View>
							</View>

							<View className="gap-1.5">
								<View className="flex-row items-center justify-between">
									<Text className="font-bold text-2xs tracking-widest text-muted-foreground uppercase">
										ADDITIONAL DETAILS{" "}
										{reason === "other" ? (
											<Text className="text-destructive">
												*REQUIRED
											</Text>
										) : (
											"(OPTIONAL)"
										)}
									</Text>
									<Text className="font-mono text-2xs text-muted-foreground">
										{details.length}/300
									</Text>
								</View>
								<TextInput
									value={details}
									onChangeText={(val) => {
										setDetails(val.slice(0, 300));
										if (error) setError(null);
									}}
									placeholder={
										reason === "other"
											? "Please specify the exact nature of this violation..."
											: "Provide any additional context for moderators..."
									}
									placeholderTextColor="rgba(0, 0, 0, 0.45)"
									multiline
									maxLength={300}
									editable={!isSubmitting}
									style={{
										minHeight: 80,
										textAlignVertical: "top",
									}}
									className="border-2 border-border bg-surface p-3 font-mono text-xs leading-relaxed text-foreground"
								/>
							</View>

							{error && (
								<View className="flex-row items-start gap-2.5 border-2 border-destructive bg-destructive/10 p-3">
									<AlertCircle
										size={16}
										color="#ff2a00"
										strokeWidth={2.5}
									/>
									<Text className="flex-1 font-mono text-xs text-destructive">
										{error}
									</Text>
								</View>
							)}
						</>
					)}
				</View>
			</MobileSheet.Body>

			{!isSuccess && (
				<MobileSheet.Footer className="border-t-2 border-border pt-3 pb-2">
					<View className="flex-row gap-2.5">
						<NeoButton
							variant="outline"
							className="bg-surface"
							disabled={isSubmitting}
							onPress={onClose}>
							CANCEL
						</NeoButton>
						<NeoButton
							variant="destructive"
							className="flex-1"
							loading={isSubmitting}
							disabled={isSubmitting}
							startContent={
								<Flag
									size={14}
									color={colors.destructiveForeground}
									strokeWidth={2.5}
								/>
							}
							onPress={handleSubmit}>
							SUBMIT REPORT
						</NeoButton>
					</View>
				</MobileSheet.Footer>
			)}
		</>
	);
}

export function ReportModal({
	open,
	onOpenChange,
	targetType,
	targetId,
	guild,
	targetTitle,
	onReportSubmitted,
}: ReportModalProps) {
	return (
		<MobileSheet
			open={open}
			onOpenChange={onOpenChange}
			title={`REPORT ${targetType.toUpperCase()}`}
			subtitle="Flag content that violates campus community standards.">
			{open ? (
				<ReportModalForm
					key={`${targetType}-${targetId}`}
					targetType={targetType}
					targetId={targetId}
					guild={guild}
					targetTitle={targetTitle}
					onClose={() => onOpenChange(false)}
					onReportSubmitted={onReportSubmitted}
				/>
			) : null}
		</MobileSheet>
	);
}
