export const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "webm", "m4v"]);

export const VIDEO_MIME_TYPES = new Set([
	"video/mp4",
	"video/quicktime",
	"video/webm",
	"video/x-m4v",
]);

function extractExtensionFromPath(path?: string | null): string | null {
	const raw = (path || "").trim();
	if (!raw) return null;
	const clean = raw.split("?")[0]?.split("#")[0] ?? "";
	const lastSegment = clean.split("/").pop() ?? "";
	if (!lastSegment.includes(".")) return null;
	const ext = lastSegment.split(".").pop()?.toLowerCase() ?? "";
	return ext || null;
}

export function isVideoUrl(uri?: string | null): boolean {
	const raw = (uri || "").trim();
	if (!raw) return false;
	if (/^data:video\//i.test(raw)) {
		return true;
	}
	if (raw.startsWith("data:") || raw.startsWith("blob:")) {
		return false;
	}
	const ext = extractExtensionFromPath(raw);
	return ext !== null && VIDEO_EXTENSIONS.has(ext);
}

export function isVideoAsset(asset: {
	uri?: string | null;
	mimeType?: string | null;
	type?: string | null;
	fileName?: string | null;
}): boolean {
	if (asset.type === "video") {
		return true;
	}
	const mime = (asset.mimeType || "").trim().toLowerCase();
	if (mime.startsWith("video/") || VIDEO_MIME_TYPES.has(mime)) {
		return true;
	}
	const fileNameExt = extractExtensionFromPath(asset.fileName);
	if (fileNameExt && VIDEO_EXTENSIONS.has(fileNameExt)) {
		return true;
	}
	return isVideoUrl(asset.uri);
}

export function getMediaKind(
	uri?: string | null,
	typeHint?: string | null,
): "video" | "image" {
	if (
		typeHint === "video" ||
		(typeHint && typeHint.toLowerCase().startsWith("video/"))
	) {
		return "video";
	}
	return isVideoUrl(uri) ? "video" : "image";
}
