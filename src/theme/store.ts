import AsyncStorage from "@react-native-async-storage/async-storage";
import { Appearance } from "react-native";
import { Uniwind } from "uniwind";
import { create } from "zustand";

export type ThemePreference = "light" | "dark" | "system";
export type DarkThemeVariant = "default-dark" | "hawaii-part-ii";

export interface DarkThemeVariantMeta {
	id: DarkThemeVariant;
	name: string;
	tagline: string;
	hasRainbowPrism: boolean;
}

export const DARK_THEME_VARIANTS: readonly DarkThemeVariantMeta[] = [
	{
		id: "default-dark",
		name: "Default Dark",
		tagline: "Pleasantly dark, with no surprises.",
		hasRainbowPrism: false,
	},
	{
		id: "hawaii-part-ii",
		name: "Inside the Mind of Simon",
		tagline: "Bye, Hi, Sigh, Hawaii.",
		hasRainbowPrism: true,
	},
] as const;

const THEME_STORAGE_KEY = "@impulse/theme-preference";
const DARK_VARIANT_STORAGE_KEY = "@impulse/dark-theme-variant";

interface ThemeState {
	preference: ThemePreference;
	darkVariant: DarkThemeVariant;
	isHydrated: boolean;
	hydrate: () => Promise<void>;
	setPreference: (pref: ThemePreference) => void;
	setDarkVariant: (
		variant: DarkThemeVariant,
		options?: { activateDark?: boolean },
	) => void;
}

function isValidThemePreference(
	value: string | null | undefined,
): value is ThemePreference {
	return value === "light" || value === "dark" || value === "system";
}

function isValidDarkThemeVariant(
	value: string | null | undefined,
): value is DarkThemeVariant {
	return value === "default-dark" || value === "hawaii-part-ii";
}

function resolveAndApplyUniwindTheme(
	pref: ThemePreference,
	darkVariant: DarkThemeVariant,
) {
	try {
		if (pref === "light") {
			Uniwind.setTheme("light");
			return;
		}
		if (pref === "dark") {
			Uniwind.setTheme(
				darkVariant === "hawaii-part-ii" ? "hawaii-part-ii" : "dark",
			);
			return;
		}
		// system
		if (darkVariant === "hawaii-part-ii") {
			const systemScheme = Appearance.getColorScheme();
			Uniwind.setTheme(
				systemScheme === "dark" ? "hawaii-part-ii" : "light",
			);
			return;
		}
		Uniwind.setTheme("system");
	} catch (err) {
		console.warn("[theme] Failed to apply Uniwind theme:", err);
	}
}

let appearanceListenerRegistered = false;

function ensureAppearanceListener() {
	if (appearanceListenerRegistered) return;
	appearanceListenerRegistered = true;
	Appearance.addChangeListener(() => {
		const { preference, darkVariant } = useThemeStore.getState();
		if (preference === "system" && darkVariant === "hawaii-part-ii") {
			resolveAndApplyUniwindTheme(preference, darkVariant);
		}
	});
}

export const useThemeStore = create<ThemeState>((set, get) => ({
	preference: "light",
	darkVariant: "default-dark",
	isHydrated: false,
	hydrate: async () => {
		ensureAppearanceListener();
		let nextPref: ThemePreference = "light";
		let nextVariant: DarkThemeVariant = "default-dark";
		try {
			const [storedPref, storedVariant] = await Promise.all([
				AsyncStorage.getItem(THEME_STORAGE_KEY),
				AsyncStorage.getItem(DARK_VARIANT_STORAGE_KEY),
			]);
			if (isValidThemePreference(storedPref)) {
				nextPref = storedPref;
			}
			if (isValidDarkThemeVariant(storedVariant)) {
				nextVariant = storedVariant;
			}
		} catch {
			// Fallback to defaults when storage read fails
		}
		resolveAndApplyUniwindTheme(nextPref, nextVariant);
		set({
			preference: nextPref,
			darkVariant: nextVariant,
			isHydrated: true,
		});
	},
	setPreference: (pref: ThemePreference) => {
		ensureAppearanceListener();
		const { darkVariant } = get();
		resolveAndApplyUniwindTheme(pref, darkVariant);
		set({ preference: pref, isHydrated: true });
		void AsyncStorage.setItem(THEME_STORAGE_KEY, pref).catch(() => {});
	},
	setDarkVariant: (
		variant: DarkThemeVariant,
		options?: { activateDark?: boolean },
	) => {
		ensureAppearanceListener();
		const currentPref = get().preference;
		const nextPref =
			options?.activateDark && currentPref === "light"
				? "dark"
				: currentPref;
		resolveAndApplyUniwindTheme(nextPref, variant);
		set({
			preference: nextPref,
			darkVariant: variant,
			isHydrated: true,
		});
		void AsyncStorage.setItem(DARK_VARIANT_STORAGE_KEY, variant).catch(
			() => {},
		);
		if (nextPref !== currentPref) {
			void AsyncStorage.setItem(THEME_STORAGE_KEY, nextPref).catch(
				() => {},
			);
		}
	},
}));
