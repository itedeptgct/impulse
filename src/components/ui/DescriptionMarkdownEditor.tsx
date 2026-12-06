import {
	MarkdownEditor,
	type MarkdownEditorAction,
	type MarkdownEditorHandle,
	type MarkdownEditorMode,
} from "panelui-native";
import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";

import { MentionAutocomplete } from "@/features/posts/components/MentionAutocomplete";

import { MarkdownContent } from "./MarkdownContent";

export interface DescriptionMarkdownEditorProps {
	value: string;
	onChangeText: (value: string) => void;
	placeholder?: string;
	maxLength?: number;
	rows?: number;
	disabled?: boolean;
	emptyPreviewText?: string;
	showMentions?: boolean;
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
 * enabled) and optional `@mention` autocomplete.
 */
export function DescriptionMarkdownEditor({
	value,
	onChangeText,
	placeholder = "Write something...",
	maxLength = 5000,
	rows = 6,
	disabled = false,
	emptyPreviewText = "Nothing to preview yet.",
	showMentions = true,
}: DescriptionMarkdownEditorProps) {
	const editorRef = useRef<MarkdownEditorHandle>(null);
	const [mode, setMode] = useState<MarkdownEditorMode>("write");
	const [cursorIndex, setCursorIndex] = useState<number | undefined>(
		undefined,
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

	return (
		<MarkdownEditor
			ref={editorRef}
			value={value}
			onValueChange={handleValueChange}
			mode={mode}
			onModeChange={setMode}
			disabled={disabled}
			className="gap-0">
			<MarkdownEditor.Toolbar
				variant="bar"
				actions={TOOLBAR_ACTIONS}
				className="flex-wrap border-b-2 border-border bg-surface px-2 py-1.5"
			/>

			{mode === "write" && showMentions ? (
				<MentionAutocomplete
					text={value}
					cursorIndex={cursorIndex}
					onSelectText={(next) => {
						onChangeText(next);
						setCursorIndex(undefined);
					}}
					className="mx-4 mt-2.5"
				/>
			) : null}

			<MarkdownEditor.Input
				size="sm"
				placeholder={placeholder}
				placeholderTextColor="#888888"
				maxLength={maxLength}
				rows={rows}
				className="border-0 bg-card px-4 py-3 font-mono text-sm leading-relaxed text-foreground"
			/>

			{mode === "preview" ? (
				<View className="min-h-36 bg-card px-4 py-3">
					{value.trim() ? (
						<MarkdownContent content={value} selectable />
					) : (
						<Text className="py-6 text-center font-mono text-xs text-muted-foreground">
							{emptyPreviewText}
						</Text>
					)}
				</View>
			) : null}
		</MarkdownEditor>
	);
}
