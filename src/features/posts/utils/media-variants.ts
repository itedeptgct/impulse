import { readUriAsBinary } from "@auth/utils/upload-utils";
import type { ImageManipulatorContext, ImageRef } from "expo-image-manipulator";

export const FEED_VARIANT_MAX_WIDTH = 1080;
export const FEED_VARIANT_QUALITY = 0.78;
export const FEED_VARIANT_SUFFIX = "-feed";

export type FeedVariantExtension = "jpg" | "webp";

const FEED_MARKER_REGEX = /#feed=(jpg|webp)$/i;

export function shouldRenderCarouselSlide(
	index: number,
	activeIndex: number,
	neighborRadius = 1,
): boolean {
	return Math.abs(index - activeIndex) <= neighborRadius;
}

export function buildFeedVariantKey(
	originalKey: string,
	extension: FeedVariantExtension = "jpg",
): string {
	const lastSlash = originalKey.lastIndexOf("/");
	const lastDot = originalKey.lastIndexOf(".");
	if (lastDot > lastSlash) {
		return `${originalKey.slice(0, lastDot)}${FEED_VARIANT_SUFFIX}.${extension}`;
	}
	return `${originalKey}${FEED_VARIANT_SUFFIX}.${extension}`;
}

export function withFeedVariantMarker(
	originalUrl: string,
	extension: FeedVariantExtension = "jpg",
): string {
	const cleaned = getOriginalMediaUrl(originalUrl);
	return `${cleaned}#feed=${extension}`;
}

export function getOriginalMediaUrl(uri: string): string {
	if (!uri) return uri;
	return uri.replace(FEED_MARKER_REGEX, "");
}

export function getFeedMediaUrl(uri: string): string {
	if (!uri) return uri;
	const match = uri.match(FEED_MARKER_REGEX);
	if (!match) return uri;

	const extension = match[1].toLowerCase() as FeedVariantExtension;
	const withoutHash = uri.slice(0, match.index);
	const queryIndex = withoutHash.indexOf("?");
	const pathPart =
		queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
	const queryPart = queryIndex === -1 ? "" : withoutHash.slice(queryIndex);

	const variantPath = buildFeedVariantKey(pathPart, extension);
	return `${variantPath}${queryPart}`;
}

export interface GeneratedFeedVariant {
	data: ArrayBuffer;
	contentType: string;
	extension: FeedVariantExtension;
}

export async function generateFeedMediaVariant(
	uri: string,
	mimeType: string,
): Promise<GeneratedFeedVariant | null> {
	const normalizedMime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
	if (normalizedMime === "image/gif" || normalizedMime.startsWith("video/")) {
		return null;
	}

	let context: ImageManipulatorContext | undefined;
	let probeRef: ImageRef | undefined;
	let resizedRef: ImageRef | undefined;

	try {
		const manipulatorModule = await import("expo-image-manipulator");
		const { ImageManipulator, SaveFormat } = manipulatorModule;
		if (!ImageManipulator?.manipulate) {
			return null;
		}

		const ctx = ImageManipulator.manipulate(uri);
		context = ctx;
		const probe = await ctx.renderAsync();
		probeRef = probe;

		let targetRef: ImageRef = probe;

		if (probe.width > FEED_VARIANT_MAX_WIDTH) {
			ctx.resize({ width: FEED_VARIANT_MAX_WIDTH });
			const resized = await ctx.renderAsync();
			resizedRef = resized;
			targetRef = resized;
		}

		const saved = await targetRef.saveAsync({
			format: SaveFormat.JPEG,
			compress: FEED_VARIANT_QUALITY,
		});

		const { data } = await readUriAsBinary(saved.uri, "image/jpeg");
		if (data.byteLength === 0) {
			return null;
		}

		return {
			data,
			contentType: "image/jpeg",
			extension: "jpg",
		};
	} catch {
		return null;
	} finally {
		try {
			resizedRef?.release?.();
		} catch {}
		try {
			probeRef?.release?.();
		} catch {}
		try {
			context?.release?.();
		} catch {}
	}
}
