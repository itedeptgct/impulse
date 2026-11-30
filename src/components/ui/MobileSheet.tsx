import { BottomSheet } from "panelui-native";
import React, { useEffect, useState } from "react";
import { Keyboard, Platform, Text, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export interface MobileSheetProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title?: string;
	subtitle?: string;
	children: React.ReactNode;
	size?: "auto" | "half" | "full";
	showClose?: boolean;
	className?: string;
}

export function MobileSheet({
	open,
	onOpenChange,
	title,
	subtitle,
	children,
	size = "auto",
	showClose = true,
	className,
}: MobileSheetProps) {
	const [keyboardHeight, setKeyboardHeight] = useState(0);
	const { height: windowHeight } = useWindowDimensions();
	const insets = useSafeAreaInsets();

	useEffect(() => {
		if (!open || Platform.OS === "web") {
			return;
		}

		const showEvent =
			Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
		const hideEvent =
			Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

		const showSub = Keyboard.addListener(showEvent, (event) => {
			setKeyboardHeight(event.endCoordinates?.height ?? 0);
		});
		const hideSub = Keyboard.addListener(hideEvent, () => {
			setKeyboardHeight(0);
		});

		return () => {
			showSub.remove();
			hideSub.remove();
			setKeyboardHeight(0);
		};
	}, [open]);

	const activeKeyboardHeight = open ? keyboardHeight : 0;
	const keyboardStyle =
		activeKeyboardHeight > 0
			? {
					marginBottom: activeKeyboardHeight,
					maxHeight: Math.max(
						220,
						windowHeight - activeKeyboardHeight - insets.top - 16,
					),
				}
			: undefined;

	return (
		<BottomSheet open={open} onOpenChange={onOpenChange}>
			<BottomSheet.Content
				size={size}
				showClose={showClose}
				showGrabber={true}
				style={keyboardStyle}
				className={`w-full self-center rounded-none border-x-2 border-t-2 border-border bg-background px-4 pt-1 shadow-neo-lg md:max-w-lg ${
					className || ""
				}`}>
				{(title || subtitle) && (
					<BottomSheet.Header className="mb-3.5 border-b-2 border-border pb-3">
						{title && (
							<Text className="font-ndot-caps text-base tracking-wider text-foreground uppercase">
								{title}
							</Text>
						)}
						{subtitle && (
							<Text className="mt-1 font-mono text-xs leading-relaxed text-muted-foreground">
								{subtitle}
							</Text>
						)}
					</BottomSheet.Header>
				)}
				{children}
			</BottomSheet.Content>
		</BottomSheet>
	);
}

MobileSheet.Body = BottomSheet.Body;
MobileSheet.Footer = BottomSheet.Footer;
