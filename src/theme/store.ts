import AsyncStorage from "@react-native-async-storage/async-storage";
import { Uniwind } from "uniwind";
import { create } from "zustand";

export type ThemePreference = "light" | "dark" | "system";

const THEME_STORAGE_KEY = "@impulse/theme-preference";

interface ThemeState {
	preference: ThemePreference;
	isHydrated: boolean;
	hydrate: () => Promise<void>;
	setPreference: (pref: ThemePreference) => void;
}

function isValidThemePreference(
	value: string | null | undefined,
): value is ThemePreference {
	return value === "light" || value === "dark" || value === "system";
}

function applyUniwindTheme(pref: ThemePreference) {
	try {
		Uniwind.setTheme(pref);
	} catch (err) {
		console.warn("[theme] Failed to apply Uniwind theme:", err);
	}
}

export const useThemeStore = create<ThemeState>((set) => ({
	preference: "light",
	isHydrated: false,
	hydrate: async () => {
		let nextPref: ThemePreference = "light";
		try {
			const stored = await AsyncStorage.getItem(THEME_STORAGE_KEY);
			if (isValidThemePreference(stored)) {
				nextPref = stored;
			}
		} catch {
			// Fallback to light theme when storage read fails
		}
		applyUniwindTheme(nextPref);
		set({ preference: nextPref, isHydrated: true });
	},
	setPreference: (pref: ThemePreference) => {
		applyUniwindTheme(pref);
		set({ preference: pref, isHydrated: true });
		void AsyncStorage.setItem(THEME_STORAGE_KEY, pref).catch(() => {});
	},
}));
