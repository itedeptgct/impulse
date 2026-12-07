export interface ActiveMention {
	query: string;
	startIndex: number;
	endIndex: number;
}

const ACTIVE_MENTION_REGEX = /(?:^|[\s(])@([a-zA-Z0-9_]{0,24})$/;

export function extractActiveMention(
	text: string,
	cursorIndex?: number,
): ActiveMention | null {
	if (!text) return null;
	const endIndex =
		typeof cursorIndex === "number" &&
		cursorIndex >= 0 &&
		cursorIndex <= text.length
			? cursorIndex
			: text.length;
	const beforeCursor = text.slice(0, endIndex);
	const match = ACTIVE_MENTION_REGEX.exec(beforeCursor);
	if (!match) return null;
	const query = match[1] ?? "";
	const atIndex = beforeCursor.length - query.length - 1;
	if (atIndex < 0 || beforeCursor[atIndex] !== "@") return null;
	return { query, startIndex: atIndex, endIndex };
}

export function insertMention(
	text: string,
	username: string,
	cursorIndex?: number,
): string {
	const active = extractActiveMention(text, cursorIndex);
	const clean = username.trim().replace(/^@+/, "");
	if (!active || !clean) return text;
	const before = text.slice(0, active.startIndex);
	const after = text.slice(active.endIndex);
	const needsSpace = after.length === 0 || !/^\s/.test(after);
	return `${before}@${clean}${needsSpace ? " " : ""}${after}`;
}

export const MENTION_URL_PREFIX = "mention://";

export type MentionSegment =
	| { type: "text"; value: string }
	| { type: "mention"; value: string; username: string };

const STANDALONE_MENTION_REGEX =
	/(^|[\s([{"'.,!?;:])@([a-zA-Z0-9_]{2,24})(?=$|[^a-zA-Z0-9_])/g;
const MARKDOWN_PROTECTED_SPAN_REGEX =
	/(```[\s\S]*?```|`[^`\n]+`|\[[^\]]*\]\([^)]*\))/g;

export function parseMentionSegments(text: string): MentionSegment[] {
	if (!text) return [];

	const segments: MentionSegment[] = [];
	let lastIndex = 0;

	for (const match of text.matchAll(STANDALONE_MENTION_REGEX)) {
		const prefix = match[1] ?? "";
		const username = match[2] ?? "";
		const matchIndex = match.index ?? 0;
		const mentionStart = matchIndex + prefix.length;
		const mentionToken = `@${username}`;

		if (mentionStart > lastIndex) {
			segments.push({
				type: "text",
				value: text.slice(lastIndex, mentionStart),
			});
		}

		segments.push({
			type: "mention",
			value: mentionToken,
			username,
		});

		lastIndex = mentionStart + mentionToken.length;
	}

	if (lastIndex < text.length) {
		segments.push({
			type: "text",
			value: text.slice(lastIndex),
		});
	}

	return segments;
}

export function linkifyMentionsInMarkdown(markdown: string): string {
	if (!markdown) return markdown;

	const parts = markdown.split(MARKDOWN_PROTECTED_SPAN_REGEX);
	return parts
		.map((part, index) => {
			if (index % 2 === 1) {
				return part;
			}
			return part.replace(
				STANDALONE_MENTION_REGEX,
				`$1[@$2](${MENTION_URL_PREFIX}$2)`,
			);
		})
		.join("");
}
