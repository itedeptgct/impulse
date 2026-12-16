export const GITHUB_OWNER = "itedeptgct";
export const GITHUB_REPO = "impulse";

export type AppReleaseChannel = "stable" | "nightly" | "development";

export interface AppBuildInfo {
	channel: AppReleaseChannel;
	version: string;
	semver: string | null;
	commitSha: string | null;
}

export interface GitHubReleaseUpdateInfo {
	channel: "stable" | "nightly";
	releaseKey: string;
	versionLabel: string;
	title: string;
	releaseUrl: string;
	downloadUrl: string;
	assetSizeBytes: number | null;
	publishedAt: string | null;
}

interface GitHubReleaseAsset {
	name?: string;
	size?: number;
	browser_download_url?: string;
}

export function formatReleaseAssetSize(
	bytes: number | null | undefined,
): string | null {
	if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) {
		return null;
	}
	if (bytes < 1024 * 1024) {
		return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	}
	if (bytes < 1024 * 1024 * 1024) {
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}
	return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface GitHubReleasePayload {
	tag_name?: string;
	name?: string;
	body?: string;
	html_url?: string;
	published_at?: string | null;
	target_commitish?: string;
	draft?: boolean;
	prerelease?: boolean;
	assets?: GitHubReleaseAsset[];
}

const NIGHTLY_VERSION_REGEX = /^v?(\d+\.\d+\.\d+)-preview\.([0-9a-f]{7,40})$/i;
const DEV_VERSION_REGEX = /^v?(\d+\.\d+\.\d+)-dev\.([0-9a-f]{7,40})$/i;
const STABLE_SEMVER_REGEX = /^v?(\d+)\.(\d+)\.(\d+)$/i;

export interface ParseAppBuildOptions {
	isDevelopment?: boolean;
}

export function parseAppBuildInfo(
	version: string,
	options?: ParseAppBuildOptions,
): AppBuildInfo {
	const trimmed = version.trim();

	const nightlyMatch = trimmed.match(NIGHTLY_VERSION_REGEX);
	if (nightlyMatch) {
		return {
			channel: "nightly",
			version: trimmed,
			semver: nightlyMatch[1] ?? null,
			commitSha: nightlyMatch[2]?.toLowerCase() ?? null,
		};
	}

	const devMatch = trimmed.match(DEV_VERSION_REGEX);
	if (devMatch) {
		return {
			channel: "development",
			version: trimmed,
			semver: devMatch[1] ?? null,
			commitSha: devMatch[2]?.toLowerCase() ?? null,
		};
	}

	const fallbackChannel: AppReleaseChannel = options?.isDevelopment
		? "development"
		: "stable";

	const stableMatch = trimmed.match(STABLE_SEMVER_REGEX);
	if (stableMatch) {
		return {
			channel: fallbackChannel,
			version: trimmed,
			semver: `${stableMatch[1]}.${stableMatch[2]}.${stableMatch[3]}`,
			commitSha: null,
		};
	}

	return {
		channel: fallbackChannel,
		version: trimmed,
		semver: null,
		commitSha: null,
	};
}

export function compareSemver(a: string, b: string): number {
	const matchA = a.trim().match(STABLE_SEMVER_REGEX);
	const matchB = b.trim().match(STABLE_SEMVER_REGEX);
	if (!matchA || !matchB) return 0;

	const partsA = [Number(matchA[1]), Number(matchA[2]), Number(matchA[3])];
	const partsB = [Number(matchB[1]), Number(matchB[2]), Number(matchB[3])];

	for (let i = 0; i < 3; i++) {
		if (partsA[i] > partsB[i]) return 1;
		if (partsA[i] < partsB[i]) return -1;
	}
	return 0;
}

function findApkAsset(
	assets?: GitHubReleaseAsset[],
): GitHubReleaseAsset | null {
	if (!Array.isArray(assets)) return null;
	return (
		assets.find(
			(asset) =>
				typeof asset?.name === "string" &&
				asset.name.toLowerCase().endsWith(".apk") &&
				typeof asset?.browser_download_url === "string" &&
				asset.browser_download_url.length > 0,
		) ?? null
	);
}

function extractNightlyCommitSha(release: GitHubReleasePayload): string | null {
	const apkAsset = findApkAsset(release.assets);
	if (apkAsset?.name) {
		const assetMatch = apkAsset.name.match(
			/-preview\.([0-9a-f]{7,40})\.apk$/i,
		);
		if (assetMatch?.[1]) {
			return assetMatch[1].toLowerCase();
		}
	}

	if (typeof release.body === "string") {
		const bodyMatch = release.body.match(/commit\s+`([0-9a-f]{7,40})`/i);
		if (bodyMatch?.[1]) {
			return bodyMatch[1].toLowerCase();
		}
	}

	if (
		typeof release.target_commitish === "string" &&
		/^[0-9a-f]{7,40}$/i.test(release.target_commitish.trim())
	) {
		return release.target_commitish.trim().toLowerCase();
	}

	return null;
}

async function fetchGitHubRelease(
	path: string,
): Promise<GitHubReleasePayload | null> {
	const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/${path}`;
	const response = await fetch(url, {
		headers: {
			Accept: "application/vnd.github+json",
			"X-GitHub-Api-Version": "2022-11-28",
		},
	});

	if (response.status === 404) {
		return null;
	}

	if (!response.ok) {
		throw new Error(`GitHub API returned ${response.status}`);
	}

	return (await response.json()) as GitHubReleasePayload;
}

export async function checkGitHubReleaseUpdate(
	currentVersion: string,
	options?: ParseAppBuildOptions,
): Promise<GitHubReleaseUpdateInfo | null> {
	const build = parseAppBuildInfo(currentVersion, options);
	if (build.channel === "development") {
		return null;
	}

	if (build.channel === "nightly") {
		const release = await fetchGitHubRelease("releases/tags/nightly");
		if (!release || release.draft) {
			return null;
		}

		const remoteSha = extractNightlyCommitSha(release);
		const localSha = build.commitSha;
		if (!remoteSha || !localSha) {
			return null;
		}

		const remoteShort = remoteSha.slice(0, 7).toLowerCase();
		const localShort = localSha.slice(0, 7).toLowerCase();
		if (remoteShort === localShort) {
			return null;
		}

		const apkAsset = findApkAsset(release.assets);
		const releaseUrl =
			release.html_url ||
			`https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tag/nightly`;

		return {
			channel: "nightly",
			releaseKey: `nightly:${remoteShort}`,
			versionLabel: `NIGHTLY · ${remoteShort}`,
			title: release.name?.trim() || "Nightly Build",
			releaseUrl,
			downloadUrl: apkAsset?.browser_download_url || releaseUrl,
			assetSizeBytes:
				typeof apkAsset?.size === "number" && apkAsset.size > 0
					? apkAsset.size
					: null,
			publishedAt: release.published_at ?? null,
		};
	}

	const release = await fetchGitHubRelease("releases/latest");
	if (!release || release.draft || release.prerelease) {
		return null;
	}

	const rawTag = release.tag_name?.trim() ?? "";
	const remoteMatch = rawTag.match(STABLE_SEMVER_REGEX);
	if (!remoteMatch || !build.semver) {
		return null;
	}

	const remoteSemver = `${remoteMatch[1]}.${remoteMatch[2]}.${remoteMatch[3]}`;
	if (compareSemver(remoteSemver, build.semver) <= 0) {
		return null;
	}

	const apkAsset = findApkAsset(release.assets);
	const releaseUrl =
		release.html_url ||
		`https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tag/${rawTag}`;

	return {
		channel: "stable",
		releaseKey: `stable:${remoteSemver}`,
		versionLabel: `v${remoteSemver}`,
		title: release.name?.trim() || `Impulse ${remoteSemver}`,
		releaseUrl,
		downloadUrl: apkAsset?.browser_download_url || releaseUrl,
		assetSizeBytes:
			typeof apkAsset?.size === "number" && apkAsset.size > 0
				? apkAsset.size
				: null,
		publishedAt: release.published_at ?? null,
	};
}
