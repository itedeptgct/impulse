import * as Updates from "expo-updates";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus, Platform } from "react-native";

import { toast } from "@/lib/toast";

import { useUpdateDevStore } from "./dev-store";
import { useUpdatePreferencesStore } from "./preferences-store";

const CHECK_COOLDOWN_MS = 5 * 60 * 1000;

export interface UseOtaUpdateResult {
	isUpdateReady: boolean;
	isApplying: boolean;
	isDownloading: boolean;
	downloadProgress?: number;
	applyUpdate: () => Promise<void>;
	dismiss: () => void;
}

export function useOtaUpdate(): UseOtaUpdateResult {
	const simulatedNotice = useUpdateDevStore((state) => state.simulatedNotice);
	const runSimulatedOtaApply = useUpdateDevStore(
		(state) => state.runSimulatedOtaApply,
	);
	const resetSimulation = useUpdateDevStore((state) => state.resetSimulation);
	const autoUpdatesEnabled = useUpdatePreferencesStore(
		(state) => state.autoUpdatesEnabled,
	);
	const isPrefsHydrated = useUpdatePreferencesStore(
		(state) => state.isHydrated,
	);

	const {
		isUpdateAvailable,
		isUpdatePending,
		isDownloading,
		isRestarting,
		downloadedUpdate,
		downloadProgress,
	} = Updates.useUpdates();

	const [dismissedKey, setDismissedKey] = useState<string | null>(null);
	const [isReloading, setIsReloading] = useState(false);

	const lastCheckAtRef = useRef<number>(0);
	const isCheckingRef = useRef(false);
	const isFetchingRef = useRef(false);

	const canUseUpdates =
		isPrefsHydrated &&
		autoUpdatesEnabled &&
		!__DEV__ &&
		Platform.OS !== "web" &&
		Updates.isEnabled;

	const fetchPendingUpdate = useCallback(async () => {
		if (!canUseUpdates || isFetchingRef.current) return;
		isFetchingRef.current = true;
		try {
			await Updates.fetchUpdateAsync();
		} catch {
			// Network or rate-limit failure; next foreground check will retry
		} finally {
			isFetchingRef.current = false;
		}
	}, [canUseUpdates]);

	const checkAndFetchUpdate = useCallback(
		async (force = false) => {
			if (!canUseUpdates || isCheckingRef.current || isUpdatePending) {
				return;
			}
			const now = Date.now();
			if (!force && now - lastCheckAtRef.current < CHECK_COOLDOWN_MS) {
				return;
			}
			isCheckingRef.current = true;
			lastCheckAtRef.current = now;
			try {
				const result = await Updates.checkForUpdateAsync();
				if (result.isAvailable) {
					await fetchPendingUpdate();
				}
			} catch {
				// Silently ignore transient offline / server errors
			} finally {
				isCheckingRef.current = false;
			}
		},
		[canUseUpdates, fetchPendingUpdate, isUpdatePending],
	);

	// Check on mount and whenever the app returns to foreground
	useEffect(() => {
		if (!canUseUpdates) return;

		void checkAndFetchUpdate(true);

		let previousState: AppStateStatus = AppState.currentState;
		const subscription = AppState.addEventListener(
			"change",
			(nextState) => {
				const returnedToForeground =
					previousState !== "active" && nextState === "active";
				previousState = nextState;
				if (returnedToForeground) {
					void checkAndFetchUpdate(false);
				}
			},
		);

		return () => {
			subscription.remove();
		};
	}, [canUseUpdates, checkAndFetchUpdate]);

	// If startup check detected an available update without finishing download, fetch it
	useEffect(() => {
		if (
			canUseUpdates &&
			isUpdateAvailable &&
			!isUpdatePending &&
			!isDownloading
		) {
			void fetchPendingUpdate();
		}
	}, [
		canUseUpdates,
		fetchPendingUpdate,
		isDownloading,
		isUpdateAvailable,
		isUpdatePending,
	]);

	const currentReadyKey = downloadedUpdate?.updateId ?? "pending";
	const isUpdateReady =
		canUseUpdates && isUpdatePending && dismissedKey !== currentReadyKey;

	const applyUpdate = useCallback(async () => {
		if (!canUseUpdates || isReloading || isRestarting) return;
		setIsReloading(true);
		try {
			await Updates.reloadAsync();
		} catch {
			setIsReloading(false);
			toast.error(
				"Could not restart right now. Close and reopen Impulse to apply the update.",
			);
		}
	}, [canUseUpdates, isReloading, isRestarting]);

	const dismiss = useCallback(() => {
		setDismissedKey(currentReadyKey);
	}, [currentReadyKey]);

	const isSimulatingOta =
		simulatedNotice === "ota_ready" || simulatedNotice === "ota_applying";

	const applySimulatedUpdate = useCallback(async () => {
		runSimulatedOtaApply(() => {
			toast.success("Simulated OTA reload triggered.", "Dev Preview");
		});
	}, [runSimulatedOtaApply]);

	if (isSimulatingOta) {
		return {
			isUpdateReady: true,
			isApplying: simulatedNotice === "ota_applying",
			isDownloading: false,
			downloadProgress: undefined,
			applyUpdate: applySimulatedUpdate,
			dismiss: resetSimulation,
		};
	}

	return {
		isUpdateReady,
		isApplying: isReloading || isRestarting,
		isDownloading,
		downloadProgress,
		applyUpdate,
		dismiss,
	};
}
