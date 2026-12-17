import { router } from "expo-router";
import { ArrowRight, LogIn, UserPlus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ImpulseWordmark, NeoButton } from "@/components/ui";
import {
	MazeBackground,
	type MazeBackgroundHandle,
} from "@/features/onboarding/components/MazeBackground";
import { MAZE_SWIPE_REBUILD_RATIO } from "@/features/onboarding/maze-engine";
import { LAYOUT_WIDTHS, useResponsiveLayout } from "@/lib/responsive";
import { ThemedStatusBar, useThemeColors } from "@/theme";

function createMazeGesture(
	mazeHandle: MazeBackgroundHandle | null,
	width: number,
) {
	let dragAnchor = 0;

	const tap = Gesture.Tap()
		.runOnJS(true)
		.onEnd((event, success) => {
			if (!success) return;
			mazeHandle?.dropAt(event.absoluteX, event.absoluteY);
		});

	const pan = Gesture.Pan()
		.runOnJS(true)
		.activeOffsetX([-20, 20])
		.failOffsetY([-15, 15])
		.onBegin(() => {
			dragAnchor = 0;
		})
		.onUpdate((event) => {
			if (width <= 0) return;
			const threshold = width * MAZE_SWIPE_REBUILD_RATIO;
			if (Math.abs(event.translationX - dragAnchor) >= threshold) {
				dragAnchor = event.translationX;
				mazeHandle?.rebuild();
			}
		});

	return Gesture.Race(pan, tap);
}

export default function OnboardingScreen() {
	const colors = useThemeColors();
	const insets = useSafeAreaInsets();
	const { width } = useWindowDimensions();
	const { showDesktopNav } = useResponsiveLayout();
	const [mazeHandle, setMazeHandle] = useState<MazeBackgroundHandle | null>(
		null,
	);

	const mazeGesture = useMemo(
		() => createMazeGesture(mazeHandle, width),
		[mazeHandle, width],
	);

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<MazeBackground ref={setMazeHandle} />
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
						<ImpulseWordmark
							variant="ndot"
							centered
							showStellaMark
							stellaSize={54}
							textClassName="text-center font-ndot-caps text-6xl tracking-tight uppercase sm:text-7xl"
						/>

						<Text className="mt-2 text-center font-display text-base tracking-widest text-muted-foreground uppercase">
							THE ITE DEPARTMENT NETWORK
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
										color={colors.primaryForeground}
										strokeWidth={2.5}
									/>
								}
								endContent={
									<ArrowRight
										size={18}
										color={colors.primaryForeground}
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
