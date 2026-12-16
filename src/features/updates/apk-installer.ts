import { Directory, File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";

const APK_CACHE_DIR_NAME = "apk-updates";
const FLAG_GRANT_READ_URI_PERMISSION = 1;
const FLAG_ACTIVITY_NEW_TASK = 268435456;
const ACTION_VIEW = "android.intent.action.VIEW";
const APK_MIME_TYPE = "application/vnd.android.package-archive";

interface ActiveDownloadEntry {
	promise: Promise<File>;
	listeners: Set<(percent: number) => void>;
	lastPercent: number;
}

const activeDownloads = new Map<string, ActiveDownloadEntry>();

function sanitizeReleaseKey(releaseKey: string): string {
	return releaseKey.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function getApkCacheDirectory(): Directory {
	return new Directory(Paths.cache, APK_CACHE_DIR_NAME);
}

function getApkFileName(releaseKey: string): string {
	return `impulse-${sanitizeReleaseKey(releaseKey)}.apk`;
}

function getPartFileName(releaseKey: string): string {
	return `${getApkFileName(releaseKey)}.part`;
}

function ensureApkCacheDirectory(): Directory {
	const dir = getApkCacheDirectory();
	if (!dir.exists) {
		dir.create({ intermediates: true, idempotent: true });
	}
	return dir;
}

function cleanupStaleApkFiles(keepNames: Set<string>): void {
	try {
		const dir = getApkCacheDirectory();
		if (!dir.exists) return;
		for (const entry of dir.list()) {
			if (entry instanceof File && !keepNames.has(entry.name)) {
				try {
					entry.delete();
				} catch {
					// Ignore cleanup failures for in-use or missing files
				}
			}
		}
	} catch {
		// Best-effort cache cleanup
	}
}

const ALLOWED_APK_HOSTS = new Set([
	"github.com",
	"objects.githubusercontent.com",
	"release-assets.githubusercontent.com",
]);

export function isDirectApkUrl(url: string): boolean {
	if (!url) return false;
	try {
		const parsed = new URL(url);
		if (parsed.protocol !== "https:") return false;
		const host = parsed.hostname.toLowerCase();
		const isAllowedHost =
			ALLOWED_APK_HOSTS.has(host) ||
			host.endsWith(".githubusercontent.com");
		if (!isAllowedHost) return false;
		return parsed.pathname.toLowerCase().endsWith(".apk");
	} catch {
		return false;
	}
}

export function getCachedApkFile(
	releaseKey: string,
	expectedSizeBytes?: number | null,
): File | null {
	if (Platform.OS !== "android") return null;

	try {
		const file = new File(
			getApkCacheDirectory(),
			getApkFileName(releaseKey),
		);
		if (!file.exists) return null;

		const size = file.size;
		if (size <= 0) return null;

		if (
			typeof expectedSizeBytes === "number" &&
			expectedSizeBytes > 0 &&
			size !== expectedSizeBytes
		) {
			return null;
		}

		return file;
	} catch {
		return null;
	}
}

export interface DownloadReleaseApkOptions {
	releaseKey: string;
	downloadUrl: string;
	expectedSizeBytes?: number | null;
	onProgress?: (percent: number) => void;
}

export async function downloadReleaseApk({
	releaseKey,
	downloadUrl,
	expectedSizeBytes,
	onProgress,
}: DownloadReleaseApkOptions): Promise<File> {
	if (Platform.OS !== "android") {
		throw new Error("In-app APK downloads are only supported on Android.");
	}

	const cached = getCachedApkFile(releaseKey, expectedSizeBytes);
	if (cached) {
		onProgress?.(100);
		return cached;
	}

	const existing = activeDownloads.get(releaseKey);
	if (existing) {
		if (onProgress) {
			existing.listeners.add(onProgress);
			onProgress(existing.lastPercent);
		}
		try {
			return await existing.promise;
		} finally {
			if (onProgress) {
				existing.listeners.delete(onProgress);
			}
		}
	}

	const listeners = new Set<(percent: number) => void>();
	if (onProgress) {
		listeners.add(onProgress);
	}

	const entry: ActiveDownloadEntry = {
		promise: Promise.resolve(
			new File(getApkCacheDirectory(), "placeholder"),
		),
		listeners,
		lastPercent: 0,
	};

	const downloadPromise = (async () => {
		const dir = ensureApkCacheDirectory();
		const targetName = getApkFileName(releaseKey);
		const partName = getPartFileName(releaseKey);

		cleanupStaleApkFiles(new Set([targetName, partName]));

		const targetFile = new File(dir, targetName);
		const partFile = new File(dir, partName);

		const notifyProgress = (percent: number) => {
			const clamped = Math.max(0, Math.min(100, Math.round(percent)));
			if (clamped === entry.lastPercent) return;
			entry.lastPercent = clamped;
			for (const listener of entry.listeners) {
				listener(clamped);
			}
		};

		try {
			const downloaded = await File.downloadFileAsync(
				downloadUrl,
				partFile,
				{
					idempotent: true,
					onProgress: ({ bytesWritten, totalBytes }) => {
						const effectiveTotal =
							totalBytes > 0
								? totalBytes
								: typeof expectedSizeBytes === "number" &&
									  expectedSizeBytes > 0
									? expectedSizeBytes
									: -1;
						if (effectiveTotal > 0) {
							notifyProgress(
								(bytesWritten / effectiveTotal) * 100,
							);
						}
					},
				},
			);

			if (
				downloaded.size <= 0 ||
				(typeof expectedSizeBytes === "number" &&
					expectedSizeBytes > 0 &&
					downloaded.size !== expectedSizeBytes)
			) {
				throw new Error("Downloaded APK size check failed.");
			}

			downloaded.moveSync(targetFile, { overwrite: true });
			notifyProgress(100);
			return targetFile;
		} catch (error) {
			try {
				if (partFile.exists) {
					partFile.delete();
				}
			} catch {
				// Ignore partial cleanup errors
			}
			throw error;
		}
	})();

	entry.promise = downloadPromise;
	activeDownloads.set(releaseKey, entry);

	try {
		return await downloadPromise;
	} finally {
		activeDownloads.delete(releaseKey);
		listeners.clear();
	}
}

export async function installApkFile(file: File): Promise<boolean> {
	if (Platform.OS !== "android") return false;

	try {
		if (!file.exists || file.size <= 0) {
			return false;
		}

		const contentUri = file.contentUri;
		if (!contentUri) {
			return false;
		}

		await IntentLauncher.startActivityAsync(ACTION_VIEW, {
			data: contentUri,
			type: APK_MIME_TYPE,
			flags: FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK,
		});
		return true;
	} catch {
		return false;
	}
}

export function clearCachedApkFiles(): number {
	if (Platform.OS !== "android") return 0;

	try {
		const dir = getApkCacheDirectory();
		if (!dir.exists) return 0;

		let removed = 0;
		for (const entry of dir.list()) {
			if (entry instanceof File) {
				try {
					entry.delete();
					removed += 1;
				} catch {
					// Ignore individual cleanup errors
				}
			}
		}
		return removed;
	} catch {
		return 0;
	}
}
