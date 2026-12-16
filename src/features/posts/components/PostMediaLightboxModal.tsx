import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import {
	Check,
	ChevronLeft,
	ChevronRight,
	Download,
	X,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import {
	ActivityIndicator,
	Modal,
	Platform,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { downloadMedia } from "@/features/posts/utils/downloadMedia";
import {
	getFeedMediaUrl,
	getOriginalMediaUrl,
	shouldRenderCarouselSlide,
} from "@/features/posts/utils/media-variants";
import { useResponsiveLayout } from "@/lib/responsive";
import { toast } from "@/lib/toast";

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export interface PostMediaLightboxModalProps {
	visible: boolean;
	mediaUrls: string[];
	initialIndex?: number;
	onClose: () => void;
	inlineOverlay?: boolean;
}

export function PostMediaLightboxModal({
	visible,
	mediaUrls,
	initialIndex = 0,
	onClose,
	inlineOverlay = false,
}: PostMediaLightboxModalProps) {
	const { isWideViewport } = useResponsiveLayout();
	const [activeIndex, setActiveIndex] = useState(initialIndex);
	const [viewportWidth, setViewportWidth] = useState(0);
	const [isDownloading, setIsDownloading] = useState(false);
	const [downloadSuccess, setDownloadSuccess] = useState(false);
	const [thumbFallback, setThumbFallback] = useState<Record<string, true>>(
		{},
	);
	const scrollRef = useRef<ScrollView>(null);

	const safeMediaUrls = mediaUrls ?? [];
	const hasMultiple = safeMediaUrls.length > 1;

	const handleDownload = async () => {
		const currentUrl = safeMediaUrls[safeIndex];
		if (!currentUrl || isDownloading) return;
		setIsDownloading(true);
		setDownloadSuccess(false);
		try {
			const res = await downloadMedia(getOriginalMediaUrl(currentUrl));
			if (res.success) {
				setDownloadSuccess(true);
				if (Platform.OS === "android") {
					toast.success("Saved to Pictures/Impulse");
				} else if (Platform.OS === "ios") {
					toast.success("Saved to Impulse album");
				} else {
					toast.success("Download started");
				}
				setTimeout(() => {
					setDownloadSuccess(false);
				}, 2500);
			} else {
				toast.error(res.error || "Failed to save media.");
			}
		} finally {
			setIsDownloading(false);
		}
	};

	useEffect(() => {
		if (!visible) return;
		const clamped = Math.max(
			0,
			Math.min(initialIndex, Math.max(0, safeMediaUrls.length - 1)),
		);
		queueMicrotask(() => {
			setActiveIndex(clamped);
		});
		if (viewportWidth > 0) {
			queueMicrotask(() => {
				scrollRef.current?.scrollTo({
					x: clamped * viewportWidth,
					animated: false,
				});
			});
		}
	}, [visible, initialIndex, safeMediaUrls.length, viewportWidth]);

	const safeIndex = Math.max(
		0,
		Math.min(activeIndex, Math.max(0, safeMediaUrls.length - 1)),
	);

	useEffect(() => {
		if (
			!visible ||
			Platform.OS !== "web" ||
			typeof window === "undefined"
		) {
			return;
		}
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				onClose();
			} else if (event.key === "ArrowLeft" && hasMultiple) {
				const prev = Math.max(0, safeIndex - 1);
				setActiveIndex(prev);
				if (viewportWidth > 0) {
					scrollRef.current?.scrollTo({
						x: prev * viewportWidth,
						animated: true,
					});
				}
			} else if (event.key === "ArrowRight" && hasMultiple) {
				const next = Math.min(safeMediaUrls.length - 1, safeIndex + 1);
				setActiveIndex(next);
				if (viewportWidth > 0) {
					scrollRef.current?.scrollTo({
						x: next * viewportWidth,
						animated: true,
					});
				}
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
		};
	}, [
		visible,
		hasMultiple,
		safeIndex,
		safeMediaUrls.length,
		viewportWidth,
		onClose,
	]);

	if (!visible || safeMediaUrls.length === 0) return null;

	const handleMomentumScrollEnd = (
		e: NativeSyntheticEvent<NativeScrollEvent>,
	) => {
		if (viewportWidth > 0) {
			const offset = e.nativeEvent.contentOffset.x;
			const nextIdx = Math.max(
				0,
				Math.min(
					Math.round(offset / viewportWidth),
					safeMediaUrls.length - 1,
				),
			);
			setActiveIndex(nextIdx);
		}
	};

	const handleSelectThumbnail = (index: number) => {
		setActiveIndex(index);
		if (viewportWidth > 0) {
			scrollRef.current?.scrollTo({
				x: index * viewportWidth,
				animated: true,
			});
		}
	};

	const content = (
		<SafeAreaView
			style={{ backgroundColor: "#050505", flex: 1 }}
			className="flex-1 bg-[#050505]"
			edges={["top", "bottom"]}>
			{/* Dark Minimal Top HUD */}
			<View className="border-b border-white/15 bg-black/90 px-4 py-3">
				<View className="w-full max-w-5xl flex-row items-center justify-between self-center">
					<View className="flex-row items-center gap-2">
						<View className="size-2 bg-neo-green" />
						<Text className="font-ndot-caps text-xs tracking-widest text-white uppercase tabular-nums">
							{hasMultiple
								? `${String(safeIndex + 1).padStart(2, "0")} / ${String(safeMediaUrls.length).padStart(2, "0")}`
								: "MEDIA VIEW"}
						</Text>
					</View>

					<View className="flex-row items-center gap-2">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={
								downloadSuccess ? "Media saved" : "Save media"
							}
							hitSlop={8}
							disabled={isDownloading}
							onPress={() => {
								triggerHaptic();
								void handleDownload();
							}}
							className={`size-9 cursor-pointer items-center justify-center border active:opacity-80 ${
								downloadSuccess
									? "border-neo-green bg-neo-green"
									: "border-white/30 bg-white/10 hover:bg-white/20"
							}`}>
							{isDownloading ? (
								<ActivityIndicator
									size="small"
									color="#ffffff"
								/>
							) : downloadSuccess ? (
								<Check
									size={16}
									color="#000000"
									strokeWidth={2.8}
								/>
							) : (
								<Download
									size={16}
									color="#ffffff"
									strokeWidth={2.3}
								/>
							)}
						</Pressable>

						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Close maximized media"
							hitSlop={8}
							onPress={() => {
								triggerHaptic();
								onClose();
							}}
							className="size-9 cursor-pointer items-center justify-center border border-white/30 bg-white/10 hover:bg-white/20 active:bg-white/20">
							<X size={16} color="#ffffff" strokeWidth={2.5} />
						</Pressable>
					</View>
				</View>
			</View>

			{/* Full-Bleed Media Stage */}
			<View
				className="relative flex-1 bg-[#050505]"
				onLayout={(e) => {
					const w = Math.round(e.nativeEvent.layout.width);
					if (w > 0 && w !== viewportWidth) {
						setViewportWidth(w);
					}
				}}>
				{viewportWidth > 0 && (
					<ScrollView
						ref={scrollRef}
						horizontal
						pagingEnabled
						showsHorizontalScrollIndicator={false}
						onMomentumScrollEnd={handleMomentumScrollEnd}
						scrollEventThrottle={16}
						className="flex-1">
						{safeMediaUrls.map((uri, idx) => {
							const shouldLoadOriginal =
								shouldRenderCarouselSlide(idx, safeIndex, 1);
							const originalUri = getOriginalMediaUrl(uri);
							return (
								<View
									key={`${uri}-${idx}`}
									style={{ width: viewportWidth }}
									className={`h-full items-center justify-center ${
										isWideViewport
											? hasMultiple
												? "px-16 py-6"
												: "px-8 py-6"
											: ""
									}`}>
									<Pressable
										accessibilityLabel="Dismiss maximized media"
										onPress={onClose}
										className="absolute inset-0 cursor-pointer"
									/>
									{shouldLoadOriginal && (
										<ExpoImage
											source={{ uri: originalUri }}
											style={{
												width: "100%",
												height: "100%",
											}}
											contentFit="contain"
										/>
									)}
								</View>
							);
						})}
					</ScrollView>
				)}

				{isWideViewport && hasMultiple && safeIndex > 0 && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Previous image"
						onPress={() => {
							triggerHaptic();
							handleSelectThumbnail(safeIndex - 1);
						}}
						className="absolute top-1/2 left-3 -mt-5 size-10 cursor-pointer items-center justify-center border border-white/25 bg-black/70 hover:bg-white/20 active:bg-white/20">
						<ChevronLeft
							size={18}
							color="#ffffff"
							strokeWidth={2.5}
						/>
					</Pressable>
				)}

				{isWideViewport &&
					hasMultiple &&
					safeIndex < safeMediaUrls.length - 1 && (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Next image"
							onPress={() => {
								triggerHaptic();
								handleSelectThumbnail(safeIndex + 1);
							}}
							className="absolute top-1/2 right-3 -mt-5 size-10 cursor-pointer items-center justify-center border border-white/25 bg-black/70 hover:bg-white/20 active:bg-white/20">
							<ChevronRight
								size={18}
								color="#ffffff"
								strokeWidth={2.5}
							/>
						</Pressable>
					)}
			</View>

			{/* Dark Filmstrip Thumbnail Bar */}
			{hasMultiple && (
				<View className="border-t border-white/15 bg-black/95 px-4 py-3">
					<ScrollView
						horizontal
						showsHorizontalScrollIndicator={false}
						contentContainerStyle={{
							gap: 8,
							flexGrow: 1,
							justifyContent: "center",
						}}>
						{safeMediaUrls.map((uri, idx) => {
							const isSelected = idx === safeIndex;
							const thumbUri = thumbFallback[uri]
								? getOriginalMediaUrl(uri)
								: getFeedMediaUrl(uri);
							return (
								<Pressable
									key={`${uri}-${idx}`}
									accessibilityRole="button"
									accessibilityLabel={`View media ${idx + 1}`}
									onPress={() => {
										triggerHaptic();
										handleSelectThumbnail(idx);
									}}
									style={{ width: 52, height: 52 }}
									className={`cursor-pointer overflow-hidden border-2 bg-black ${
										isSelected
											? "border-neo-green"
											: "border-white/20 opacity-45 hover:opacity-85"
									}`}>
									<ExpoImage
										source={{ uri: thumbUri }}
										style={{
											width: "100%",
											height: "100%",
										}}
										contentFit="cover"
										onError={() => {
											if (
												getFeedMediaUrl(uri) !==
												getOriginalMediaUrl(uri)
											) {
												setThumbFallback((prev) =>
													prev[uri]
														? prev
														: {
																...prev,
																[uri]: true,
															},
												);
											}
										}}
									/>
								</Pressable>
							);
						})}
					</ScrollView>
				</View>
			)}
		</SafeAreaView>
	);

	if (inlineOverlay) {
		return (
			<View
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
					zIndex: 50,
				}}>
				{content}
			</View>
		);
	}

	return (
		<Modal
			visible={visible}
			transparent
			animationType="fade"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={onClose}>
			<SafeAreaProvider>{content}</SafeAreaProvider>
		</Modal>
	);
}
