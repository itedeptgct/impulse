import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { useEffect, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";

import {
	getFeedMediaUrl,
	getOriginalMediaUrl,
	shouldRenderCarouselSlide,
} from "@/features/posts/utils/media-variants";

export interface PostMediaCarouselProps {
	mediaUrls: string[];
	height?: number;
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
	height = 215,
	onMediaPress,
	className,
}: PostMediaCarouselProps) {
	const [cardWidth, setCardWidth] = useState(0);
	const [slideState, setSlideState] = useState<{
		mediaKey: string;
		index: number;
	}>({ mediaKey: "", index: 0 });
	const [fallbackToOriginal, setFallbackToOriginal] = useState<
		Record<string, true>
	>({});
	const scrollRef = useRef<ScrollView>(null);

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

	const handleImagePress = (index: number) => {
		triggerHaptic();
		onMediaPress?.(index);
	};

	if (mediaUrls.length === 1) {
		const singleUri = mediaUrls[0];
		const displayUri = resolveDisplayUri(singleUri);
		return (
			<View
				style={{ height }}
				className={`relative overflow-hidden border-2 border-border bg-primary ${className ?? ""}`}>
				<Pressable
					accessibilityRole="imagebutton"
					accessibilityLabel="Inspect render asset"
					onPress={() => handleImagePress(0)}
					className="size-full active:opacity-95">
					<ExpoImage
						source={{ uri: displayUri }}
						recyclingKey={displayUri}
						style={{ width: "100%", height: "100%" }}
						contentFit="cover"
						onError={() => markFallback(singleUri)}
					/>
				</Pressable>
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

	const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
		syncActiveIndexFromOffset(e.nativeEvent.contentOffset.x);
	};

	const handleMomentumScrollEnd = (
		e: NativeSyntheticEvent<NativeScrollEvent>,
	) => {
		syncActiveIndexFromOffset(e.nativeEvent.contentOffset.x);
	};

	return (
		<View
			onLayout={(e) => {
				const w = Math.round(e.nativeEvent.layout.width);
				if (w > 0 && w !== cardWidth) {
					setCardWidth(w);
				}
			}}
			style={{ height }}
			className={`relative overflow-hidden border-2 border-border bg-primary ${className ?? ""}`}>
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
								accessibilityLabel={`Inspect asset ${index + 1} of ${mediaUrls.length}`}
								onPress={() => handleImagePress(index)}
								style={{ width: cardWidth, height: "100%" }}
								className="active:opacity-95">
								{displayUri ? (
									<ExpoImage
										source={{ uri: displayUri }}
										recyclingKey={displayUri}
										style={{
											width: "100%",
											height: "100%",
										}}
										contentFit="cover"
										onError={() => markFallback(uri)}
									/>
								) : (
									<View className="size-full bg-primary" />
								)}
							</Pressable>
						);
					})}
				</ScrollView>
			)}

			{/* Indicator Badge */}
			<View className="pointer-events-none absolute right-2.5 bottom-2.5 border border-white/40 bg-primary/90 px-2 py-0.5">
				<Text className="font-mono text-2xs tracking-widest text-primary-foreground uppercase tabular-nums">
					{`${activeIndex + 1} of ${mediaUrls.length}`}
				</Text>
			</View>

			{/* Paging Dots Indicator */}
			<View className="pointer-events-none absolute bottom-2.5 left-2.5 flex-row items-center gap-1 border border-white/40 bg-primary/90 p-1">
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
