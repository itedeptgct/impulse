import type { ProfileSocialLinks, SocialPlatform } from "../types";

export interface SocialPlatformMeta {
	key: SocialPlatform;
	label: string;
	placeholder: string;
	allowedHosts: readonly string[];
}

export const SOCIAL_PLATFORMS: readonly SocialPlatformMeta[] = [
	{
		key: "github",
		label: "GITHUB",
		placeholder: "username or github.com/username",
		allowedHosts: ["github.com"],
	},
	{
		key: "instagram",
		label: "INSTAGRAM",
		placeholder: "@username or instagram.com/username",
		allowedHosts: ["instagram.com", "instagr.am"],
	},
	{
		key: "facebook",
		label: "FACEBOOK",
		placeholder: "username or facebook.com/username",
		allowedHosts: ["facebook.com", "fb.com"],
	},
	{
		key: "x",
		label: "X / TWITTER",
		placeholder: "@handle or x.com/handle",
		allowedHosts: ["x.com", "twitter.com"],
	},
	{
		key: "linkedin",
		label: "LINKEDIN",
		placeholder: "username or linkedin.com/in/username",
		allowedHosts: ["linkedin.com"],
	},
	{
		key: "website",
		label: "WEBSITE",
		placeholder: "https://yourdomain.dev",
		allowedHosts: [],
	},
] as const;

const PLATFORM_MAP: Record<SocialPlatform, SocialPlatformMeta> = {
	github: SOCIAL_PLATFORMS[0],
	instagram: SOCIAL_PLATFORMS[1],
	facebook: SOCIAL_PLATFORMS[2],
	x: SOCIAL_PLATFORMS[3],
	linkedin: SOCIAL_PLATFORMS[4],
	website: SOCIAL_PLATFORMS[5],
};

export function isSafeExternalUrl(url: string): boolean {
	try {
		const parsed = new URL(url);
		return parsed.protocol === "https:" || parsed.protocol === "http:";
	} catch {
		return false;
	}
}

function hostMatchesAllowed(
	hostname: string,
	allowedHosts: readonly string[],
): boolean {
	const normalized = hostname.toLowerCase().replace(/^www\./, "");
	return allowedHosts.some(
		(allowed) =>
			normalized === allowed || normalized.endsWith(`.${allowed}`),
	);
}

function looksLikeDomainOrUrl(
	trimmed: string,
	allowedHosts: readonly string[],
): boolean {
	if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
		return true;
	}
	const lower = trimmed.toLowerCase();
	if (lower.startsWith("www.")) {
		return true;
	}
	return allowedHosts.some((host) => {
		const hostPrefix = host.toLowerCase();
		return (
			lower === hostPrefix ||
			lower.startsWith(`${hostPrefix}/`) ||
			lower.startsWith(`m.${hostPrefix}/`) ||
			lower.startsWith(`mobile.${hostPrefix}/`) ||
			lower.startsWith(`l.${hostPrefix}/`)
		);
	});
}

export function normalizeSocialLinkInput(
	platform: SocialPlatform,
	raw: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
	const trimmed = raw.trim();
	if (!trimmed) {
		return { ok: true, value: null };
	}

	const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
	if (schemeMatch) {
		const scheme = schemeMatch[1].toLowerCase();
		if (scheme !== "http" && scheme !== "https") {
			return {
				ok: false,
				error: "Only http:// or https:// links are supported.",
			};
		}
	}

	const meta = PLATFORM_MAP[platform];

	if (platform === "website") {
		if (trimmed.startsWith("@")) {
			return {
				ok: false,
				error: "Enter a valid website URL (e.g. https://example.dev).",
			};
		}
		const candidate = /^https?:\/\//i.test(trimmed)
			? trimmed
			: `https://${trimmed}`;
		try {
			const parsed = new URL(candidate);
			if (
				(parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
				!parsed.hostname.includes(".")
			) {
				return {
					ok: false,
					error: "Enter a valid website URL with a domain.",
				};
			}
			return { ok: true, value: parsed.toString() };
		} catch {
			return {
				ok: false,
				error: "Enter a valid website URL (e.g. https://example.dev).",
			};
		}
	}

	if (looksLikeDomainOrUrl(trimmed, meta.allowedHosts)) {
		const candidate = /^https?:\/\//i.test(trimmed)
			? trimmed
			: `https://${trimmed}`;
		try {
			const parsed = new URL(candidate);
			if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
				return {
					ok: false,
					error: "Only http:// or https:// links are supported.",
				};
			}
			if (!hostMatchesAllowed(parsed.hostname, meta.allowedHosts)) {
				return {
					ok: false,
					error: `Enter a valid ${meta.label} link or username.`,
				};
			}
			const cleanPath = parsed.pathname.replace(/\/+$/, "");
			if (!cleanPath || cleanPath === "/") {
				return {
					ok: false,
					error: `Include your ${meta.label} profile path or username.`,
				};
			}
			return { ok: true, value: parsed.toString() };
		} catch {
			return {
				ok: false,
				error: `Enter a valid ${meta.label} URL or username.`,
			};
		}
	}

	// Bare handle path
	const cleanHandle = trimmed.replace(/^@+/, "").replace(/^\/+|\/+$/g, "");
	if (!cleanHandle || /\s/.test(cleanHandle) || cleanHandle.length > 100) {
		return {
			ok: false,
			error: `Enter a valid ${meta.label} username or profile URL.`,
		};
	}

	switch (platform) {
		case "github":
			return { ok: true, value: `https://github.com/${cleanHandle}` };
		case "instagram":
			return { ok: true, value: `https://instagram.com/${cleanHandle}` };
		case "facebook":
			return { ok: true, value: `https://facebook.com/${cleanHandle}` };
		case "x":
			return { ok: true, value: `https://x.com/${cleanHandle}` };
		case "linkedin": {
			const path =
				cleanHandle.startsWith("in/") ||
				cleanHandle.startsWith("company/")
					? cleanHandle
					: `in/${cleanHandle}`;
			return { ok: true, value: `https://linkedin.com/${path}` };
		}
	}
}

export function formatSocialLinkDisplay(
	platform: SocialPlatform,
	url: string,
): string {
	try {
		const parsed = new URL(url);
		const cleanPath = parsed.pathname.replace(/^\/+|\/+$/g, "");
		if (
			platform === "github" ||
			platform === "instagram" ||
			platform === "x"
		) {
			if (cleanPath && !cleanPath.includes("/")) {
				return `@${cleanPath.replace(/^@/, "")}`;
			}
			return cleanPath || parsed.hostname.replace(/^www\./, "");
		}
		if (platform === "facebook") {
			if (!cleanPath && parsed.search) {
				return "facebook";
			}
			return cleanPath || "facebook";
		}
		if (platform === "linkedin") {
			return cleanPath || "linkedin";
		}
		const cleanHost = parsed.hostname.replace(/^www\./, "");
		return cleanPath ? `${cleanHost}/${cleanPath}` : cleanHost;
	} catch {
		return url;
	}
}

export interface ActiveSocialLink {
	platform: SocialPlatform;
	label: string;
	url: string;
	display: string;
}

export function getActiveSocialLinks(
	links?: ProfileSocialLinks | null,
): ActiveSocialLink[] {
	if (!links || typeof links !== "object") {
		return [];
	}

	const active: ActiveSocialLink[] = [];
	for (const meta of SOCIAL_PLATFORMS) {
		const raw = links[meta.key];
		if (typeof raw !== "string") continue;
		const trimmed = raw.trim();
		if (!trimmed || !isSafeExternalUrl(trimmed)) continue;
		active.push({
			platform: meta.key,
			label: meta.label,
			url: trimmed,
			display: formatSocialLinkDisplay(meta.key, trimmed),
		});
	}
	return active;
}

export function areSocialLinksEqual(
	a?: ProfileSocialLinks | null,
	b?: ProfileSocialLinks | null,
): boolean {
	for (const meta of SOCIAL_PLATFORMS) {
		const valA =
			typeof a?.[meta.key] === "string" ? a[meta.key]!.trim() : "";
		const valB =
			typeof b?.[meta.key] === "string" ? b[meta.key]!.trim() : "";
		if (valA !== valB) {
			return false;
		}
	}
	return true;
}
