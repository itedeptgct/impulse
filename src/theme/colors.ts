import { useUniwind } from "uniwind";

export interface ThemeColors {
	isDark: boolean;
	statusBarStyle: "dark" | "light";
	background: string;
	foreground: string;
	card: string;
	surface: string;
	secondary: string;
	mutedForeground: string;
	border: string;
	primary: string;
	primaryForeground: string;
	destructive: string;
	destructiveForeground: string;
	accent: string;
	green: string;
	greenDark: string;
	yellow: string;
	inkOnAccent: string;
	placeholder: string;
	switchTrackOff: string;
	switchThumb: string;
}

export const LIGHT_THEME_COLORS: ThemeColors = {
	isDark: false,
	statusBarStyle: "dark",
	background: "#faf9f5",
	foreground: "#000000",
	card: "#f4f4f0",
	surface: "#ffffff",
	secondary: "#eeeeea",
	mutedForeground: "#4c4546",
	border: "#000000",
	primary: "#000000",
	primaryForeground: "#faf9f5",
	destructive: "#ff2a00",
	destructiveForeground: "#faf9f5",
	accent: "#ff2a00",
	green: "#00ff66",
	greenDark: "#008033",
	yellow: "#ffe600",
	inkOnAccent: "#000000",
	placeholder: "rgba(0, 0, 0, 0.45)",
	switchTrackOff: "#d4d4d8",
	switchThumb: "#000000",
};

export const DARK_THEME_COLORS: ThemeColors = {
	isDark: true,
	statusBarStyle: "light",
	background: "#0a0a0a",
	foreground: "#fafafa",
	card: "#171717",
	surface: "#1a1a1a",
	secondary: "#262626",
	mutedForeground: "#a3a3a3",
	border: "#2c2c2c",
	primary: "#404040",
	primaryForeground: "#fafafa",
	destructive: "#e0484c",
	destructiveForeground: "#fafafa",
	accent: "#ff6467",
	green: "#449d5d",
	greenDark: "#449d5d",
	yellow: "#f0b429",
	inkOnAccent: "#000000",
	placeholder: "rgba(250, 250, 250, 0.38)",
	switchTrackOff: "#262626",
	switchThumb: "#e5e5e5",
};

export function useThemeColors(): ThemeColors {
	const { theme } = useUniwind();
	return theme === "dark" ? DARK_THEME_COLORS : LIGHT_THEME_COLORS;
}
