import {
	AlertCircle,
	AlertTriangle,
	CheckCircle,
	Info,
	X,
} from "lucide-react-native";
import { BottomSheet, cn, Dialog } from "panelui-native";
import React from "react";
import { Platform, Pressable, Text, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { computeKeyboardOverlap, useKeyboardState } from "@/lib/keyboard";
import { useResponsiveLayout } from "@/lib/responsive";
import { useThemeColors } from "@/theme";

import { NeoButton } from "./NeoButton";
import { useDialogEscapeDismiss } from "./useDialogEscapeDismiss";

export interface AlertAction {
	label: string;
	onPress: () => void | Promise<void>;
	variant?: "primary" | "destructive" | "outline" | "secondary";
	loading?: boolean;
}

export interface MobileAlertSheetProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description?: string;
	type?: "error" | "warning" | "success" | "info";
	icon?: React.ReactNode;
	actions?: AlertAction[];
	children?: React.ReactNode;
}

const isPrimaryVariant = (variant?: AlertAction["variant"]) =>
	variant === "primary" || variant === "destructive";

export function MobileAlertSheet({
	open,
	onOpenChange,
	title,
	description,
	type = "error",
	icon,
	actions,
	children,
}: MobileAlertSheetProps) {
	const insets = useSafeAreaInsets();
	const { isWideViewport, height: windowHeight } = useResponsiveLayout();
	const keyboard = useKeyboardState(open);
	const colors = useThemeColors();
	const isDialog = isWideViewport;

	const defaultActions: AlertAction[] =
		actions && actions.length > 0
			? actions
			: [
					{
						label: "Dismiss",
						onPress: () => onOpenChange(false),
						variant: "outline",
					},
				];

	const isBusy = defaultActions.some((action) => action.loading);

	useDialogEscapeDismiss(open && isDialog && !isBusy, () =>
		onOpenChange(false),
	);

	const keyboardOverlap =
		open && Platform.OS !== "web" && keyboard.isVisible
			? computeKeyboardOverlap({
					containerBottomY: windowHeight,
					keyboardScreenY: keyboard.screenY,
					keyboardHeight: keyboard.height,
				})
			: 0;

	const visibleBottomY =
		keyboard.screenY > 0
			? keyboard.screenY
			: windowHeight - keyboardOverlap;

	const defaultIcon = () => {
		if (icon) return icon;
		switch (type) {
			case "warning":
				return (
					<AlertTriangle
						size={20}
						color={colors.inkOnAccent}
						strokeWidth={2.5}
					/>
				);
			case "success":
				return (
					<CheckCircle
						size={20}
						color={colors.inkOnAccent}
						strokeWidth={2.5}
					/>
				);
			case "info":
				return (
					<Info
						size={20}
						color={colors.foreground}
						strokeWidth={2.5}
					/>
				);
			case "error":
			default:
				return (
					<AlertCircle
						size={20}
						color={colors.destructive}
						strokeWidth={2.5}
					/>
				);
		}
	};

	const iconBadgeClass = () => {
		switch (type) {
			case "warning":
				return "bg-neo-yellow border-border";
			case "success":
				return "bg-neo-green border-border";
			case "info":
				return "bg-secondary border-border";
			case "error":
			default:
				return "bg-destructive/12 border-destructive";
		}
	};

	if (isDialog) {
		const dialogActions =
			defaultActions.length === 2 &&
			isPrimaryVariant(defaultActions[0].variant) &&
			!isPrimaryVariant(defaultActions[1].variant)
				? [defaultActions[1], defaultActions[0]]
				: defaultActions;

		const dialogVerticalMargin =
			Math.max(insets.top, 24) + Math.max(insets.bottom, 24);
		const dialogMaxHeight =
			open && Platform.OS !== "web" && keyboard.isVisible
				? Math.max(220, visibleBottomY - insets.top - 32)
				: Math.max(
						280,
						Math.min(
							windowHeight - dialogVerticalMargin,
							Math.round(windowHeight * 0.85),
						),
					);
		const dialogContentStyle: ViewStyle =
			open &&
			Platform.OS !== "web" &&
			keyboard.isVisible &&
			keyboardOverlap > 0
				? {
						maxWidth: 448,
						maxHeight: dialogMaxHeight,
						marginBottom: keyboardOverlap,
					}
				: { maxWidth: 448, maxHeight: dialogMaxHeight };

		return (
			<Dialog open={open} onOpenChange={onOpenChange}>
				<Dialog.Content
					dismissible={!isBusy}
					style={dialogContentStyle}
					className="w-full max-w-md gap-0 rounded-none border-2 border-border bg-background p-6 shadow-neo-lg">
					<View className="mb-4 flex-row items-start gap-3.5">
						<View
							className={cn(
								"size-11 shrink-0 items-center justify-center rounded-none border-2 shadow-neo-xs",
								iconBadgeClass(),
							)}>
							{defaultIcon()}
						</View>
						<View className="min-w-0 flex-1 pr-1">
							<Text
								accessibilityRole="header"
								className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
								{title}
							</Text>
							{description && (
								<Text className="mt-1.5 font-mono text-xs leading-relaxed text-muted-foreground">
									{description}
								</Text>
							)}
						</View>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Close dialog"
							disabled={isBusy}
							hitSlop={8}
							onPress={() => onOpenChange(false)}
							className={cn(
								"size-8 shrink-0 items-center justify-center border-2 border-border bg-surface shadow-neo-xs",
								isBusy
									? "opacity-40"
									: "cursor-pointer hover:bg-secondary active:translate-x-px active:translate-y-px active:shadow-none",
							)}>
							<X
								size={15}
								color={colors.foreground}
								strokeWidth={2.6}
							/>
						</Pressable>
					</View>

					{children && <View className="mb-4">{children}</View>}

					{dialogActions.length <= 2 ? (
						<Dialog.Footer className="mt-1 flex-row flex-wrap items-center justify-end gap-2.5 border-t-2 border-border pt-4">
							{dialogActions.map((action, index) => (
								<NeoButton
									key={`${action.label}-${index}`}
									size="md"
									variant={action.variant || "outline"}
									loading={action.loading}
									onPress={action.onPress}
									className="min-w-24">
									{action.label}
								</NeoButton>
							))}
						</Dialog.Footer>
					) : (
						<View className="mt-1 flex-col gap-2.5 border-t-2 border-border pt-4">
							{dialogActions.map((action, index) => (
								<NeoButton
									key={`${action.label}-${index}`}
									size="md"
									variant={action.variant || "outline"}
									loading={action.loading}
									onPress={action.onPress}
									className="w-full">
									{action.label}
								</NeoButton>
							))}
						</View>
					)}
				</Dialog.Content>
			</Dialog>
		);
	}

	const contentStyle =
		open && keyboard.isVisible
			? {
					marginBottom: keyboardOverlap,
					paddingBottom: 16,
					maxHeight: Math.max(220, visibleBottomY - insets.top - 16),
				}
			: {
					paddingBottom: insets.bottom + 20,
				};

	return (
		<BottomSheet open={open} onOpenChange={onOpenChange}>
			<BottomSheet.Content
				size="auto"
				dismissible={!isBusy}
				showClose={false}
				showGrabber={true}
				style={contentStyle}
				className="w-full self-center rounded-none border-x-2 border-t-2 border-border bg-background p-5 shadow-neo-lg">
				<View className="mb-4 flex-row items-start gap-3.5">
					<View
						className={cn(
							"size-11 shrink-0 items-center justify-center rounded-none border-2 shadow-neo-xs",
							iconBadgeClass(),
						)}>
						{defaultIcon()}
					</View>
					<View className="min-w-0 flex-1 pr-1">
						<Text
							accessibilityRole="header"
							className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
							{title}
						</Text>
						{description && (
							<Text className="mt-1.5 font-mono text-xs leading-relaxed text-muted-foreground">
								{description}
							</Text>
						)}
					</View>
				</View>

				{children && <View className="mb-4">{children}</View>}

				<View className="mt-1 flex-col gap-2.5 border-t-2 border-border pt-4">
					{defaultActions.map((action, index) => {
						return (
							<NeoButton
								key={`${action.label}-${index}`}
								size="lg"
								variant={action.variant || "outline"}
								loading={action.loading}
								onPress={action.onPress}
								className="w-full">
								{action.label}
							</NeoButton>
						);
					})}
				</View>
			</BottomSheet.Content>
		</BottomSheet>
	);
}
