import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowRight, LogIn, UserPlus } from "lucide-react-native";
import { useCallback, useMemo, useRef } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NeoButton } from "@/components/ui";
import {
	MazeBackground,
	type MazeBackgroundHandle,
} from "@/features/onboarding/components/MazeBackground";
import { MAZE_SWIPE_REBUILD_RATIO } from "@/features/onboarding/maze-engine";
import { LAYOUT_WIDTHS, useResponsiveLayout } from "@/lib/responsive";

export default function OnboardingScreen() {
	const insets = useSafeAreaInsets();
	const { width } = useWindowDimensions();
	const { showDesktopNav } = useResponsiveLayout();
	const mazeRef = useRef<MazeBackgroundHandle>(null);
	const dragAnchorRef = useRef(0);

	const handleMazeTap = useCallback((x: number, y: number) => {
		mazeRef.current?.dropAt(x, y);
	}, []);

	const handlePanBegin = useCallback(() => {
		dragAnchorRef.current = 0;
	}, []);

	const handlePanUpdate = useCallback(
		(translationX: number) => {
			if (width <= 0) return;
			const threshold = width * MAZE_SWIPE_REBUILD_RATIO;
			if (Math.abs(translationX - dragAnchorRef.current) >= threshold) {
				dragAnchorRef.current = translationX;
				mazeRef.current?.rebuild();
			}
		},
		[width],
	);

	const mazeGesture = useMemo(() => {
		const tap = Gesture.Tap()
			.runOnJS(true)
			.onEnd((event, success) => {
				if (!success) return;
				handleMazeTap(event.absoluteX, event.absoluteY);
			});

		const pan = Gesture.Pan()
			.runOnJS(true)
			.activeOffsetX([-20, 20])
			.failOffsetY([-15, 15])
			.onBegin(handlePanBegin)
			.onUpdate((event) => {
				handlePanUpdate(event.translationX);
			});

		return Gesture.Race(pan, tap);
	}, [handleMazeTap, handlePanBegin, handlePanUpdate]);

	return (
		<View className="flex-1 bg-background">
			<StatusBar style="dark" />
			<MazeBackground ref={mazeRef} />
			<ScrollView
				contentContainerStyle={{
					flexGrow: 1,
					justifyContent: "space-between",
					paddingTop: insets.top + 24,
				}}
				showsVerticalScrollIndicator={false}>
				<GestureDetector gesture={mazeGesture}>
					<View
						className={`flex-1 items-center px-6 ${
							showDesktopNav ? "justify-center py-12" : "pt-48"
						}`}>
						<Text className="text-center font-ndot-caps text-6xl tracking-tight text-foreground uppercase sm:text-7xl">
							IMPULSE<Text className="text-destructive">.</Text>
						</Text>

						<Text className="mt-2 text-center font-display text-base tracking-widest text-muted-foreground uppercase">
							THE ITE DEPARTMENT STUDENT NETWORK
						</Text>
					</View>
				</GestureDetector>

				<View
					className={
						showDesktopNav
							? "mb-12 w-full self-center px-5"
							: "w-full"
					}
					style={
						showDesktopNav
							? { maxWidth: LAYOUT_WIDTHS.authCard }
							: undefined
					}>
					<View
						className={`w-full border-border bg-card p-6 shadow-neo-lg ${
							showDesktopNav ? "border-2" : "border-t-2"
						}`}
						style={{
							paddingBottom: showDesktopNav
								? 24
								: Math.max(insets.bottom, 16) + 12,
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
				</View>
			</ScrollView>
		</View>
	);
}
