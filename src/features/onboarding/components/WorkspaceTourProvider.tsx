import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import { Tour } from "panelui-native";
import type React from "react";
import { Platform } from "react-native";

import { useOnboardingStore } from "../store";

interface WorkspaceTourProviderProps {
	children: React.ReactNode;
}

export function WorkspaceTourProvider({
	children,
}: WorkspaceTourProviderProps) {
	const userId = useAuthStore((state) => state.user?.id);
	const tourOpen = useOnboardingStore((state) => state.tourOpen);
	const setTourOpen = useOnboardingStore((state) => state.setTourOpen);
	const completeTour = useOnboardingStore((state) => state.completeTour);

	return (
		<Tour
			open={tourOpen}
			onOpenChange={(nextOpen) => {
				setTourOpen(nextOpen);
				if (!nextOpen && userId) {
					void completeTour(userId);
				}
			}}
			onStepChange={() => {
				if (Platform.OS !== "web") {
					void Haptics.impactAsync(
						Haptics.ImpactFeedbackStyle.Light,
					).catch(() => {});
				}
			}}
			onFinish={() => {
				if (userId) {
					void completeTour(userId);
				}
			}}
			onSkip={() => {
				if (userId) {
					void completeTour(userId);
				}
			}}
			radius={0}
			padding={6}
			overlayColor="rgba(0, 0, 0, 0.72)"
			showProgress={true}
			showSkip={true}
			dismissible={true}
			cardClassName="rounded-none border-2 border-border bg-background p-5 shadow-neo-lg"
			labels={{
				next: "NEXT",
				back: "BACK",
				done: "LET'S GO",
				skip: "SKIP TOUR",
				close: "End workspace tour",
			}}>
			{children}
		</Tour>
	);
}
