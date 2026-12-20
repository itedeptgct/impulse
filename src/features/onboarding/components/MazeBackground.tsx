import * as Haptics from "expo-haptics";
import {
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { Platform, useWindowDimensions, View } from "react-native";
import Animated, {
	type SharedValue,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { useThemeColors } from "@/theme";

import {
	MAZE_STROKE_WIDTH,
	MAZE_TRAIL_LENGTH,
	MAZE_WALL_ALPHA,
	MazeEngine,
} from "../maze-engine";

const PACKED_STRIDE = 3;
const TOTAL_DOTS = 1 + MAZE_TRAIL_LENGTH;
const TRAIL_INDICES = Array.from({ length: MAZE_TRAIL_LENGTH }, (_, i) => i);

function createEmptyPacked(): number[] {
	return Array.from({ length: TOTAL_DOTS * PACKED_STRIDE }, () => 0);
}

function packFrameState(
	engine: MazeEngine,
	width: number,
	height: number,
): number[] {
	const frame = engine.getFrameState(width, height);
	const packed = createEmptyPacked();

	packed[0] = frame.headX;
	packed[1] = frame.headY;
	packed[2] = frame.headOpacity;

	for (let i = 0; i < frame.trail.length && i < MAZE_TRAIL_LENGTH; i++) {
		const dot = frame.trail[i]!;
		const offset = (i + 1) * PACKED_STRIDE;
		packed[offset] = dot.x;
		packed[offset + 1] = dot.y;
		packed[offset + 2] = dot.opacity;
	}

	return packed;
}

function triggerLightHaptic(): void {
	if (Platform.OS === "web") return;
	void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

interface MazeDotViewProps {
	packed: SharedValue<number[]>;
	slotIndex: number;
	radius: number;
	color: string;
}

function MazeDotView({ packed, slotIndex, radius, color }: MazeDotViewProps) {
	const diameter = radius * 2;
	const offset = slotIndex * PACKED_STRIDE;

	const animatedStyle = useAnimatedStyle(() => {
		const data = packed.value;
		const x = data[offset] ?? 0;
		const y = data[offset + 1] ?? 0;
		const opacity = data[offset + 2] ?? 0;

		return {
			opacity,
			transform: [{ translateX: x - radius }, { translateY: y - radius }],
		};
	}, [offset, radius]);

	return (
		<Animated.View
			style={[
				{
					position: "absolute",
					top: 0,
					left: 0,
					width: diameter,
					height: diameter,
					borderRadius: radius,
					backgroundColor: color,
				},
				animatedStyle,
			]}
		/>
	);
}

export interface MazeBackgroundHandle {
	/** Drops the single wanderer at screen coordinates `(x, y)`. */
	dropAt: (x: number, y: number) => void;
	/** Carves a fresh maze in place. */
	rebuild: () => void;
}

interface MazeBackgroundProps {
	/** Ink color used for walls, trail, and wanderer head. Defaults to the active theme foreground. */
	tint?: string;
}

export const MazeBackground = forwardRef<
	MazeBackgroundHandle,
	MazeBackgroundProps
>(function MazeBackground({ tint }, ref) {
	const colors = useThemeColors();
	const resolvedTint = tint ?? colors.foreground;
	const wallAlpha = colors.isDark ? 0.2 : MAZE_WALL_ALPHA;
	const { width, height } = useWindowDimensions();
	const reduceMotion = useReducedMotion();

	const engineRef = useRef<MazeEngine | null>(null);
	if (!engineRef.current) {
		engineRef.current = new MazeEngine();
	}

	const packed = useSharedValue<number[]>(createEmptyPacked());
	const [mazeVersion, setMazeVersion] = useState(0);

	const syncFrame = useCallback(() => {
		const engine = engineRef.current;
		if (!engine || width <= 0 || height <= 0) return;
		packed.value = packFrameState(engine, width, height);
	}, [height, packed, width]);

	useImperativeHandle(
		ref,
		() => ({
			dropAt(x: number, y: number) {
				const engine = engineRef.current;
				if (!engine || width <= 0 || height <= 0) return;
				engine.onTap(x, y, width, height);
				syncFrame();
				triggerLightHaptic();
			},
			rebuild() {
				const engine = engineRef.current;
				if (!engine || width <= 0 || height <= 0) return;
				engine.seed(width, height);
				engine.build();
				setMazeVersion(engine.version);
				if (reduceMotion) {
					engine.update(16, width, height);
					for (let i = 0; i < 6; i++) {
						engine.update(320, width, height);
					}
				}
				syncFrame();
				triggerLightHaptic();
			},
		}),
		[height, reduceMotion, syncFrame, width],
	);

	// Seed/rebuild when dimensions change and run the frame loop.
	useEffect(() => {
		const engine = engineRef.current;
		if (!engine || width <= 0 || height <= 0) return;

		if (engine.seed(width, height)) {
			setMazeVersion(engine.version);
		}

		if (reduceMotion) {
			if (!engine.travelling) {
				engine.update(16, width, height);
				for (let i = 0; i < 6; i++) {
					engine.update(320, width, height);
				}
			}
			syncFrame();
			return;
		}

		let rafId = 0;
		let lastTime = 0;

		const tick = (now: number) => {
			const dt = lastTime === 0 ? 16 : Math.min(now - lastTime, 64);
			lastTime = now;
			engine.update(dt, width, height);
			packed.value = packFrameState(engine, width, height);
			rafId = requestAnimationFrame(tick);
		};

		rafId = requestAnimationFrame(tick);

		return () => {
			cancelAnimationFrame(rafId);
		};
	}, [height, packed, reduceMotion, syncFrame, width]);

	const { wallsPath, headRadius, trailRadius } = useMemo(() => {
		const engine = engineRef.current;
		if (!engine || width <= 0 || height <= 0) {
			return { wallsPath: "", headRadius: 6, trailRadius: 5.5 };
		}
		engine.seed(width, height);
		const cellW = width / engine.cols;
		const cellH = height / engine.rows;
		const minDim = Math.min(cellW, cellH);

		return {
			wallsPath: engine.buildWallsPath(width, height),
			headRadius: minDim * 0.17,
			trailRadius: minDim * 0.16,
		};
		// mazeVersion intentionally invalidates the memoized SVG path on rebuild.
		// oxlint-disable-next-line react-hooks/exhaustive-deps
	}, [height, mazeVersion, width]);

	if (width <= 0 || height <= 0) {
		return null;
	}

	return (
		<View
			pointerEvents="none"
			className="absolute inset-0 overflow-hidden"
			accessibilityElementsHidden>
			<Svg width={width} height={height}>
				<Path
					d={wallsPath}
					stroke={resolvedTint}
					strokeOpacity={wallAlpha}
					strokeWidth={MAZE_STROKE_WIDTH}
					strokeLinecap="square"
					fill="none"
				/>
			</Svg>

			{TRAIL_INDICES.map((index) => (
				<MazeDotView
					key={`trail-${index}`}
					packed={packed}
					slotIndex={index + 1}
					radius={trailRadius}
					color={resolvedTint}
				/>
			))}

			<MazeDotView
				packed={packed}
				slotIndex={0}
				radius={headRadius}
				color={resolvedTint}
			/>
		</View>
	);
});
