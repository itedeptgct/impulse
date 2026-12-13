import { StatusBar } from "expo-status-bar";

import { useThemeColors } from "./colors";

export function ThemedStatusBar() {
	const { statusBarStyle } = useThemeColors();
	return <StatusBar style={statusBarStyle} />;
}
