import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowRight, LogIn, UserPlus } from "lucide-react-native";
import { useEffect } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NeoButton } from "@/components/ui";

const CELL_SIZE = 56;

const ACCENT_NODES = [
	{ col: 1, row: 2, color: "#ff2a00" },
	{ col: 4, row: 3, color: "#00ff66" },
	{ col: 2, row: 6, color: "#00e5ff" },
	{ col: 5, row: 7, color: "#ffe600" },
	{ col: 1, row: 9, color: "#00ff66" },
] as const;

function AnimatedGridBackground() {
	const { width, height } = useWindowDimensions();
	const reduceMotion = useReducedMotion();

	const drift = useSharedValue(0);
	const scanProgress = useSharedValue(0);
	const nodePulse = useSharedValue(0.35);

	useEffect(() => {
		if (reduceMotion) return;

		drift.value = withRepeat(
			withTiming(CELL_SIZE, {
				duration: 9000,
				easing: Easing.linear,
			}),
			-1,
			false,
		);

		scanProgress.value = withRepeat(
			withTiming(1, {
				duration: 6400,
				easing: Easing.inOut(Easing.ease),
			}),
			-1,
			false,
		);

		nodePulse.value = withRepeat(
			withSequence(
				withTiming(0.85, {
					duration: 2200,
					easing: Easing.inOut(Easing.ease),
				}),
				withTiming(0.25, {
					duration: 2200,
					easing: Easing.inOut(Easing.ease),
				}),
			),
			-1,
			false,
		);
	}, [reduceMotion, drift, scanProgress, nodePulse]);

	const gridCols = Math.ceil(width / CELL_SIZE) + 2;
	const gridRows = Math.ceil(height / CELL_SIZE) + 2;

	const gridStyle = useAnimatedStyle(() => ({
		transform: [{ translateX: -drift.value }, { translateY: -drift.value }],
	}));

	const scanlineStyle = useAnimatedStyle(() => ({
		transform: [{ translateY: scanProgress.value * (height + 120) - 60 }],
	}));

	const pulseStyle = useAnimatedStyle(() => ({
		opacity: nodePulse.value,
	}));

	return (
		<View
			pointerEvents="none"
			className="absolute inset-0 overflow-hidden"
			accessibilityElementsHidden>
			<Animated.View
				style={[
					{
						position: "absolute",
						top: 0,
						left: 0,
						width: gridCols * CELL_SIZE,
						height: gridRows * CELL_SIZE,
					},
					gridStyle,
				]}>
				{Array.from({ length: gridCols }).map((_, index) => (
					<View
						key={`col-${index}`}
						style={{
							position: "absolute",
							left: index * CELL_SIZE,
							top: 0,
							bottom: 0,
							width: 1,
							backgroundColor: "rgba(0, 0, 0, 0.09)",
						}}
					/>
				))}
				{Array.from({ length: gridRows }).map((_, index) => (
					<View
						key={`row-${index}`}
						style={{
							position: "absolute",
							top: index * CELL_SIZE,
							left: 0,
							right: 0,
							height: 1,
							backgroundColor: "rgba(0, 0, 0, 0.09)",
						}}
					/>
				))}
				{ACCENT_NODES.map((node) => (
					<Animated.View
						key={`${node.col}-${node.row}`}
						style={[
							{
								position: "absolute",
								left: node.col * CELL_SIZE - 4,
								top: node.row * CELL_SIZE - 4,
								width: 8,
								height: 8,
								backgroundColor: node.color,
								borderWidth: 1,
								borderColor: "#000000",
							},
							pulseStyle,
						]}
					/>
				))}
			</Animated.View>

			{!reduceMotion ? (
				<Animated.View
					style={[
						{
							position: "absolute",
							left: 0,
							right: 0,
							height: 2,
							backgroundColor: "rgba(255, 42, 0, 0.28)",
						},
						scanlineStyle,
					]}
				/>
			) : null}
		</View>
	);
}

export default function OnboardingScreen() {
	const insets = useSafeAreaInsets();

	return (
		<View className="flex-1 bg-background">
			<StatusBar style="dark" />
			<AnimatedGridBackground />
			<ScrollView
				contentContainerStyle={{
					flexGrow: 1,
					justifyContent: "space-between",
					paddingTop: insets.top + 24,
				}}
				showsVerticalScrollIndicator={false}>
				<View className="items-center pt-48">
					<Text className="text-center font-ndot-caps text-6xl tracking-tight text-foreground uppercase sm:text-7xl">
						IMPULSE<Text className="text-destructive">.</Text>
					</Text>

					<Text className="text-md mt-2 text-center font-display tracking-widest text-muted-foreground uppercase">
						THE ITE DEPARTMENT STUDENT NETWORK
					</Text>
				</View>

				<View
					className="w-full border-t-2 border-border bg-card p-6 shadow-neo-lg"
					style={{
						paddingBottom: Math.max(insets.bottom, 16) + 12,
					}}>
					<View className="w-full gap-3">
						<NeoButton
							variant="primary"
							size="lg"
							className="w-full"
							startContent={
								<UserPlus
									size={18}
									color="#faf9f5"
									strokeWidth={2.5}
								/>
							}
							endContent={
								<ArrowRight
									size={18}
									color="#faf9f5"
									strokeWidth={2.5}
								/>
							}
							onPress={() => router.push("/(auth)/sign-up")}>
							CREATE AN ACCOUNT
						</NeoButton>
						<NeoButton
							variant="outline"
							size="lg"
							className="w-full"
							startContent={
								<LogIn
									size={18}
									color="#000000"
									strokeWidth={2.2}
								/>
							}
							onPress={() => router.push("/(auth)/sign-in")}>
							SIGN IN
						</NeoButton>
					</View>
				</View>
			</ScrollView>
		</View>
	);
}
