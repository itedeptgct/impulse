import { isVideoAsset } from "./media-types";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_VIDEO_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

export interface FileSizeValidationResult {
	valid: boolean;
	error?: string;
}

/**
 * Validates that a single file's size does not exceed its upload limit (20 MB for images, 50 MB for videos).
 */
export function validateUploadFileSize(
	fileSize?: number | null,
	isVideo = false,
): FileSizeValidationResult {
	const limit = isVideo ? MAX_VIDEO_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
	if (typeof fileSize === "number" && fileSize > limit) {
		return {
			valid: false,
			error: isVideo
				? "Video exceeds the 50 MB size limit."
				: "File exceeds the 20 MB size limit.",
		};
	}
	return { valid: true };
}

/**
 * Validates all selected assets against the upload limits before any upload starts.
 */
export function validateBatchFileSizes(
	assets: Array<{
		fileSize?: number | null;
		type?: string | null;
		mimeType?: string | null;
		uri?: string | null;
		fileName?: string | null;
	}>,
): FileSizeValidationResult {
	for (const asset of assets) {
		const result = validateUploadFileSize(
			asset.fileSize,
			isVideoAsset(asset),
		);
		if (!result.valid) {
			return result;
		}
	}
	return { valid: true };
}
