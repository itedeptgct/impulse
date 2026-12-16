import { LinearGradient } from "expo-linear-gradient";
import { Tour } from "panelui-native";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";

import {
	GitHubReleaseBanner,
	OtaUpdateBanner,
	useGitHubReleaseUpdate,
	useOtaUpdate,
} from "@/features/updates";
import { useThemeColors } from "@/theme";

import { useFloatingTabBarStore } from "./floating-tab-bar-store";

export interface FloatingTabBarItem {
	key: string;
	label: string;
	a11yLabel: string;
	icon: React.ComponentType<{
		size?: number;
		color?: string;
		strokeWidth?: number;
	}>;
	active: boolean;
	badgeCount?: number;
	onPress: () => void;
	tourStep?: {
		order: number;
		title: string;
		description: string;
	};
}

export interface FloatingTabBarProps {
	items: FloatingTabBarItem[];
	bottomInset: number;
	swipeProgress?: SharedValue<number>;
}

interface TabSlotLayout {
	x: number;
	width: number;
}

const TRACK_PADDING = 4;

const LENS_SPRING = {
	damping: 22,
	stiffness: 280,
	mass: 0.72,
};

interface FloatingTabItemButtonProps {
	item: FloatingTabBarItem;
	activeColor: string;
	inactiveColor: string;
	onSlotLayout: (key: string, layout: TabSlotLayout) => void;
}

function FloatingTabItemButton({
	item,
	activeColor,
	inactiveColor,
	onSlotLayout,
}: FloatingTabItemButtonProps) {
	const pressScale = useSharedValue(1);
	const Icon = item.icon;
	const badgeCount = item.badgeCount ?? 0;

	const animatedScaleStyle = useAnimatedStyle(() => ({
		transform: [{ scale: pressScale.value }],
	}));

	const pressable = (
		<Animated.View style={[{ flex: 1 }, animatedScaleStyle]}>
			<Pressable
				accessibilityRole="tab"
				accessibilityState={{ selected: item.active }}
				accessibilityLabel={item.a11yLabel}
				onPress={item.onPress}
				onPressIn={() => {
					pressScale.set(
						withSpring(0.94, {
							damping: 18,
							stiffness: 380,
							mass: 0.5,
						}),
					);
				}}
				onPressOut={() => {
					pressScale.set(
						withSpring(1, {
							damping: 16,
							stiffness: 320,
							mass: 0.6,
						}),
					);
				}}
				className="flex-1 cursor-pointer flex-row items-center justify-center gap-1.5 px-1.5">
				<View className="relative">
					<Icon
						size={18}
						color={item.active ? activeColor : inactiveColor}
						strokeWidth={item.active ? 2.5 : 2.1}
					/>
					{badgeCount > 0 ? (
						<View className="absolute -top-1.5 -right-2 min-w-3.75 items-center justify-center border border-border bg-destructive px-0.75 py-px">
							<Text className="font-bold text-[9px] leading-none text-destructive-solid-foreground tabular-nums">
								{badgeCount > 99 ? "99+" : badgeCount}
							</Text>
						</View>
					) : null}
				</View>
				{item.active ? (
					<Text
						numberOfLines={1}
						className="font-bold text-2xs tracking-wider text-primary-foreground uppercase">
						{item.label}
					</Text>
				) : null}
			</Pressable>
		</Animated.View>
	);

	return (
		<View
			onLayout={(e) => {
				const { x, width } = e.nativeEvent.layout;
				onSlotLayout(item.key, { x, width });
			}}
			style={{ flex: item.active ? 2.2 : 1 }}>
			{item.tourStep ? (
				<Tour.Step
					order={item.tourStep.order}
					title={item.tourStep.title}
					description={item.tourStep.description}
					placement="top"
					className="flex-1">
					{pressable}
				</Tour.Step>
			) : (
				pressable
			)}
		</View>
	);
}

export function FloatingTabBar({
	items,
	bottomInset,
	swipeProgress,
}: FloatingTabBarProps) {
	const colors = useThemeColors();
	const [tabLayouts, setTabLayouts] = useState<Record<string, TabSlotLayout>>(
		{},
	);
	const hasMeasuredRef = useRef(false);

	const lensX = useSharedValue(TRACK_PADDING);
	const lensWidth = useSharedValue(0);
	const lensOpacity = useSharedValue(0);
	const orderedLayoutsSV = useSharedValue<TabSlotLayout[]>([]);
	const activeIndexSV = useSharedValue(-1);

	const activeIndex = items.findIndex((item) => item.active);
	const activeItem = activeIndex >= 0 ? items[activeIndex] : undefined;
	const activeLayout = activeItem ? tabLayouts[activeItem.key] : undefined;

	useEffect(() => {
		activeIndexSV.set(activeIndex);
		orderedLayoutsSV.set(
			items.map(
				(item) =>
					tabLayouts[item.key] ?? { x: TRACK_PADDING, width: 0 },
			),
		);
	}, [items, tabLayouts, activeIndex, activeIndexSV, orderedLayoutsSV]);

	const handleSlotLayout = (key: string, layout: TabSlotLayout) => {
		setTabLayouts((prev) => {
			const existing = prev[key];
			if (
				existing &&
				Math.abs(existing.x - layout.x) < 0.5 &&
				Math.abs(existing.width - layout.width) < 0.5
			) {
				return prev;
			}
			return { ...prev, [key]: layout };
		});
	};

	useEffect(() => {
		if (!activeItem) {
			if (hasMeasuredRef.current) {
				lensOpacity.set(withTiming(0, { duration: 140 }));
			}
			return;
		}
		if (!activeLayout || activeLayout.width <= 0) return;

		if (!hasMeasuredRef.current) {
			hasMeasuredRef.current = true;
			lensX.set(activeLayout.x);
			lensWidth.set(activeLayout.width);
			lensOpacity.set(1);
		} else {
			lensX.set(withSpring(activeLayout.x, LENS_SPRING));
			lensWidth.set(withSpring(activeLayout.width, LENS_SPRING));
			lensOpacity.set(withTiming(1, { duration: 140 }));
		}
	}, [activeItem, activeLayout, lensX, lensWidth, lensOpacity]);

	const lensAnimatedStyle = useAnimatedStyle(() => {
		const progress = swipeProgress ? swipeProgress.value : 0;
		const currentIdx = activeIndexSV.value;
		const layouts = orderedLayoutsSV.value;

		if (
			Math.abs(progress) > 0.005 &&
			currentIdx >= 0 &&
			layouts.length > 0
		) {
			const targetIdx = progress > 0 ? currentIdx + 1 : currentIdx - 1;
			if (targetIdx >= 0 && targetIdx < layouts.length) {
				const fromLayout = layouts[currentIdx];
				const toLayout = layouts[targetIdx];
				if (
					fromLayout &&
					toLayout &&
					fromLayout.width > 0 &&
					toLayout.width > 0
				) {
					const t = Math.min(1, Math.abs(progress));
					return {
						transform: [
							{
								translateX:
									fromLayout.x +
									(toLayout.x - fromLayout.x) * t,
							},
						],
						width:
							fromLayout.width +
							(toLayout.width - fromLayout.width) * t,
						opacity: lensOpacity.value,
					};
				}
			}
		}

		return {
			transform: [{ translateX: lensX.value }],
			width: lensWidth.value,
			opacity: lensOpacity.value,
		};
	});

	const releaseState = useGitHubReleaseUpdate();
	const otaState = useOtaUpdate();
	const setDockHeight = useFloatingTabBarStore(
		(state) => state.setDockHeight,
	);
	const hasUpdateDock = otaState.isUpdateReady || releaseState.isVisible;
	const safeBottom = Math.max(bottomInset, 10);
	const scrimHeight = hasUpdateDock ? safeBottom + 132 : safeBottom + 78;

	useEffect(() => () => setDockHeight(0), [setDockHeight]);

	return (
		<View
			pointerEvents="box-none"
			onLayout={(e) => setDockHeight(e.nativeEvent.layout.height)}
			style={{
				position: "absolute",
				left: 0,
				right: 0,
				bottom: 0,
				zIndex: 40,
			}}>
			<LinearGradient
				pointerEvents="none"
				colors={
					colors.isDark
						? ["rgba(10, 10, 10, 0)", "rgba(10, 10, 10, 0.90)"]
						: [
								"rgba(250, 249, 245, 0)",
								"rgba(250, 249, 245, 0.88)",
							]
				}
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					bottom: 0,
					height: scrimHeight,
				}}
			/>

			<View
				style={{
					marginHorizontal: 14,
					marginBottom: hasUpdateDock ? 10 : safeBottom,
					height: 58,
				}}
				className="border-2 border-border bg-surface shadow-neo">
				<View
					style={{ padding: TRACK_PADDING }}
					className="flex-1 flex-row items-stretch">
					<Animated.View
						pointerEvents="none"
						style={[
							{
								position: "absolute",
								top: TRACK_PADDING,
								bottom: TRACK_PADDING,
								left: 0,
								borderRadius: 0,
							},
							lensAnimatedStyle,
						]}
						className="bg-primary"
					/>

					{items.map((item) => (
						<FloatingTabItemButton
							key={item.key}
							item={item}
							activeColor={colors.primaryForeground}
							inactiveColor={colors.foreground}
							onSlotLayout={handleSlotLayout}
						/>
					))}
				</View>
			</View>

			{otaState.isUpdateReady ? (
				<OtaUpdateBanner
					otaState={otaState}
					variant="dock"
					bottomInset={bottomInset}
				/>
			) : releaseState.isVisible ? (
				<GitHubReleaseBanner
					releaseState={releaseState}
					variant="dock"
					bottomInset={bottomInset}
				/>
			) : null}
		</View>
	);
}
