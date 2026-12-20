import { useAuthStore } from "@auth/store";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Linking, Platform, View } from "react-native";
import {
	EnrichedMarkdownText,
	type LinkPressEvent,
	type MarkdownRenderers,
	type MarkdownStyle,
} from "react-native-enriched-markdown";
import { useCSSVariable } from "uniwind";

import {
	linkifyMentionsInMarkdown,
	MENTION_URL_PREFIX,
	SPECIAL_MENTION_URL_PREFIX,
} from "@/features/posts/utils/mentions";
import { handleSpecialMentionPress } from "@/features/posts/utils/special-mention-navigation";
import {
	extractLinksFromText,
	normalizeHref,
	stripStandaloneLinkLines,
} from "@/lib/link-preview";
import { INVERTED_PALETTE_COLORS } from "@/lib/syntax-highlighter";
import { useThemeColors } from "@/theme";

import { LinkPreviewCard } from "./LinkPreviewCard";
import { TerminalCodeViewport } from "./TerminalCodeViewport";

export interface MarkdownContentProps {
	content: string;
	hideStandaloneUrls?: boolean;
	enableLinkPreviews?: boolean;
	fontSize?: number;
	selectable?: boolean;
	maxHeight?: number;
	onOverflowChange?: (overflows: boolean) => void;
	className?: string;
}

const MD4C_FLAGS = {
	latexMath: true,
	hardSoftBreaks: true,
} as const;

const WEB_LIST_STYLE_ID = "impulse-enrm-list-style";
const WEB_LIST_STYLE_CSS = [
	".enrm-text ul { list-style-type: disc; }",
	".enrm-text ul ul { list-style-type: circle; }",
	".enrm-text ul ul ul { list-style-type: square; }",
	".enrm-text ol { list-style-type: decimal; }",
	'.enrm-text a[href^="mention-special://"] { display: inline-block; padding: 0 5px; border: 1px solid var(--color-border); line-height: 1.35; vertical-align: baseline; }',
	'.enrm-text a[href="mention-special://everyone"] { cursor: default; }',
].join("\n");

function ensureWebListMarkerStyles(): void {
	if (Platform.OS !== "web" || typeof document === "undefined") return;
	const existing = document.getElementById(WEB_LIST_STYLE_ID);
	if (existing) {
		if (existing.textContent !== WEB_LIST_STYLE_CSS) {
			existing.textContent = WEB_LIST_STYLE_CSS;
		}
		return;
	}
	const style = document.createElement("style");
	style.id = WEB_LIST_STYLE_ID;
	style.textContent = WEB_LIST_STYLE_CSS;
	document.head.appendChild(style);
}

function asColor(value: string | number | undefined, fallback: string): string {
	return typeof value === "string" && value.length > 0 ? value : fallback;
}

/**
 * Renders post and dispatch markdown descriptions using `react-native-enriched-markdown`
 * with syntax-highlighted code blocks and LaTeX math enabled, styled to the Radical
 * Monospace Brutalism design system.
 */
export function MarkdownContent({
	content,
	hideStandaloneUrls = false,
	enableLinkPreviews = true,
	fontSize = 14,
	selectable = true,
	maxHeight,
	onOverflowChange,
	className,
}: MarkdownContentProps) {
	const themeColors = useThemeColors();
	const [
		rawForeground,
		rawMutedForeground,
		rawSurface,
		rawCard,
		rawSecondary,
		rawBorder,
		rawAccent,
		rawPrimary,
		rawPrimaryForeground,
		rawNeoYellow,
		rawNeoGreen,
		rawNeoCyan,
		rawPrimaryContainer,
		rawInverseOnSurface,
	] = useCSSVariable([
		"--color-foreground",
		"--color-muted-foreground",
		"--color-surface",
		"--color-card",
		"--color-secondary",
		"--color-border",
		"--color-accent",
		"--color-primary",
		"--color-primary-foreground",
		"--color-neo-yellow",
		"--color-neo-green",
		"--color-neo-cyan",
		"--color-primary-container",
		"--color-inverse-on-surface",
	]);

	const foreground = asColor(rawForeground, "#000000");
	const mutedForeground = asColor(rawMutedForeground, "#4c4546");
	const surface = asColor(rawSurface, "#ffffff");
	const card = asColor(rawCard, "#f4f4f0");
	const secondary = asColor(rawSecondary, "#eeeeea");
	const border = asColor(rawBorder, "#000000");
	const accent = asColor(rawAccent, "#ff2a00");
	const primary = asColor(rawPrimary, "#000000");
	const primaryForeground = asColor(rawPrimaryForeground, "#faf9f5");
	const neoYellow = asColor(rawNeoYellow, "#ffe600");
	const neoGreen = asColor(rawNeoGreen, "#00ff66");
	const neoCyan = asColor(rawNeoCyan, "#00e5ff");
	const primaryContainer = asColor(rawPrimaryContainer, "#1b1b1b");
	const inverseOnSurface = asColor(rawInverseOnSurface, "#f1f1ed");

	useEffect(() => {
		if (Platform.OS === "web") {
			ensureWebListMarkerStyles();
		}
	}, []);

	const processedContent = useMemo(() => {
		const stripped = hideStandaloneUrls
			? stripStandaloneLinkLines(content)
			: content;
		return linkifyMentionsInMarkdown(stripped);
	}, [content, hideStandaloneUrls]);

	const lastReportedOverflowRef = useRef<boolean | null>(null);
	useEffect(() => {
		lastReportedOverflowRef.current = null;
	}, [processedContent, maxHeight]);

	const markdownStyle = useMemo<MarkdownStyle>(() => {
		const bodyLineHeight = Math.round(fontSize * 1.55);
		const codeFontSize = Math.max(12, fontSize - 1);

		return {
			paragraph: {
				fontFamily: "CourierPrime_400Regular",
				fontSize,
				lineHeight: bodyLineHeight,
				color: foreground,
				marginBottom: 8,
			},
			list: {
				fontFamily: "CourierPrime_400Regular",
				fontSize,
				lineHeight: bodyLineHeight,
				color: foreground,
				marginBottom: 8,
				marginLeft: 22,
				gapWidth: 8,
				bulletColor: foreground,
				markerColor: foreground,
			},
			h1: {
				fontFamily: "Anton_400Regular",
				fontWeight: "normal",
				fontSize: fontSize + 8,
				lineHeight: Math.round((fontSize + 8) * 1.25),
				color: foreground,
				marginTop: 10,
				marginBottom: 6,
			},
			h2: {
				fontFamily: "Anton_400Regular",
				fontWeight: "normal",
				fontSize: fontSize + 5,
				lineHeight: Math.round((fontSize + 5) * 1.25),
				color: foreground,
				marginTop: 10,
				marginBottom: 6,
			},
			h3: {
				fontFamily: "Anton_400Regular",
				fontWeight: "normal",
				fontSize: fontSize + 2,
				lineHeight: Math.round((fontSize + 2) * 1.3),
				color: foreground,
				marginTop: 10,
				marginBottom: 6,
			},
			h4: {
				fontFamily: "CourierPrime_700Bold",
				fontWeight: "normal",
				fontSize: fontSize + 1,
				lineHeight: Math.round((fontSize + 1) * 1.35),
				color: foreground,
				marginTop: 8,
				marginBottom: 4,
			},
			h5: {
				fontFamily: "CourierPrime_700Bold",
				fontWeight: "normal",
				fontSize,
				lineHeight: Math.round(fontSize * 1.4),
				color: foreground,
				marginTop: 8,
				marginBottom: 4,
			},
			h6: {
				fontFamily: "CourierPrime_700Bold",
				fontWeight: "normal",
				fontSize: codeFontSize,
				lineHeight: Math.round(codeFontSize * 1.4),
				color: foreground,
				marginTop: 8,
				marginBottom: 4,
			},
			strong: {
				fontFamily: "CourierPrime_700Bold",
				fontWeight: "normal",
			},
			em: {
				fontFamily: "CourierPrime_400Regular_Italic",
				fontStyle: "normal",
			},
			link: {
				color: accent,
				underline: true,
				fontFamily: "CourierPrime_700Bold",
			},
			linkVariants: {
				"^mention-special://everyone$": {
					color: "#0a0a0a",
					backgroundColor: neoYellow,
					underline: false,
					fontFamily: "CourierPrime_700Bold",
					pill: {
						borderRadius: 0,
						borderWidth: 1,
						borderColor: border,
						paddingHorizontal: 5,
						paddingVertical: 1,
					},
				},
				"^mention-special://octagram$": {
					color: primaryForeground,
					backgroundColor: primary,
					underline: false,
					fontFamily: "CourierPrime_700Bold",
					pill: {
						borderRadius: 0,
						borderWidth: 1,
						borderColor: border,
						paddingHorizontal: 5,
						paddingVertical: 1,
					},
				},
				"^mention-special://chameleon$": {
					color: "#0a0a0a",
					backgroundColor: neoGreen,
					underline: false,
					fontFamily: "CourierPrime_700Bold",
					pill: {
						borderRadius: 0,
						borderWidth: 1,
						borderColor: border,
						paddingHorizontal: 5,
						paddingVertical: 1,
					},
				},
				"^mention-special://bluejays$": {
					color: "#0a0a0a",
					backgroundColor: neoCyan,
					underline: false,
					fontFamily: "CourierPrime_700Bold",
					pill: {
						borderRadius: 0,
						borderWidth: 1,
						borderColor: border,
						paddingHorizontal: 5,
						paddingVertical: 1,
					},
				},
			},
			code: {
				fontFamily: "JetBrainsMono_400Regular",
				fontSize: codeFontSize,
				backgroundColor: secondary,
				color: foreground,
				borderColor: border,
			},
			codeBlock: {
				fontFamily: "JetBrainsMono_400Regular",
				fontSize: 13,
				lineHeight: 20,
				backgroundColor: primaryContainer,
				color: inverseOnSurface,
				borderColor: border,
				borderWidth: 2,
				borderRadius: 0,
				padding: 12,
				marginTop: 8,
				marginBottom: 8,
				syntaxColors: {
					keyword: INVERTED_PALETTE_COLORS.keyword,
					string: INVERTED_PALETTE_COLORS.string,
					number: INVERTED_PALETTE_COLORS.number,
					constant: INVERTED_PALETTE_COLORS.boolean,
					comment: INVERTED_PALETTE_COLORS.comment,
					function: INVERTED_PALETTE_COLORS.function,
					type: INVERTED_PALETTE_COLORS.type,
					property: INVERTED_PALETTE_COLORS.plain,
					operator: INVERTED_PALETTE_COLORS.operator,
					punctuation: INVERTED_PALETTE_COLORS.punctuation,
					tag: INVERTED_PALETTE_COLORS.keyword,
					attribute: INVERTED_PALETTE_COLORS.number,
				},
			},
			blockquote: {
				borderColor: border,
				borderWidth: 3,
				backgroundColor: surface,
				borderRadius: 0,
				padding: 10,
				color: mutedForeground,
				fontFamily: "CourierPrime_400Regular",
				fontSize,
				lineHeight: Math.round(fontSize * 1.5),
				marginTop: 6,
				marginBottom: 8,
			},
			math: {
				fontSize: fontSize + 1,
				color: foreground,
				backgroundColor: surface,
				padding: 10,
				marginTop: 8,
				marginBottom: 8,
				textAlign: "center",
			},
			inlineMath: {
				color: foreground,
			},
			table: {
				borderColor: border,
				borderWidth: 1,
				borderRadius: 0,
				headerBackgroundColor: foreground,
				headerTextColor: surface,
				headerFontFamily: "CourierPrime_700Bold",
				rowEvenBackgroundColor: surface,
				rowOddBackgroundColor: card,
				fontFamily: "CourierPrime_400Regular",
				fontSize: codeFontSize,
				color: foreground,
				marginTop: 8,
				marginBottom: 8,
			},
			thematicBreak: {
				color: border,
				height: 2,
				marginTop: 10,
				marginBottom: 10,
			},
			taskList: {
				checkedColor: foreground,
				borderColor: border,
				checkboxBorderRadius: 0,
				checkmarkColor: surface,
			},
			image: {
				borderRadius: 0,
			},
		};
	}, [
		fontSize,
		foreground,
		mutedForeground,
		surface,
		card,
		secondary,
		border,
		accent,
		primary,
		primaryForeground,
		neoYellow,
		neoGreen,
		neoCyan,
		primaryContainer,
		inverseOnSurface,
	]);

	const handleLinkPress = useCallback((event: LinkPressEvent) => {
		if (event.url.startsWith(SPECIAL_MENTION_URL_PREFIX)) {
			const handle = event.url
				.slice(SPECIAL_MENTION_URL_PREFIX.length)
				.trim();
			if (handle) {
				handleSpecialMentionPress(
					handle,
					useAuthStore.getState().profile,
				);
			}
			return;
		}
		if (event.url.startsWith(MENTION_URL_PREFIX)) {
			const username = event.url.slice(MENTION_URL_PREFIX.length).trim();
			if (username) {
				router.push(`/u/${username}` as never);
			}
			return;
		}
		const href = normalizeHref(event.url) ?? event.url;
		if (!href) return;
		void WebBrowser.openBrowserAsync(href).catch(() => {
			void Linking.openURL(href).catch(() => {});
		});
	}, []);

	const blockRenderers = useMemo<MarkdownRenderers | undefined>(() => {
		const isWeb = Platform.OS === "web";
		if (!isWeb && !enableLinkPreviews) return undefined;

		const next: MarkdownRenderers = {};
		if (isWeb) {
			next.code = (block) => (
				<TerminalCodeViewport
					code={block.code}
					language={block.language || undefined}
					title={
						block.language
							? `> ${block.language.toUpperCase()}`
							: "> CODE"
					}
				/>
			);
		}
		if (enableLinkPreviews) {
			next.link = (block) => {
				if (
					block.url.startsWith(MENTION_URL_PREFIX) ||
					block.url.startsWith(SPECIAL_MENTION_URL_PREFIX)
				) {
					return undefined;
				}
				const extracted = extractLinksFromText(block.url)[0];
				if (!extracted) return undefined;
				return <LinkPreviewCard link={extracted} />;
			};
		}
		return next;
	}, [enableLinkPreviews]);

	if (!processedContent.trim()) {
		return null;
	}

	const markdownNode = (
		<EnrichedMarkdownText
			markdown={processedContent}
			markdownStyle={markdownStyle}
			flavor="github"
			md4cFlags={MD4C_FLAGS}
			renderers={blockRenderers}
			allowTrailingMargin={false}
			enableTaskListItemToggle={false}
			selectable={selectable}
			selectionColor={
				Platform.OS === "web"
					? neoYellow
					: themeColors.selectionHighlight
			}
			onLinkPress={handleLinkPress}
		/>
	);

	if (maxHeight !== undefined) {
		return (
			<View
				className={className}
				style={{ maxHeight, overflow: "hidden" }}>
				<View
					collapsable={false}
					onLayout={(e) => {
						const { width, height } = e.nativeEvent.layout;
						if (width < 80 || height <= 0) {
							return;
						}
						const overflows = height > maxHeight + 4;
						if (lastReportedOverflowRef.current === overflows) {
							return;
						}
						lastReportedOverflowRef.current = overflows;
						onOverflowChange?.(overflows);
					}}>
					{markdownNode}
				</View>
			</View>
		);
	}

	return <View className={className}>{markdownNode}</View>;
}
