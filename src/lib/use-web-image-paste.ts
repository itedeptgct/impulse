import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import { validateUploadFileSize } from "@/lib/media-validation";
import { toast } from "@/lib/toast";

const SUPPORTED_IMAGE_MIME_TYPES = new Set([
	"image/png",
	"image/jpeg",
	"image/jpg",
	"image/webp",
	"image/gif",
]);

const MIME_TO_EXT: Record<string, string> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/jpg": "jpg",
	"image/webp": "webp",
	"image/gif": "gif",
};

export interface PastedImageAsset {
	uri: string;
	mimeType: string;
	fileName: string;
	fileSize: number;
}

export interface UseWebImagePasteOptions {
	enabled: boolean;
	onPasteImages: (images: PastedImageAsset[]) => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === "string") {
				resolve(reader.result);
			} else {
				reject(new Error("Failed to read pasted image"));
			}
		};
		reader.onerror = () => {
			reject(reader.error || new Error("Failed to read pasted image"));
		};
		reader.readAsDataURL(file);
	});
}

function extractImageFiles(clipboardData: DataTransfer): {
	supported: File[];
	hasUnsupportedImage: boolean;
} {
	const supported: File[] = [];
	let hasUnsupportedImage = false;
	const seen = new Set<string>();

	const addCandidate = (file: File | null) => {
		if (!file) return;
		const mime = (file.type || "").toLowerCase();
		if (!mime.startsWith("image/")) return;
		if (!SUPPORTED_IMAGE_MIME_TYPES.has(mime)) {
			hasUnsupportedImage = true;
			return;
		}
		const dedupeKey = `${file.name}:${file.size}:${file.type}:${file.lastModified}`;
		if (seen.has(dedupeKey)) return;
		seen.add(dedupeKey);
		supported.push(file);
	};

	if (clipboardData.items) {
		for (let i = 0; i < clipboardData.items.length; i++) {
			const item = clipboardData.items[i];
			if (item.kind === "file") {
				addCandidate(item.getAsFile());
			}
		}
	}

	if (supported.length === 0 && clipboardData.files) {
		for (let i = 0; i < clipboardData.files.length; i++) {
			addCandidate(clipboardData.files[i]);
		}
	}

	return { supported, hasUnsupportedImage };
}

/**
 * Listens for clipboard image pastes on web while `enabled` is true, validates
 * file type and size, converts valid images to `data:` URIs, and forwards them
 * to `onPasteImages`. No-ops on native platforms.
 */
export function useWebImagePaste({
	enabled,
	onPasteImages,
}: UseWebImagePasteOptions): void {
	const onPasteImagesRef = useRef(onPasteImages);

	useEffect(() => {
		onPasteImagesRef.current = onPasteImages;
	}, [onPasteImages]);

	useEffect(() => {
		if (
			!enabled ||
			Platform.OS !== "web" ||
			typeof window === "undefined"
		) {
			return;
		}

		const handlePaste = (event: ClipboardEvent) => {
			const clipboardData = event.clipboardData;
			if (!clipboardData) return;

			const { supported, hasUnsupportedImage } =
				extractImageFiles(clipboardData);

			if (supported.length === 0) {
				if (hasUnsupportedImage) {
					event.preventDefault();
					toast.error(
						"Only PNG, JPG, WEBP, or GIF images are supported.",
					);
				}
				return;
			}

			event.preventDefault();

			void (async () => {
				if (hasUnsupportedImage) {
					toast.error(
						"Only PNG, JPG, WEBP, or GIF images are supported.",
					);
				}

				const assets: PastedImageAsset[] = [];
				for (let i = 0; i < supported.length; i++) {
					const file = supported[i];
					const sizeCheck = validateUploadFileSize(file.size);
					if (!sizeCheck.valid) {
						toast.error(
							sizeCheck.error ||
								"File exceeds the 10 MB size limit.",
							"FILE TOO LARGE",
						);
						continue;
					}

					try {
						const dataUri = await readFileAsDataUrl(file);
						const mimeType = (
							file.type || "image/png"
						).toLowerCase();
						const ext = MIME_TO_EXT[mimeType] || "png";
						const fileName =
							file.name && file.name.trim()
								? file.name
								: `pasted-image-${Date.now()}-${i}.${ext}`;
						assets.push({
							uri: dataUri,
							mimeType,
							fileName,
							fileSize: file.size,
						});
					} catch {
						toast.error("Failed to read pasted image.");
					}
				}

				if (assets.length > 0) {
					onPasteImagesRef.current(assets);
				}
			})();
		};

		window.addEventListener("paste", handlePaste);
		return () => {
			window.removeEventListener("paste", handlePaste);
		};
	}, [enabled]);
}
