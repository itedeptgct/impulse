import { create } from "zustand";

export type SimulatedUpdateNotice =
	| "none"
	| "ota_ready"
	| "ota_applying"
	| "release_stable"
	| "release_nightly"
	| "release_downloading"
	| "release_ready"
	| "release_error";

export type SimulatedReleaseChannel = "stable" | "nightly";

let activeInterval: ReturnType<typeof setInterval> | null = null;
let activeTimeout: ReturnType<typeof setTimeout> | null = null;

function clearTimers() {
	if (activeInterval !== null) {
		clearInterval(activeInterval);
		activeInterval = null;
	}
	if (activeTimeout !== null) {
		clearTimeout(activeTimeout);
		activeTimeout = null;
	}
}

interface UpdateDevState {
	simulatedNotice: SimulatedUpdateNotice;
	simulatedChannel: SimulatedReleaseChannel;
	simulatedProgress: number;
	setSimulatedNotice: (
		notice: SimulatedUpdateNotice,
		channel?: SimulatedReleaseChannel,
	) => void;
	runSimulatedDownload: (channel?: SimulatedReleaseChannel) => void;
	runSimulatedOtaApply: (onComplete?: () => void) => void;
	resetSimulation: () => void;
}

export const useUpdateDevStore = create<UpdateDevState>((set, get) => ({
	simulatedNotice: "none",
	simulatedChannel: "stable",
	simulatedProgress: 0,

	setSimulatedNotice: (notice, channel) => {
		clearTimers();
		const nextChannel =
			channel ??
			(notice === "release_nightly"
				? "nightly"
				: notice === "release_stable"
					? "stable"
					: get().simulatedChannel);

		const nextProgress =
			notice === "release_ready"
				? 100
				: notice === "release_downloading"
					? 42
					: 0;

		set({
			simulatedNotice: notice,
			simulatedChannel: nextChannel,
			simulatedProgress: nextProgress,
		});
	},

	runSimulatedDownload: (channel) => {
		clearTimers();
		const nextChannel = channel ?? get().simulatedChannel;
		set({
			simulatedNotice: "release_downloading",
			simulatedChannel: nextChannel,
			simulatedProgress: 4,
		});

		activeInterval = setInterval(() => {
			const current = get();
			if (current.simulatedNotice !== "release_downloading") {
				clearTimers();
				return;
			}
			const next = Math.min(100, current.simulatedProgress + 8);
			if (next >= 100) {
				clearTimers();
				set({
					simulatedNotice: "release_ready",
					simulatedProgress: 100,
				});
			} else {
				set({ simulatedProgress: next });
			}
		}, 180);
	},

	runSimulatedOtaApply: (onComplete) => {
		clearTimers();
		set({ simulatedNotice: "ota_applying", simulatedProgress: 0 });
		activeTimeout = setTimeout(() => {
			clearTimers();
			set({ simulatedNotice: "none", simulatedProgress: 0 });
			onComplete?.();
		}, 900);
	},

	resetSimulation: () => {
		clearTimers();
		set({ simulatedNotice: "none", simulatedProgress: 0 });
	},
}));
