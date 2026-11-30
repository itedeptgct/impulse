export type AuthCallbackOtpType =
	| "signup"
	| "invite"
	| "magiclink"
	| "recovery"
	| "email_change"
	| "email";

const VALID_OTP_TYPES = new Set<string>([
	"signup",
	"invite",
	"magiclink",
	"recovery",
	"email_change",
	"email",
]);

export interface ParsedAuthCallbackUrl {
	error: string | null;
	message: string | null;
	code: string | null;
	tokenHash: string | null;
	accessToken: string | null;
	refreshToken: string | null;
	type: string | null;
	otpType: AuthCallbackOtpType | null;
	isRecovery: boolean;
	isEmailChange: boolean;
}

function parseParamsSegment(segment: string): URLSearchParams {
	return new URLSearchParams(segment.replace(/^[?#]/, ""));
}

export function parseAuthCallbackUrl(url: string): ParsedAuthCallbackUrl {
	const trimmed = url.trim();
	const hashIndex = trimmed.indexOf("#");
	const beforeHash = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
	const hashFragment = hashIndex >= 0 ? trimmed.slice(hashIndex + 1) : "";

	const queryIndex = beforeHash.indexOf("?");
	const queryString = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : "";

	const queryParams = parseParamsSegment(queryString);
	const hashParams = parseParamsSegment(hashFragment);

	const getParam = (key: string): string | null => {
		const fromQuery = queryParams.get(key)?.trim();
		if (fromQuery) return fromQuery;
		const fromHash = hashParams.get(key)?.trim();
		if (fromHash) return fromHash;
		return null;
	};

	const error = getParam("error_description") || getParam("error");
	const message = getParam("message");
	const code = getParam("code");
	const tokenHash = getParam("token_hash");
	const accessToken = getParam("access_token");
	const refreshToken = getParam("refresh_token");
	const type = getParam("type")?.toLowerCase() ?? null;
	const otpType =
		type && VALID_OTP_TYPES.has(type)
			? (type as AuthCallbackOtpType)
			: null;
	const isEmailChange =
		type === "email_change" ||
		Boolean(message && message.toLowerCase().includes("confirm"));

	return {
		error,
		message,
		code,
		tokenHash,
		accessToken,
		refreshToken,
		type,
		otpType,
		isRecovery: type === "recovery",
		isEmailChange,
	};
}

export function isAuthCallbackUrl(url: string | null | undefined): boolean {
	if (!url || !url.trim()) return false;
	const trimmed = url.trim();
	if (trimmed.includes("auth/callback")) {
		return true;
	}
	const parsed = parseAuthCallbackUrl(trimmed);
	return Boolean(
		parsed.code ||
		parsed.tokenHash ||
		(parsed.accessToken && parsed.refreshToken) ||
		parsed.error ||
		parsed.message,
	);
}

export function buildCallbackUrlFromParams(
	params: Record<string, string | string[] | undefined>,
): string | null {
	const searchParams = new URLSearchParams();
	const keys = [
		"code",
		"token_hash",
		"access_token",
		"refresh_token",
		"type",
		"error",
		"error_description",
		"message",
	] as const;

	let hasAuthParam = false;
	for (const key of keys) {
		const raw = params[key];
		const value = Array.isArray(raw) ? raw[0] : raw;
		if (typeof value === "string" && value.trim()) {
			searchParams.set(key, value.trim());
			if (key !== "type") {
				hasAuthParam = true;
			}
		}
	}

	if (!hasAuthParam) return null;
	return `impulse://auth/callback?${searchParams.toString()}`;
}

export interface ResolveAuthCallbackUrlOptions {
	platformOS: string;
	executionEnvironment?: string | null;
	configScheme?: string | string[] | null;
	fallbackUrl?: string | null;
}

export function resolveAuthCallbackUrl({
	platformOS,
	executionEnvironment,
	configScheme,
	fallbackUrl,
}: ResolveAuthCallbackUrlOptions): string {
	const rawScheme = Array.isArray(configScheme)
		? configScheme[0]
		: configScheme;
	const scheme = rawScheme?.trim() || "impulse";

	if (platformOS === "web") {
		return fallbackUrl?.trim() || `${scheme}://auth/callback`;
	}

	if (executionEnvironment === "storeClient" && fallbackUrl?.trim()) {
		return fallbackUrl.trim();
	}

	return `${scheme}://auth/callback`;
}
