import { Image as ExpoImage } from "expo-image";
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";

export const MIN_MEDIA_ZOOM = 1;
export const MAX_MEDIA_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;

export interface ZoomableMediaSlideProps {
	uri: string;
	width: number;
	height: number;
	zoomLevel: number;
	onZoomChange: (nextZoom: number) => void;
}

function clampWorklet(value: number, min: number, max: number): number {
	"worklet";
	return Math.min(Math.max(value, min), max);
}

/**
 * Interactive media slide supporting pinch-to-zoom, double-tap zoom toggle,
 * pan while zoomed, and external zoom synchronization (HUD buttons / wheel / keys).
 */
export function ZoomableMediaSlide({
	uri,
	width,
	height,
	zoomLevel,
	onZoomChange,
}: ZoomableMediaSlideProps) {
	const scale = useSharedValue(zoomLevel);
	const savedScale = useSharedValue(zoomLevel);
	const translateX = useSharedValue(0);
	const translateY = useSharedValue(0);
	const savedTranslateX = useSharedValue(0);
	const savedTranslateY = useSharedValue(0);

	const isZoomed = zoomLevel > 1.01;

	useEffect(() => {
		const clamped = Math.min(
			Math.max(zoomLevel, MIN_MEDIA_ZOOM),
			MAX_MEDIA_ZOOM,
		);
		if (Math.abs(savedScale.value - clamped) < 0.01) {
			return;
		}
		savedScale.set(clamped);
		scale.set(withTiming(clamped, { duration: 180 }));
		if (clamped <= 1.01) {
			savedTranslateX.set(0);
			savedTranslateY.set(0);
			translateX.set(withTiming(0, { duration: 180 }));
			translateY.set(withTiming(0, { duration: 180 }));
		} else if (width > 0 && height > 0) {
			const maxX = ((clamped - 1) * width) / 2;
			const maxY = ((clamped - 1) * height) / 2;
			const clampedX = Math.min(Math.max(translateX.value, -maxX), maxX);
			const clampedY = Math.min(Math.max(translateY.value, -maxY), maxY);
			savedTranslateX.set(clampedX);
			savedTranslateY.set(clampedY);
			translateX.set(withTiming(clampedX, { duration: 180 }));
			translateY.set(withTiming(clampedY, { duration: 180 }));
		}
	}, [
		zoomLevel,
		width,
		height,
		scale,
		savedScale,
		translateX,
		translateY,
		savedTranslateX,
		savedTranslateY,
	]);

	const composedGesture = useMemo(() => {
		const pinchGesture = Gesture.Pinch()
			.onUpdate((event) => {
				"worklet";
				const next = clampWorklet(
					savedScale.value * event.scale,
					MIN_MEDIA_ZOOM,
					MAX_MEDIA_ZOOM,
				);
				scale.set(next);
			})
			.onEnd(() => {
				"worklet";
				if (scale.value < 1.05) {
					scale.set(withTiming(MIN_MEDIA_ZOOM, { duration: 180 }));
					savedScale.set(MIN_MEDIA_ZOOM);
					translateX.set(withTiming(0, { duration: 180 }));
					translateY.set(withTiming(0, { duration: 180 }));
					savedTranslateX.set(0);
					savedTranslateY.set(0);
					runOnJS(onZoomChange)(MIN_MEDIA_ZOOM);
					return;
				}
				const clamped = clampWorklet(
					scale.value,
					MIN_MEDIA_ZOOM,
					MAX_MEDIA_ZOOM,
				);
				savedScale.set(clamped);
				if (width > 0 && height > 0) {
					const maxX = ((clamped - 1) * width) / 2;
					const maxY = ((clamped - 1) * height) / 2;
					const clampedX = clampWorklet(
						translateX.value,
						-maxX,
						maxX,
					);
					const clampedY = clampWorklet(
						translateY.value,
						-maxY,
						maxY,
					);
					translateX.set(withTiming(clampedX, { duration: 140 }));
					translateY.set(withTiming(clampedY, { duration: 140 }));
					savedTranslateX.set(clampedX);
					savedTranslateY.set(clampedY);
				}
				runOnJS(onZoomChange)(Number(clamped.toFixed(2)));
			});

		const panGesture = Gesture.Pan()
			.enabled(isZoomed)
			.averageTouches(true)
			.onUpdate((event) => {
				"worklet";
				const currentScale = scale.value;
				if (currentScale <= 1.01 || width <= 0 || height <= 0) return;
				const maxX = ((currentScale - 1) * width) / 2;
				const maxY = ((currentScale - 1) * height) / 2;
				translateX.set(
					clampWorklet(
						savedTranslateX.value + event.translationX,
						-maxX,
						maxX,
					),
				);
				translateY.set(
					clampWorklet(
						savedTranslateY.value + event.translationY,
						-maxY,
						maxY,
					),
				);
			})
			.onEnd(() => {
				"worklet";
				savedTranslateX.set(translateX.value);
				savedTranslateY.set(translateY.value);
			});

		const doubleTapGesture = Gesture.Tap()
			.numberOfTaps(2)
			.onEnd((event) => {
				"worklet";
				if (savedScale.value > 1.05) {
					scale.set(withTiming(MIN_MEDIA_ZOOM, { duration: 200 }));
					savedScale.set(MIN_MEDIA_ZOOM);
					translateX.set(withTiming(0, { duration: 200 }));
					translateY.set(withTiming(0, { duration: 200 }));
					savedTranslateX.set(0);
					savedTranslateY.set(0);
					runOnJS(onZoomChange)(MIN_MEDIA_ZOOM);
				} else {
					const targetScale = DOUBLE_TAP_ZOOM;
					let nextX = 0;
					let nextY = 0;
					if (width > 0 && height > 0) {
						const maxX = ((targetScale - 1) * width) / 2;
						const maxY = ((targetScale - 1) * height) / 2;
						const focalOffsetX =
							(width / 2 - event.x) * (targetScale - 1);
						const focalOffsetY =
							(height / 2 - event.y) * (targetScale - 1);
						nextX = clampWorklet(focalOffsetX, -maxX, maxX);
						nextY = clampWorklet(focalOffsetY, -maxY, maxY);
					}
					scale.set(withTiming(targetScale, { duration: 200 }));
					savedScale.set(targetScale);
					translateX.set(withTiming(nextX, { duration: 200 }));
					translateY.set(withTiming(nextY, { duration: 200 }));
					savedTranslateX.set(nextX);
					savedTranslateY.set(nextY);
					runOnJS(onZoomChange)(targetScale);
				}
			});

		return Gesture.Simultaneous(doubleTapGesture, pinchGesture, panGesture);
	}, [
		isZoomed,
		width,
		height,
		onZoomChange,
		scale,
		savedScale,
		translateX,
		translateY,
		savedTranslateX,
		savedTranslateY,
	]);

	const animatedStyle = useAnimatedStyle(() => ({
		transform: [
			{ translateX: translateX.value },
			{ translateY: translateY.value },
			{ scale: scale.value },
		],
	}));

	return (
		<View className="h-full w-full items-center justify-center overflow-hidden">
			<GestureDetector gesture={composedGesture}>
				<Animated.View
					style={[{ width: "100%", height: "100%" }, animatedStyle]}>
					<ExpoImage
						source={{ uri }}
						style={{ width: "100%", height: "100%" }}
						contentFit="contain"
					/>
				</Animated.View>
			</GestureDetector>
		</View>
	);
}
