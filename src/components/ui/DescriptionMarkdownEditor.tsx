import { Eye, Pencil } from "lucide-react-native";
import {
	MarkdownEditor,
	type MarkdownEditorAction,
	type MarkdownEditorHandle,
	type MarkdownEditorMode,
} from "panelui-native";
import {
	forwardRef,
	type ReactNode,
	useCallback,
	useRef,
	useState,
} from "react";
import {
	Pressable,
	ScrollView,
	Text,
	type TextInputProps,
	View,
} from "react-native";

import type { GuildId } from "@/features/guilds/types";
import { MentionAutocomplete } from "@/features/posts/components/MentionAutocomplete";
import type { SpecialMentionScope } from "@/features/posts/utils/mentions";
import { useThemeColors } from "@/theme";

import { MarkdownContent } from "./MarkdownContent";

export interface DescriptionMarkdownEditorProps {
	value: string;
	onChangeText: (value: string) => void;
	placeholder?: string;
	maxLength?: number;
	rows?: number;
	autoGrow?: boolean;
	maxRows?: number;
	autoFocus?: boolean;
	onKeyPress?: TextInputProps["onKeyPress"];
	disabled?: boolean;
	emptyPreviewText?: string;
	showMentions?: boolean;
	mentionGuild?: GuildId | null;
	mentionScope?: Exclude<SpecialMentionScope, "group_chat" | "direct_chat">;
	mentionsPlacement?: "inline" | "top";
	showToolbarActions?: boolean;
	hideHeader?: boolean;
	mode?: MarkdownEditorMode;
	onModeChange?: (mode: MarkdownEditorMode) => void;
	enableLinkPreviews?: boolean;
	previewFontSize?: number;
	previewMaxHeight?: number;
	previewMinHeightClassName?: string;
	inputClassName?: string;
	toolbarLeading?: ReactNode;
	toolbarTrailing?: ReactNode;
	className?: string;
}

const TOOLBAR_ACTIONS: MarkdownEditorAction[] = [
	"bold",
	"italic",
	"heading",
	"bulletList",
	"orderedList",
	"quote",
	"code",
	"link",
];

/**
 * Shared markdown composer built on PanelUI's `MarkdownEditor` with an
 * `EnrichedMarkdownText` preview pane (`enableCodeHighlight` and `enableMath`
 * enabled) and optional `@mention` autocomplete. Supports both full toolbar
 * mode and manual-markdown mode (`showToolbarActions={false}`).
 */
export const DescriptionMarkdownEditor = forwardRef<
	MarkdownEditorHandle,
	DescriptionMarkdownEditorProps
>(function DescriptionMarkdownEditor(
	{
		value,
		onChangeText,
		placeholder = "Write something...",
		maxLength = 5000,
		rows = 6,
		autoGrow = false,
		maxRows,
		autoFocus = false,
		onKeyPress,
		disabled = false,
		emptyPreviewText = "Nothing to preview yet.",
		showMentions = true,
		mentionGuild = null,
		mentionScope = "post",
		mentionsPlacement = "inline",
		showToolbarActions = true,
		hideHeader = false,
		mode: modeProp,
		onModeChange,
		enableLinkPreviews = true,
		previewFontSize = 14,
		previewMaxHeight,
		previewMinHeightClassName = "min-h-36",
		inputClassName = "border-0 bg-card px-4 py-3 font-mono text-sm leading-relaxed text-foreground",
		toolbarLeading,
		toolbarTrailing,
		className,
	},
	ref,
) {
	const colors = useThemeColors();
	const editorRef = useRef<MarkdownEditorHandle | null>(null);
	const [internalMode, setInternalMode] =
		useState<MarkdownEditorMode>("write");
	const mode = modeProp ?? internalMode;
	const setMode = useCallback(
		(next: MarkdownEditorMode) => {
			if (modeProp === undefined) setInternalMode(next);
			onModeChange?.(next);
		},
		[modeProp, onModeChange],
	);
	const [cursorIndex, setCursorIndex] = useState<number | undefined>(
		undefined,
	);

	const attachEditorRef = useCallback(
		(instance: MarkdownEditorHandle | null) => {
			editorRef.current = instance;
			if (typeof ref === "function") {
				ref(instance);
			} else if (ref) {
				ref.current = instance;
			}
		},
		[ref],
	);

	const handleValueChange = useCallback(
		(next: string) => {
			const prevEnd = editorRef.current?.getSelection().end;
			if (prevEnd !== undefined && prevEnd < value.length) {
				const shifted = Math.max(
					0,
					Math.min(
						next.length,
						prevEnd + (next.length - value.length),
					),
				);
				setCursorIndex(shifted < next.length ? shifted : undefined);
			} else {
				setCursorIndex(undefined);
			}
			onChangeText(next);
		},
		[onChangeText, value.length],
	);

	const mentionNode =
		mode === "write" && showMentions ? (
			<MentionAutocomplete
				text={value}
				cursorIndex={cursorIndex}
				guild={mentionGuild}
				scope={mentionScope}
				onSelectText={(next) => {
					onChangeText(next);
					setCursorIndex(undefined);
				}}
				className={mentionsPlacement === "top" ? "mb-2" : "mx-4 mt-2.5"}
			/>
		) : null;

	const previewBody = value.trim() ? (
		<MarkdownContent
			content={value}
			fontSize={previewFontSize}
			enableLinkPreviews={enableLinkPreviews}
			selectable
		/>
	) : (
		<Text className="py-6 text-center font-mono text-xs text-muted-foreground">
			{emptyPreviewText}
		</Text>
	);

	const editorNode = (
		<MarkdownEditor
			ref={attachEditorRef}
			value={value}
			onValueChange={handleValueChange}
			mode={mode}
			onModeChange={setMode}
			disabled={disabled}
			className={
				mentionsPlacement === "inline" && className
					? `gap-0 ${className}`
					: "gap-0"
			}>
			{showToolbarActions ? (
				<MarkdownEditor.Toolbar
					variant="bar"
					actions={TOOLBAR_ACTIONS}
					className="flex-wrap border-b-2 border-border bg-surface px-2 py-1.5"
				/>
			) : hideHeader ? null : (
				<View className="flex-row items-center justify-between gap-2 border-b-2 border-border bg-surface px-3 py-1.5">
					<View className="min-w-0 flex-1 flex-row items-center gap-2">
						{toolbarLeading ?? null}
					</View>

					<View className="shrink-0 flex-row items-center gap-2">
						{toolbarTrailing}
						<View className="flex-row border-2 border-border bg-surface">
							<Pressable
								accessibilityRole="tab"
								accessibilityState={{
									selected: mode === "write",
								}}
								onPress={() => setMode("write")}
								className={`flex-row items-center gap-1.5 border-r-2 border-border px-2.5 py-1 ${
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
									className={`font-bold text-3xs tracking-widest uppercase ${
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
									className={`font-bold text-3xs tracking-widest uppercase ${
										mode === "preview"
											? "text-primary-foreground"
											: "text-foreground"
									}`}>
									PREVIEW
								</Text>
							</Pressable>
						</View>
					</View>
				</View>
			)}

			{mentionsPlacement === "inline" ? mentionNode : null}

			<MarkdownEditor.Input
				size="sm"
				placeholder={placeholder}
				placeholderTextColor={colors.placeholder}
				selectionColor={colors.selection}
				maxLength={maxLength}
				rows={rows}
				autoGrow={autoGrow}
				maxRows={maxRows}
				autoFocus={autoFocus}
				onKeyPress={onKeyPress}
				className={inputClassName}
			/>

			{mode === "preview" ? (
				previewMaxHeight !== undefined ? (
					<ScrollView
						style={{ maxHeight: previewMaxHeight }}
						nestedScrollEnabled
						keyboardShouldPersistTaps="handled"
						className={`bg-card ${previewMinHeightClassName}`}>
						<View className="px-4 py-3">{previewBody}</View>
					</ScrollView>
				) : (
					<View
						className={`bg-card px-4 py-3 ${previewMinHeightClassName}`}>
						{previewBody}
					</View>
				)
			) : null}
		</MarkdownEditor>
	);

	if (mentionsPlacement === "top") {
		return (
			<View className={className}>
				{mentionNode}
				{editorNode}
			</View>
		);
	}

	return editorNode;
});
