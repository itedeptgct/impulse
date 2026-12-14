import * as Haptics from "expo-haptics";
import { CornerDownRight, Eye, Pencil, Send, X } from "lucide-react-native";
import type { MarkdownEditorHandle, MarkdownEditorMode } from "panelui-native";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	Text,
	type TextInputProps,
	View,
} from "react-native";

import { DescriptionMarkdownEditor } from "@/components/ui";
import type { GuildId } from "@/features/guilds/types";
import { useThemeColors } from "@/theme";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export interface CommentComposerProps {
	value: string;
	onChangeText: (next: string) => void;
	onSubmit: () => void;
	isSubmitting: boolean;
	isSignedIn: boolean;
	replyingTo: { id: string; username: string } | null;
	onCancelReply: () => void;
	bottomInset: number;
	isKeyboardVisible: boolean;
	editorRef: RefObject<MarkdownEditorHandle | null>;
	mentionGuild?: GuildId | null;
}

/**
 * Sticky bottom comment and reply composer modeled after Reddit's collapsible
 * bar: rests as a single-row "Add a comment..." trigger and expands on tap or
 * reply with input on top and a single bottom bar (`Write | Preview` + submit).
 */
export function CommentComposer({
	value,
	onChangeText,
	onSubmit,
	isSubmitting,
	isSignedIn,
	replyingTo,
	onCancelReply,
	bottomInset,
	isKeyboardVisible,
	editorRef,
	mentionGuild = null,
}: CommentComposerProps) {
	const colors = useThemeColors();
	const [isExpanded, setIsExpanded] = useState(false);
	const [mode, setMode] = useState<MarkdownEditorMode>("write");
	const prevKeyboardVisibleRef = useRef(isKeyboardVisible);
	const wasSubmittingRef = useRef(isSubmitting);

	const expanded = isExpanded || Boolean(replyingTo) || value.length > 0;
	const canSubmit = !isSubmitting && value.trim().length > 0 && isSignedIn;

	useEffect(() => {
		const wasVisible = prevKeyboardVisibleRef.current;
		prevKeyboardVisibleRef.current = isKeyboardVisible;
		if (
			wasVisible &&
			!isKeyboardVisible &&
			!replyingTo &&
			value.length === 0 &&
			mode === "write"
		) {
			setIsExpanded(false);
		}
	}, [isKeyboardVisible, replyingTo, value.length, mode]);

	useEffect(() => {
		const wasSubmitting = wasSubmittingRef.current;
		wasSubmittingRef.current = isSubmitting;
		if (
			wasSubmitting &&
			!isSubmitting &&
			value.length === 0 &&
			!replyingTo
		) {
			setIsExpanded(false);
			setMode("write");
		}
	}, [isSubmitting, value.length, replyingTo]);

	const handleKeyPress: NonNullable<TextInputProps["onKeyPress"]> = (e) => {
		if (Platform.OS !== "web") return;
		const event = e.nativeEvent as {
			key: string;
			metaKey?: boolean;
			ctrlKey?: boolean;
		};
		if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
			(e as { preventDefault?: () => void }).preventDefault?.();
			if (canSubmit) {
				onSubmit();
			}
			return;
		}
		if (event.key === "Escape" && !value.trim() && !replyingTo) {
			setIsExpanded(false);
			setMode("write");
		}
	};

	const bottomPadding = isKeyboardVisible ? 10 : Math.max(bottomInset, 10);

	if (!expanded) {
		return (
			<View
				style={{ paddingBottom: bottomPadding }}
				className="border-t-2 border-border bg-surface px-3.5 pt-2.5">
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={
						isSignedIn
							? "Add a comment"
							: "Sign in to add a comment"
					}
					disabled={!isSignedIn}
					onPress={() => {
						triggerHaptic();
						setIsExpanded(true);
						requestAnimationFrame(() => {
							editorRef.current?.focus();
						});
					}}
					className={`min-h-11 flex-row items-center justify-between border-2 border-border bg-card px-3.5 py-2.5 ${
						isSignedIn ? "active:bg-secondary" : "opacity-60"
					}`}>
					<Text className="font-mono text-xs text-muted-foreground">
						{isSignedIn
							? "Add a comment..."
							: "Sign in to add a comment..."}
					</Text>
				</Pressable>
			</View>
		);
	}

	return (
		<View
			style={{ paddingBottom: bottomPadding }}
			className="border-t-2 border-border bg-surface px-3.5 pt-2.5">
			<View className="border-2 border-border bg-card">
				{replyingTo && (
					<View className="flex-row items-center justify-between border-b border-border/30 bg-secondary px-3 py-2">
						<View className="min-w-0 flex-1 flex-row items-center gap-1.5 pr-2">
							<CornerDownRight
								size={13}
								color={colors.foreground}
							/>
							<Text
								numberOfLines={1}
								className="font-bold text-2xs tracking-wider text-foreground uppercase">
								Replying to @{replyingTo.username}
							</Text>
						</View>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Cancel reply"
							onPress={() => {
								triggerHaptic();
								onCancelReply();
							}}
							hitSlop={8}
							className="p-0.5 active:opacity-70">
							<X
								size={14}
								color={colors.foreground}
								strokeWidth={2.5}
							/>
						</Pressable>
					</View>
				)}

				<DescriptionMarkdownEditor
					ref={editorRef}
					showToolbarActions={false}
					hideHeader
					mode={mode}
					onModeChange={setMode}
					mentionsPlacement="top"
					showMentions={isSignedIn}
					mentionScope="comment"
					mentionGuild={mentionGuild}
					value={value}
					onChangeText={onChangeText}
					disabled={!isSignedIn || isSubmitting}
					rows={2}
					maxRows={6}
					autoGrow
					autoFocus={isExpanded || Boolean(replyingTo)}
					maxLength={2000}
					enableLinkPreviews={false}
					previewFontSize={14}
					previewMaxHeight={180}
					previewMinHeightClassName="min-h-16"
					inputClassName="border-0 bg-card px-3.5 py-3 font-mono text-sm leading-relaxed text-foreground"
					placeholder={
						replyingTo
							? `Reply to @${replyingTo.username}...`
							: "Add a comment..."
					}
					emptyPreviewText="Nothing to preview yet."
					onKeyPress={handleKeyPress}
				/>

				<View className="flex-row items-center justify-between gap-2 border-t border-border/25 bg-surface px-3 py-2">
					<View className="flex-row items-center gap-2.5">
						<View className="flex-row border border-border bg-surface">
							<Pressable
								accessibilityRole="tab"
								accessibilityState={{
									selected: mode === "write",
								}}
								onPress={() => setMode("write")}
								className={`flex-row items-center gap-1.5 border-r border-border px-2.5 py-1 ${
									mode === "write"
										? "bg-primary"
										: "bg-surface active:bg-secondary"
								}`}>
								<Pencil
									size={12}
									color={
										mode === "write"
											? colors.primaryForeground
											: colors.foreground
									}
									strokeWidth={2.3}
								/>
								<Text
									className={`font-bold text-3xs tracking-wider uppercase ${
										mode === "write"
											? "text-primary-foreground"
											: "text-foreground"
									}`}>
									WRITE
								</Text>
							</Pressable>
							<Pressable
								accessibilityRole="tab"
								accessibilityState={{
									selected: mode === "preview",
								}}
								onPress={() => setMode("preview")}
								className={`flex-row items-center gap-1.5 px-2.5 py-1 ${
									mode === "preview"
										? "bg-primary"
										: "bg-surface active:bg-secondary"
								}`}>
								<Eye
									size={12}
									color={
										mode === "preview"
											? colors.primaryForeground
											: colors.foreground
									}
									strokeWidth={2.3}
								/>
								<Text
									className={`font-bold text-3xs tracking-wider uppercase ${
										mode === "preview"
											? "text-primary-foreground"
											: "text-foreground"
									}`}>
									PREVIEW
								</Text>
							</Pressable>
						</View>

						{value.length > 0 && (
							<Text className="font-mono text-3xs text-muted-foreground tabular-nums">
								{value.length}/2000
							</Text>
						)}
					</View>

					<View className="flex-row items-center gap-2">
						{!value.trim() && !replyingTo && (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Cancel comment"
								onPress={() => {
									triggerHaptic();
									setIsExpanded(false);
									setMode("write");
								}}
								className="min-h-8 items-center justify-center px-2.5 py-1 active:opacity-70">
								<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
									CANCEL
								</Text>
							</Pressable>
						)}

						<Pressable
							accessibilityRole="button"
							accessibilityLabel={
								replyingTo ? "Send reply" : "Post comment"
							}
							disabled={!canSubmit}
							onPress={onSubmit}
							className={`min-h-8 flex-row items-center gap-1.5 border-2 border-border px-3.5 py-1.5 shadow-neo-xs active:translate-x-px active:translate-y-px ${
								canSubmit
									? "bg-neo-green"
									: "bg-secondary opacity-50"
							}`}>
							{isSubmitting ? (
								<ActivityIndicator
									size="small"
									color={colors.foreground}
								/>
							) : (
								<>
									<Send
										size={13}
										color={
											canSubmit
												? colors.inkOnAccent
												: colors.foreground
										}
										strokeWidth={2.5}
									/>
									<Text
										className={`font-bold text-2xs tracking-wider uppercase ${
											canSubmit
												? "text-neo-ink"
												: "text-foreground"
										}`}>
										{replyingTo ? "REPLY" : "COMMENT"}
									</Text>
								</>
							)}
						</Pressable>
					</View>
				</View>
			</View>
		</View>
	);
}
