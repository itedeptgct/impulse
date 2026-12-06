import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

interface PersistedTourState {
	tourDone?: boolean;
}

interface OnboardingState {
	hydratedUserId: string | null;
	hasCompletedTour: boolean;
	tourOpen: boolean;
	pendingAutoStartTour: boolean;
	hydrateForUser: (userId: string) => Promise<void>;
	completeTour: (userId: string) => Promise<void>;
	startTour: () => void;
	setTourOpen: (open: boolean) => void;
	requestReplayTour: () => void;
	reset: () => void;
}

const getStorageKey = (userId: string) => `impulse_tour_v1_${userId}`;

async function readPersistedState(userId: string): Promise<PersistedTourState> {
	try {
		const raw = await AsyncStorage.getItem(getStorageKey(userId));
		if (!raw) return {};
		const parsed = JSON.parse(raw) as PersistedTourState;
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}

async function writePersistedState(
	userId: string,
	state: PersistedTourState,
): Promise<void> {
	try {
		await AsyncStorage.setItem(
			getStorageKey(userId),
			JSON.stringify(state),
		);
	} catch {
		// Ignore storage write failures so tour state never blocks access
	}
}

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
	hydratedUserId: null,
	hasCompletedTour: false,
	tourOpen: false,
	pendingAutoStartTour: false,
	hydrateForUser: async (userId: string) => {
		if (!userId) return;
		if (get().hydratedUserId === userId) return;

		const persisted = await readPersistedState(userId);
		const tourDone = Boolean(persisted.tourDone);

		set({
			hydratedUserId: userId,
			hasCompletedTour: tourDone,
			pendingAutoStartTour: !tourDone,
		});
	},
	completeTour: async (userId: string) => {
		await writePersistedState(userId, { tourDone: true });

		set({
			hydratedUserId: userId,
			hasCompletedTour: true,
			tourOpen: false,
			pendingAutoStartTour: false,
		});
	},
	startTour: () => {
		set({
			tourOpen: true,
			pendingAutoStartTour: false,
		});
	},
	setTourOpen: (open: boolean) => {
		set({ tourOpen: open });
	},
	requestReplayTour: () => {
		set({
			pendingAutoStartTour: true,
		});
	},
	reset: () => {
		set({
			hydratedUserId: null,
			hasCompletedTour: false,
			tourOpen: false,
			pendingAutoStartTour: false,
		});
	},
}));
