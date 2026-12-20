import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

const AUTO_UPDATES_STORAGE_KEY = "@impulse/auto-updates-enabled";

interface UpdatePreferencesState {
	autoUpdatesEnabled: boolean;
	isHydrated: boolean;
	hydrate: () => Promise<void>;
	setAutoUpdatesEnabled: (enabled: boolean) => void;
}

export const useUpdatePreferencesStore = create<UpdatePreferencesState>(
	(set) => ({
		autoUpdatesEnabled: true,
		isHydrated: false,
		hydrate: async () => {
			let autoUpdatesEnabled = true;
			try {
				const stored = await AsyncStorage.getItem(
					AUTO_UPDATES_STORAGE_KEY,
				);
				if (stored !== null) {
					autoUpdatesEnabled = stored !== "false";
				}
			} catch {
				// Fallback to default when storage read fails
			}
			set({ autoUpdatesEnabled, isHydrated: true });
		},
		setAutoUpdatesEnabled: (enabled: boolean) => {
			set({ autoUpdatesEnabled: enabled, isHydrated: true });
			void AsyncStorage.setItem(
				AUTO_UPDATES_STORAGE_KEY,
				String(enabled),
			).catch(() => {});
		},
	}),
);
