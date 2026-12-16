import * as Haptics from "expo-haptics";
import { Image as ExpoImage, type ImageLoadEventData } from "expo-image";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";

import {
	getFeedMediaUrl,
	getOriginalMediaUrl,
	shouldRenderCarouselSlide,
} from "@/features/posts/utils/media-variants";
import { useResponsiveLayout } from "@/lib/responsive";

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
	const { isWideViewport } = useResponsiveLayout();
	const [cardWidth, setCardWidth] = useState(0);
	const [aspectRatios, setAspectRatios] = useState<Record<string, number>>(
		{},
	);
	const [slideState, setSlideState] = useState<{
		mediaKey: string;
		index: number;
	}>({ mediaKey: "", index: 0 });
	const [fallbackToOriginal, setFallbackToOriginal] = useState<
		Record<string, true>
	>({});
	const scrollRef = useRef<ScrollView>(null);
	const lastWidthChangeRef = useRef<{
		prev: number;
		curr: number;
		at: number;
	} | null>(null);
	const oscillationLockRef = useRef<{
		width: number;
		until: number;
	} | null>(null);

	const mediaKey = mediaUrls?.join("|") ?? "";
	const activeIndex = slideState.mediaKey === mediaKey ? slideState.index : 0;

	useEffect(() => {
		scrollRef.current?.scrollTo({ x: 0, animated: false });
	}, [mediaKey]);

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

	const computeLockedHeight = (): number => {
		const loadedRatios = mediaUrls
			.map((uri) => getKnownAspectRatio(uri))
			.filter(
				(ratio): ratio is number => ratio !== undefined && ratio > 0,
			);
		if (loadedRatios.length === 0 || cardWidth <= 0) {
			return Math.min(maxHeight, Math.max(MIN_PREVIEW_HEIGHT, height));
		}
		// The tallest image has the smallest width/height ratio. Lock the
		// carousel container to it so swiping between slides never resizes
		// the post card; the height only grows when a taller image loads.
		const tallestRatio = Math.min(...loadedRatios);
		const scaledHeight = Math.round(cardWidth / tallestRatio);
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
		const displayUri = resolveDisplayUri(singleUri);
		const resolvedHeight = computeContainerHeight(singleUri);
		return (
			<View
				style={{ height: resolvedHeight }}
				className={`relative w-full overflow-hidden border-2 border-border bg-black ${className ?? ""}`}>
				<View
					onLayout={(e) => handleLayout(e.nativeEvent.layout.width)}
					className="size-full">
					<Pressable
						accessibilityRole="imagebutton"
						accessibilityLabel="Inspect image"
						onPress={() => handleImagePress(0)}
						className="size-full cursor-pointer active:opacity-95">
						<ExpoImage
							source={{ uri: displayUri }}
							recyclingKey={displayUri}
							style={{ width: "100%", height: "100%" }}
							contentFit="cover"
							contentPosition="center"
							onLoad={(e) => handleImageLoad(singleUri, e)}
							onError={() => markFallback(singleUri)}
						/>
					</Pressable>
				</View>
			</View>
		);
	}

	const syncActiveIndexFromOffset = (offsetX: number) => {
		if (cardWidth <= 0) return;
		const nextIdx = Math.max(
			0,
			Math.min(Math.round(offsetX / cardWidth), mediaUrls.length - 1),
		);
		setSlideState((prev) =>
			prev.mediaKey === mediaKey && prev.index === nextIdx
				? prev
				: { mediaKey, index: nextIdx },
		);
	};

	const scrollToSlide = (targetIndex: number) => {
		if (cardWidth <= 0) return;
		const clamped = Math.max(
			0,
			Math.min(targetIndex, mediaUrls.length - 1),
		);
		scrollRef.current?.scrollTo({
			x: clamped * cardWidth,
			animated: true,
		});
		setSlideState({ mediaKey, index: clamped });
	};

	const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
		syncActiveIndexFromOffset(e.nativeEvent.contentOffset.x);
	};

	const handleMomentumScrollEnd = (
		e: NativeSyntheticEvent<NativeScrollEvent>,
	) => {
		syncActiveIndexFromOffset(e.nativeEvent.contentOffset.x);
	};

	const resolvedHeight = computeLockedHeight();

	return (
		<View
			style={{ height: resolvedHeight }}
			className={`relative w-full overflow-hidden border-2 border-border bg-black ${className ?? ""}`}>
			<View
				onLayout={(e) => handleLayout(e.nativeEvent.layout.width)}
				className="size-full">
				{cardWidth > 0 && (
					<ScrollView
						ref={scrollRef}
						horizontal
						pagingEnabled
						nestedScrollEnabled
						showsHorizontalScrollIndicator={false}
						onScroll={handleScroll}
						onMomentumScrollEnd={handleMomentumScrollEnd}
						scrollEventThrottle={64}
						style={{ width: cardWidth, height: "100%" }}>
						{mediaUrls.map((uri, index) => {
							const shouldLoad = shouldRenderCarouselSlide(
								index,
								activeIndex,
								1,
							);
							const displayUri = shouldLoad
								? resolveDisplayUri(uri)
								: null;

							return (
								<Pressable
									key={`${uri}-${index}`}
									accessibilityRole="imagebutton"
									accessibilityLabel={`Inspect image ${index + 1} of ${mediaUrls.length}`}
									onPress={() => handleImagePress(index)}
									style={{ width: cardWidth, height: "100%" }}
									className="cursor-pointer active:opacity-95">
									{displayUri ? (
										<ExpoImage
											source={{ uri: displayUri }}
											recyclingKey={displayUri}
											style={{
												width: "100%",
												height: "100%",
											}}
											contentFit="cover"
											contentPosition="center"
											onLoad={(e) =>
												handleImageLoad(uri, e)
											}
											onError={() => markFallback(uri)}
										/>
									) : (
										<View className="size-full bg-black" />
									)}
								</Pressable>
							);
						})}
					</ScrollView>
				)}
			</View>

			{Platform.OS === "web" && isWideViewport && activeIndex > 0 ? (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Previous image"
					onPress={(e) => {
						e.stopPropagation();
						scrollToSlide(activeIndex - 1);
					}}
					className="absolute top-1/2 left-2.5 -mt-4 size-8 cursor-pointer items-center justify-center border border-white/40 bg-black/80 hover:bg-black">
					<ChevronLeft size={16} color="#faf9f5" strokeWidth={2.5} />
				</Pressable>
			) : null}

			{Platform.OS === "web" &&
			isWideViewport &&
			activeIndex < mediaUrls.length - 1 ? (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Next image"
					onPress={(e) => {
						e.stopPropagation();
						scrollToSlide(activeIndex + 1);
					}}
					className="absolute top-1/2 right-2.5 -mt-4 size-8 cursor-pointer items-center justify-center border border-white/40 bg-black/80 hover:bg-black">
					<ChevronRight size={16} color="#faf9f5" strokeWidth={2.5} />
				</Pressable>
			) : null}

			{/* Indicator Badge */}
			<View className="pointer-events-none absolute right-2.5 bottom-2.5 border border-white/40 bg-black/80 px-2 py-0.5">
				<Text className="font-mono text-2xs tracking-widest text-white uppercase tabular-nums">
					{`${activeIndex + 1} of ${mediaUrls.length}`}
				</Text>
			</View>

			{/* Paging Dots Indicator */}
			<View className="pointer-events-none absolute bottom-2.5 left-2.5 flex-row items-center gap-1 border border-white/40 bg-black/80 p-1">
				{mediaUrls.map((_, idx) => (
					<View
						key={idx}
						className={`h-1.5 ${
							idx === activeIndex
								? "w-4 bg-neo-green"
								: "w-1.5 bg-white/50"
						}`}
					/>
				))}
			</View>
		</View>
	);
}
