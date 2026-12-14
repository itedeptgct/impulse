import type { Profile, UserRole } from "@auth/types";

import type { GuildId } from "@/features/guilds/types";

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
export const SPECIAL_MENTION_URL_PREFIX = "mention-special://";

export type SpecialMentionHandle =
	| "everyone"
	| "octagram"
	| "chameleon"
	| "bluejays";

export type SpecialMentionScope =
	| "post"
	| "comment"
	| "dispatch"
	| "group_chat"
	| "direct_chat";

export interface SpecialMentionMeta {
	handle: SpecialMentionHandle;
	label: string;
	title: string;
	guild: GuildId | null;
	badge: string;
	category: "broadcast" | "house";
	searchTerms: string[];
}

export const SPECIAL_MENTIONS: readonly SpecialMentionMeta[] = [
	{
		handle: "everyone",
		label: "@everyone",
		title: "Everyone",
		guild: null,
		badge: "ALL",
		category: "broadcast",
		searchTerms: ["everyone", "all"],
	},
	{
		handle: "octagram",
		label: "@octagram",
		title: "Octagram",
		guild: "octagram",
		badge: "0x",
		category: "house",
		searchTerms: ["octagram", "0x"],
	},
	{
		handle: "chameleon",
		label: "@chameleon",
		title: "Chameleon",
		guild: "chameleon",
		badge: "RGB",
		category: "house",
		searchTerms: ["chameleon", "rgb"],
	},
	{
		handle: "bluejays",
		label: "@bluejays",
		title: "Blue Jays",
		guild: "blue_jays",
		badge: "PRESS",
		category: "house",
		searchTerms: ["bluejays", "blue_jays", "blue jays", "press", "bj"],
	},
] as const;

const SPECIAL_MENTION_BY_HANDLE = new Map<string, SpecialMentionMeta>(
	SPECIAL_MENTIONS.map((item) => [item.handle, item]),
);

const HOUSE_MENTION_BY_GUILD = new Map<GuildId, SpecialMentionMeta>(
	SPECIAL_MENTIONS.filter(
		(item): item is SpecialMentionMeta & { guild: GuildId } =>
			item.guild !== null,
	).map((item) => [item.guild, item]),
);

export const RESERVED_USERNAMES = new Set<string>([
	"everyone",
	"octagram",
	"chameleon",
	"bluejays",
	"blue_jays",
]);

export function isReservedUsername(username: string): boolean {
	return RESERVED_USERNAMES.has(username.trim().toLowerCase());
}

export function getSpecialMentionMeta(
	rawHandle: string,
): SpecialMentionMeta | null {
	const cleaned = rawHandle.trim().replace(/^@+/, "").toLowerCase();
	return SPECIAL_MENTION_BY_HANDLE.get(cleaned) ?? null;
}

export function isSpecialMention(rawHandle: string): boolean {
	return getSpecialMentionMeta(rawHandle) !== null;
}

export interface SpecialMentionOption extends SpecialMentionMeta {
	description: string;
	scopeTag: string;
}

export interface SpecialMentionContext {
	scope: SpecialMentionScope;
	userRole?: UserRole | (string & {}) | null;
	userGuild?: GuildId | null;
	targetGuild?: GuildId | null;
	chatParticipants?: Profile[];
}

function buildHouseOption(guildId: GuildId): SpecialMentionOption {
	const meta = HOUSE_MENTION_BY_GUILD.get(guildId)!;
	return {
		...meta,
		description: `Notify ${meta.title} members`,
		scopeTag: "HOUSE",
	};
}

function buildEveryoneOption(
	targetGuild?: GuildId | null,
): SpecialMentionOption {
	const meta = SPECIAL_MENTION_BY_HANDLE.get("everyone")!;
	const targetMeta = targetGuild
		? HOUSE_MENTION_BY_GUILD.get(targetGuild)
		: null;
	return {
		...meta,
		description: targetMeta
			? `Notify all ${targetMeta.title} members`
			: "Notify all Impulse members",
		scopeTag: targetMeta ? "HOUSE" : "ALL",
	};
}

export function getAllowedSpecialMentions(
	ctx: SpecialMentionContext,
): SpecialMentionOption[] {
	if (ctx.scope === "direct_chat") {
		return [];
	}

	if (ctx.scope === "group_chat") {
		const participants = ctx.chatParticipants ?? [];
		const totalCount = participants.length;
		return SPECIAL_MENTIONS.map((meta) => {
			if (meta.handle === "everyone") {
				return {
					...meta,
					description:
						totalCount > 0
							? `Notify everyone in this chat (${totalCount})`
							: "Notify everyone in this chat",
					scopeTag: "GROUP",
				};
			}
			const guildCount = participants.filter(
				(p) => p.guild === meta.guild,
			).length;
			return {
				...meta,
				description:
					guildCount > 0
						? `Notify ${meta.title} members in this chat (${guildCount})`
						: `Notify ${meta.title} members in this chat`,
				scopeTag: "HOUSE",
			};
		});
	}

	const { userRole, userGuild, targetGuild } = ctx;

	if (userRole === "admin" || userRole === "mod") {
		if (targetGuild) {
			return [
				buildEveryoneOption(targetGuild),
				buildHouseOption(targetGuild),
			];
		}
		return [
			buildEveryoneOption(null),
			buildHouseOption("octagram"),
			buildHouseOption("chameleon"),
			buildHouseOption("blue_jays"),
		];
	}

	if (userRole === "house_mod") {
		if (!userGuild) {
			return [];
		}
		if (targetGuild) {
			return targetGuild === userGuild
				? [buildEveryoneOption(userGuild), buildHouseOption(userGuild)]
				: [];
		}
		return [buildHouseOption(userGuild)];
	}

	return [];
}

export function filterSpecialMentions(
	options: SpecialMentionOption[],
	query: string,
): SpecialMentionOption[] {
	const trimmed = query.trim().toLowerCase();
	if (!trimmed) return options;
	return options.filter(
		(option) =>
			option.handle.toLowerCase().includes(trimmed) ||
			option.title.toLowerCase().includes(trimmed) ||
			option.badge.toLowerCase().includes(trimmed) ||
			option.searchTerms.some((term) =>
				term.toLowerCase().includes(trimmed),
			),
	);
}

export type MentionSegment =
	| { type: "text"; value: string }
	| { type: "mention"; value: string; username: string }
	| {
			type: "special_mention";
			value: string;
			handle: SpecialMentionHandle;
			meta: SpecialMentionMeta;
	  };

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

		const special = getSpecialMentionMeta(username);
		if (special) {
			segments.push({
				type: "special_mention",
				value: mentionToken,
				handle: special.handle,
				meta: special,
			});
		} else {
			segments.push({
				type: "mention",
				value: mentionToken,
				username,
			});
		}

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
				(_full, prefix: string, username: string) => {
					const special = getSpecialMentionMeta(username);
					if (special) {
						return `${prefix}[@${username}](${SPECIAL_MENTION_URL_PREFIX}${special.handle})`;
					}
					return `${prefix}[@${username}](${MENTION_URL_PREFIX}${username})`;
				},
			);
		})
		.join("");
}
