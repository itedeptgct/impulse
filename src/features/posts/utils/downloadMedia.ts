import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import * as MediaLibrary from "expo-media-library";

import { isVideoUrl } from "@/lib/media-types";

const IMPULSE_ALBUM_NAME = "Impulse";

function getFilename(url: string, fallback = "impulse-asset.jpg"): string {
	try {
		const parsed = new URL(url);
		const pathname = parsed.pathname;
		const name = pathname.substring(pathname.lastIndexOf("/") + 1);
		if (name && name.includes(".")) {
			return name;
		}
	} catch {
		const parts = url.split("?")[0].split("/");
		const lastPart = parts[parts.length - 1];
		if (lastPart && lastPart.includes(".")) {
			return lastPart;
		}
	}
	return fallback;
}

export interface DownloadResult {
	success: boolean;
	error?: string;
}

export async function downloadMedia(
	url: string,
	customFilename?: string,
): Promise<DownloadResult> {
	if (!url) {
		return { success: false, error: "Invalid media URL" };
	}

	const isVideo = isVideoUrl(url);
	const filename =
		customFilename ||
		getFilename(url, isVideo ? "impulse-video.mp4" : "impulse-asset.jpg");

	try {
		// Native (iOS / Android): save directly into Pictures/Impulse (Android) or Impulse album (iOS)
		const permission = await MediaLibrary.requestPermissionsAsync(false, [
			isVideo ? "video" : "photo",
		]);
		if (!permission.granted) {
			return {
				success: false,
				error: "Permission to save media was denied.",
			};
		}

		const baseDir =
			FileSystem.cacheDirectory || FileSystem.documentDirectory;
		if (!baseDir) {
			return { success: false, error: "Storage directory unavailable" };
		}

		const localUri = `${baseDir}${Date.now()}_${filename}`;
		const downloadResult = await FileSystem.downloadAsync(url, localUri);

		if (downloadResult.status !== 200 && downloadResult.status !== 0) {
			return {
				success: false,
				error: `Download failed with status ${downloadResult.status}`,
			};
		}

		try {
			const existingAlbum =
				await MediaLibrary.Album.get(IMPULSE_ALBUM_NAME);
			if (existingAlbum) {
				await MediaLibrary.Asset.create(
					downloadResult.uri,
					existingAlbum,
				);
			} else {
				await MediaLibrary.Album.create(
					IMPULSE_ALBUM_NAME,
					[downloadResult.uri],
					true,
				);
			}
		} finally {
			await FileSystem.deleteAsync(downloadResult.uri, {
				idempotent: true,
			}).catch(() => {});
		}

		try {
			await Haptics.notificationAsync(
				Haptics.NotificationFeedbackType.Success,
			);
		} catch {}

		return { success: true };
	} catch (err: unknown) {
		const message =
			err instanceof Error ? err.message : "Failed to download media";
		return {
			success: false,
			error: message,
		};
	}
}
