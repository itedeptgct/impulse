import { isVideoUrl } from "@/lib/media-types";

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
		try {
			const response = await fetch(url);
			if (!response.ok) {
				throw new Error(`HTTP error ${response.status}`);
			}
			const blob = await response.blob();
			const blobUrl = window.URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = blobUrl;
			link.download = filename;
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			window.URL.revokeObjectURL(blobUrl);
			return { success: true };
		} catch {
			if (typeof window !== "undefined") {
				const link = document.createElement("a");
				link.href = url;
				link.target = "_blank";
				link.download = filename;
				document.body.appendChild(link);
				link.click();
				document.body.removeChild(link);
				return { success: true };
			}
			return {
				success: false,
				error: "Failed to download asset on web",
			};
		}
	} catch (err: unknown) {
		const message =
			err instanceof Error ? err.message : "Failed to download media";
		return {
			success: false,
			error: message,
		};
	}
}
