import * as Haptics from "expo-haptics";
import { Image as ExpoImage, type ImageLoadEventData } from "expo-image";
import { useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { VideoThumbnail } from "@/components/ui/VideoPlayer";
import {
	getFeedMediaUrl,
	getOriginalMediaUrl,
} from "@/features/posts/utils/media-variants";
import { isVideoUrl } from "@/lib/media-types";

const DEFAULT_FALLBACK_HEIGHT = 260;
const DEFAULT_MAX_HEIGHT = 520;
const MIN_PREVIEW_HEIGHT = 160;
const MAX_ASPECT_RATIO_CACHE = 500;

const aspectRatioCache = new Map<string, number>();

function rememberAspectRatio(uri: string, ratio: number): void {
	if (
		!aspectRatioCache.has(uri) &&
		aspectRatioCache.size >= MAX_ASPECT_RATIO_CACHE
	) {
		const oldestKey = aspectRatioCache.keys().next().value;
		if (oldestKey !== undefined) {
			aspectRatioCache.delete(oldestKey);
		}
	}
	aspectRatioCache.set(uri, ratio);
}

export interface PostMediaCarouselProps {
	mediaUrls: string[];
	/** Fallback height before natural image dimensions load. */
	height?: number;
	/** Maximum container height for tall images (crops top/bottom around center). */
	maxHeight?: number;
	onMediaPress?: (index: number) => void;
	className?: string;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function PostMediaCarousel({
	mediaUrls,
	height = DEFAULT_FALLBACK_HEIGHT,
	maxHeight = DEFAULT_MAX_HEIGHT,
	onMediaPress,
	className,
}: PostMediaCarouselProps) {
	const [cardWidth, setCardWidth] = useState(0);
	const [aspectRatios, setAspectRatios] = useState<Record<string, number>>(
		{},
	);
	const [fallbackToOriginal, setFallbackToOriginal] = useState<
		Record<string, true>
	>({});
	const lastWidthChangeRef = useRef<{
		prev: number;
		curr: number;
		at: number;
	} | null>(null);
	const oscillationLockRef = useRef<{
		width: number;
		until: number;
	} | null>(null);

	if (!mediaUrls || mediaUrls.length === 0) {
		return null;
	}

	const resolveDisplayUri = (uri: string) => {
		if (fallbackToOriginal[uri]) {
			return getOriginalMediaUrl(uri);
		}
		return getFeedMediaUrl(uri);
	};

	const markFallback = (uri: string) => {
		const feedUri = getFeedMediaUrl(uri);
		const originalUri = getOriginalMediaUrl(uri);
		if (feedUri === originalUri) return;
		setFallbackToOriginal((prev) =>
			prev[uri] ? prev : { ...prev, [uri]: true },
		);
	};

	const handleImageLoad = (uri: string, event: ImageLoadEventData) => {
		const naturalW = event?.source?.width;
		const naturalH = event?.source?.height;
		if (!naturalW || !naturalH || naturalW <= 0 || naturalH <= 0) return;
		const ratio = naturalW / naturalH;
		rememberAspectRatio(uri, ratio);
		setAspectRatios((prev) =>
			prev[uri] === ratio ? prev : { ...prev, [uri]: ratio },
		);
	};

	const getKnownAspectRatio = (
		uri: string | undefined,
	): number | undefined => {
		if (!uri) return undefined;
		return aspectRatios[uri] ?? aspectRatioCache.get(uri);
	};

	const computeContainerHeight = (uri: string | undefined): number => {
		const ratio =
			getKnownAspectRatio(uri) ?? getKnownAspectRatio(mediaUrls[0]);
		if (!ratio || cardWidth <= 0) {
			return Math.min(maxHeight, Math.max(MIN_PREVIEW_HEIGHT, height));
		}
		const scaledHeight = Math.round(cardWidth / ratio);
		return Math.max(MIN_PREVIEW_HEIGHT, Math.min(maxHeight, scaledHeight));
	};

	const handleImagePress = (index: number) => {
		triggerHaptic();
		onMediaPress?.(index);
	};

	const handleLayout = (width: number) => {
		const rounded = Math.round(width);
		if (rounded <= 0 || Math.abs(rounded - cardWidth) <= 2) {
			return;
		}
		const now = Date.now();
		const lock = oscillationLockRef.current;
		if (lock && now < lock.until && Math.abs(rounded - lock.width) <= 24) {
			return;
		}
		const last = lastWidthChangeRef.current;
		if (
			cardWidth > 0 &&
			last &&
			Math.abs(last.prev - rounded) <= 2 &&
			now - last.at < 400
		) {
			const stabilized = Math.min(cardWidth, rounded);
			oscillationLockRef.current = {
				width: stabilized,
				until: now + 1000,
			};
			lastWidthChangeRef.current = null;
			if (stabilized !== cardWidth) {
				setCardWidth(stabilized);
			}
			return;
		}
		lastWidthChangeRef.current = {
			prev: cardWidth,
			curr: rounded,
			at: now,
		};
		setCardWidth(rounded);
	};

	if (mediaUrls.length === 1) {
		const singleUri = mediaUrls[0];
		const isVideo = isVideoUrl(singleUri);
		const displayUri = isVideo
			? getOriginalMediaUrl(singleUri)
			: resolveDisplayUri(singleUri);
		const resolvedHeight = isVideo
			? Math.min(
					maxHeight,
					Math.max(
						MIN_PREVIEW_HEIGHT,
						Math.round((cardWidth || 320) * (9 / 16)),
					),
				)
			: computeContainerHeight(singleUri);
		return (
			<View
				style={{ height: resolvedHeight }}
				className={`relative w-full overflow-hidden border-2 border-border bg-black ${className ?? ""}`}>
				<View
					onLayout={(e) => handleLayout(e.nativeEvent.layout.width)}
					className="size-full">
					<Pressable
						accessibilityRole="imagebutton"
						accessibilityLabel={
							isVideo ? "Play video" : "Inspect image"
						}
						onPress={() => handleImagePress(0)}
						className="size-full cursor-pointer active:opacity-95">
						{isVideo ? (
							<VideoThumbnail uri={displayUri} />
						) : (
							<ExpoImage
								source={{ uri: displayUri }}
								recyclingKey={displayUri}
								style={{ width: "100%", height: "100%" }}
								contentFit="cover"
								contentPosition="center"
								onLoad={(e) => handleImageLoad(singleUri, e)}
								onError={() => markFallback(singleUri)}
							/>
						)}
					</Pressable>
				</View>
			</View>
		);
	}

	const count = mediaUrls.length;
	const extraCount = count > 5 ? count - 5 : 0;

	const clampGridHeight = (desired: number, minFloor: number): number =>
		Math.min(maxHeight, Math.max(Math.min(minFloor, maxHeight), desired));

	const renderTile = (uri: string, index: number, tileExtraCount = 0) => {
		const isVideo = isVideoUrl(uri);
		const displayUri = isVideo
			? getOriginalMediaUrl(uri)
			: resolveDisplayUri(uri);
		return (
			<Pressable
				key={`${uri}-${index}`}
				accessibilityRole="imagebutton"
				accessibilityLabel={
					isVideo
						? tileExtraCount > 0
							? `Play video ${index + 1} of ${count} (+${tileExtraCount} more)`
							: `Play video ${index + 1} of ${count}`
						: tileExtraCount > 0
							? `Inspect image ${index + 1} of ${count} (+${tileExtraCount} more)`
							: `Inspect image ${index + 1} of ${count}`
				}
				onPress={() => handleImagePress(index)}
				className="relative flex-1 cursor-pointer overflow-hidden bg-black active:opacity-95">
				{isVideo ? (
					<VideoThumbnail uri={displayUri} compact={count >= 4} />
				) : (
					<ExpoImage
						source={{ uri: displayUri }}
						recyclingKey={displayUri}
						style={{ width: "100%", height: "100%" }}
						contentFit="cover"
						contentPosition="center"
						onError={() => markFallback(uri)}
					/>
				)}
				{tileExtraCount > 0 ? (
					<View className="pointer-events-none absolute inset-0 items-center justify-center bg-black/60">
						<Text className="font-display text-2xl tracking-wider text-white tabular-nums">
							{`+${tileExtraCount}`}
						</Text>
					</View>
				) : null}
			</Pressable>
		);
	};

	const renderGridContent = () => {
		if (count === 2) {
			const gridHeight = clampGridHeight(
				cardWidth > 0 ? Math.round(cardWidth * 0.62) : height,
				220,
			);
			return (
				<View
					style={{ height: gridHeight }}
					className="w-full flex-row gap-0.5">
					{renderTile(mediaUrls[0], 0)}
					{renderTile(mediaUrls[1], 1)}
				</View>
			);
		}

		if (count === 3) {
			const gridHeight = clampGridHeight(
				cardWidth > 0 ? Math.round(cardWidth * 0.88) : 320,
				280,
			);
			const topHeight = Math.round(gridHeight * 0.56);
			const bottomHeight = gridHeight - topHeight;
			return (
				<View style={{ height: gridHeight }} className="w-full gap-0.5">
					<View style={{ height: topHeight }} className="w-full">
						{renderTile(mediaUrls[0], 0)}
					</View>
					<View
						style={{ height: bottomHeight }}
						className="w-full flex-row gap-0.5">
						{renderTile(mediaUrls[1], 1)}
						{renderTile(mediaUrls[2], 2)}
					</View>
				</View>
			);
		}

		if (count === 4) {
			const gridHeight = clampGridHeight(
				cardWidth > 0 ? Math.round(cardWidth * 0.92) : 320,
				280,
			);
			const topHeight = Math.round(gridHeight / 2);
			const bottomHeight = gridHeight - topHeight;
			return (
				<View style={{ height: gridHeight }} className="w-full gap-0.5">
					<View
						style={{ height: topHeight }}
						className="w-full flex-row gap-0.5">
						{renderTile(mediaUrls[0], 0)}
						{renderTile(mediaUrls[1], 1)}
					</View>
					<View
						style={{ height: bottomHeight }}
						className="w-full flex-row gap-0.5">
						{renderTile(mediaUrls[2], 2)}
						{renderTile(mediaUrls[3], 3)}
					</View>
				</View>
			);
		}

		const gridHeight = clampGridHeight(
			cardWidth > 0 ? Math.round(cardWidth * 0.88) : 320,
			280,
		);
		const topHeight = Math.round(gridHeight * 0.55);
		const bottomHeight = gridHeight - topHeight;
		return (
			<View style={{ height: gridHeight }} className="w-full gap-0.5">
				<View
					style={{ height: topHeight }}
					className="w-full flex-row gap-0.5">
					{renderTile(mediaUrls[0], 0)}
					{renderTile(mediaUrls[1], 1)}
				</View>
				<View
					style={{ height: bottomHeight }}
					className="w-full flex-row gap-0.5">
					{renderTile(mediaUrls[2], 2)}
					{renderTile(mediaUrls[3], 3)}
					{renderTile(mediaUrls[4], 4, extraCount)}
				</View>
			</View>
		);
	};

	return (
		<View
			onLayout={(e) => handleLayout(e.nativeEvent.layout.width)}
			className={`w-full overflow-hidden border-2 border-border bg-border ${className ?? ""}`}>
			{renderGridContent()}
		</View>
	);
}
