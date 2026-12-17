import { useUniwind } from "uniwind";

export type ThemeId = "light" | "dark" | "hawaii-part-ii";

export const HAWAII_RAINBOW_COLORS = [
	"#e63946", // 'Ula'ula
	"#f28b30", // 'Alani
	"#f4d348", // Melemele
	"#44b86a", // Oma'oma'o
	"#3c7ee8", // Polū
	"#a855d8", // Poni
] as const;

export interface ThemeColors {
	themeId: ThemeId;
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
	selection: string;
	selectionHighlight: string;
	placeholder: string;
	switchTrackOff: string;
	switchThumb: string;
	brandGradient?: readonly [string, string, ...string[]];
}

export const LIGHT_THEME_COLORS: ThemeColors = {
	themeId: "light",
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
	selection: "#ff2a00",
	selectionHighlight: "rgba(255, 230, 0, 0.45)",
	placeholder: "rgba(0, 0, 0, 0.45)",
	switchTrackOff: "#d4d4d8",
	switchThumb: "#000000",
};

export const DARK_THEME_COLORS: ThemeColors = {
	themeId: "dark",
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
	selection: "#f0b429",
	selectionHighlight: "rgba(240, 180, 41, 0.38)",
	placeholder: "rgba(250, 250, 250, 0.38)",
	switchTrackOff: "#262626",
	switchThumb: "#e5e5e5",
};

export const HAWAII_PART_II_THEME_COLORS: ThemeColors = {
	themeId: "hawaii-part-ii",
	isDark: true,
	statusBarStyle: "light",
	background: "#000000",
	foreground: "#f5f5f7",
	card: "#070708",
	surface: "#0b0b0d",
	secondary: "#141418",
	mutedForeground: "#8e8e98",
	border: "#1f1f26",
	primary: "#f5f5f7",
	primaryForeground: "#000000",
	destructive: "#ff4d6d",
	destructiveForeground: "#000000",
	accent: "#ff66a3",
	green: "#4cff88",
	greenDark: "#4cff88",
	yellow: "#e8f566",
	inkOnAccent: "#000000",
	selection: "#e8f566",
	selectionHighlight: "rgba(232, 245, 102, 0.38)",
	placeholder: "rgba(245, 245, 247, 0.34)",
	switchTrackOff: "#141418",
	switchThumb: "#f5f5f7",
	brandGradient: HAWAII_RAINBOW_COLORS,
};

export function useThemeColors(): ThemeColors {
	const { theme } = useUniwind();
	if (theme === "hawaii-part-ii") {
		return HAWAII_PART_II_THEME_COLORS;
	}
	return theme === "dark" ? DARK_THEME_COLORS : LIGHT_THEME_COLORS;
}
