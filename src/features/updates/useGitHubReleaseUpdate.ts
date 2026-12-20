import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type AppStateStatus, Linking, Platform } from "react-native";

import { toast } from "@/lib/toast";

import {
	downloadReleaseApk,
	getCachedApkFile,
	installApkFile,
	isDirectApkUrl,
} from "./apk-installer";
import { useUpdateDevStore } from "./dev-store";
import {
	type AppBuildInfo,
	checkGitHubReleaseUpdate,
	type GitHubReleaseUpdateInfo,
	parseAppBuildInfo,
} from "./github-release";
import { useUpdatePreferencesStore } from "./preferences-store";

const DISMISSED_RELEASE_STORAGE_KEY = "@impulse/dismissed-github-release";
const AUTO_CHECK_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export async function clearDismissedReleaseKey(): Promise<void> {
	try {
		await AsyncStorage.removeItem(DISMISSED_RELEASE_STORAGE_KEY);
	} catch {
		// Best-effort cache cleanup
	}
}

export type ReleaseCheckResultStatus =
	| "update_available"
	| "up_to_date"
	| "development"
	| "unsupported"
	| "error";

export type ApkDownloadStatus = "idle" | "downloading" | "ready" | "error";

export interface UseGitHubReleaseUpdateResult {
	update: GitHubReleaseUpdateInfo | null;
	isVisible: boolean;
	isChecking: boolean;
	buildInfo: AppBuildInfo;
	downloadStatus: ApkDownloadStatus;
	downloadProgress: number | null;
	isInstalling: boolean;
	checkNow: (force?: boolean) => Promise<ReleaseCheckResultStatus>;
	dismiss: () => Promise<void>;
	openDownload: () => Promise<void>;
}

export function useGitHubReleaseUpdate(
	autoCheck = true,
): UseGitHubReleaseUpdateResult {
	const simulatedNotice = useUpdateDevStore((state) => state.simulatedNotice);
	const simulatedChannel = useUpdateDevStore(
		(state) => state.simulatedChannel,
	);
	const simulatedProgress = useUpdateDevStore(
		(state) => state.simulatedProgress,
	);
	const runSimulatedDownload = useUpdateDevStore(
		(state) => state.runSimulatedDownload,
	);
	const resetSimulation = useUpdateDevStore((state) => state.resetSimulation);
	const autoUpdatesEnabled = useUpdatePreferencesStore(
		(state) => state.autoUpdatesEnabled,
	);
	const isPrefsHydrated = useUpdatePreferencesStore(
		(state) => state.isHydrated,
	);

	const expoConfig = Constants.expoConfig;
	const currentVersion = expoConfig?.version ?? "1.0.1";
	const extra = expoConfig?.extra as { appVariant?: string } | undefined;
	const scheme = expoConfig?.scheme;
	const isDevScheme = Array.isArray(scheme)
		? scheme.includes("impulse-dev")
		: scheme === "impulse-dev";
	const isDevelopmentBuild =
		__DEV__ ||
		extra?.appVariant === "development" ||
		isDevScheme ||
		expoConfig?.android?.package === "com.janleigh.impulse.dev";
	const buildInfo = useMemo(
		() =>
			parseAppBuildInfo(currentVersion, {
				isDevelopment: isDevelopmentBuild,
			}),
		[currentVersion, isDevelopmentBuild],
	);

	const [update, setUpdate] = useState<GitHubReleaseUpdateInfo | null>(null);
	const [dismissedKey, setDismissedKey] = useState<string | null>(null);
	const [isChecking, setIsChecking] = useState(false);
	const [downloadState, setDownloadState] = useState<{
		releaseKey: string;
		status: ApkDownloadStatus;
		progress: number | null;
	} | null>(null);
	const [isInstalling, setIsInstalling] = useState(false);

	const lastCheckAtRef = useRef<number>(0);
	const isCheckingRef = useRef(false);
	const mountedRef = useRef(true);
	const autoDownloadedKeysRef = useRef<Set<string>>(new Set());

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
		};
	}, []);

	const canAutoCheck =
		autoCheck &&
		isPrefsHydrated &&
		autoUpdatesEnabled &&
		!__DEV__ &&
		Platform.OS !== "web" &&
		buildInfo.channel !== "development";

	useEffect(() => {
		let cancelled = false;
		AsyncStorage.getItem(DISMISSED_RELEASE_STORAGE_KEY)
			.then((stored) => {
				if (!cancelled && stored) {
					setDismissedKey(stored);
				}
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}, []);

	const isVisible = Boolean(update) && update?.releaseKey !== dismissedKey;

	const cachedApkReady = useMemo(() => {
		if (
			!update ||
			Platform.OS !== "android" ||
			!isDirectApkUrl(update.downloadUrl)
		) {
			return false;
		}
		return Boolean(
			getCachedApkFile(update.releaseKey, update.assetSizeBytes),
		);
	}, [update]);

	const activeDownloadState =
		update && downloadState?.releaseKey === update.releaseKey
			? downloadState
			: null;

	const downloadStatus: ApkDownloadStatus = activeDownloadState
		? activeDownloadState.status
		: cachedApkReady
			? "ready"
			: "idle";

	const downloadProgress: number | null = activeDownloadState
		? activeDownloadState.progress
		: cachedApkReady
			? 100
			: null;

	const startInAppDownload = useCallback(
		async (targetUpdate: GitHubReleaseUpdateInfo) => {
			const releaseKey = targetUpdate.releaseKey;
			setDownloadState((prev) => ({
				releaseKey,
				status: "downloading",
				progress:
					prev?.releaseKey === releaseKey ? (prev.progress ?? 0) : 0,
			}));

			try {
				const file = await downloadReleaseApk({
					releaseKey,
					downloadUrl: targetUpdate.downloadUrl,
					expectedSizeBytes: targetUpdate.assetSizeBytes,
					onProgress: (percent) => {
						if (mountedRef.current) {
							setDownloadState({
								releaseKey,
								status: "downloading",
								progress: percent,
							});
						}
					},
				});
				if (mountedRef.current) {
					setDownloadState({
						releaseKey,
						status: "ready",
						progress: 100,
					});
				}
				return file;
			} catch {
				if (mountedRef.current) {
					setDownloadState({
						releaseKey,
						status: "error",
						progress: null,
					});
				}
				return null;
			}
		},
		[],
	);

	// Auto-download APK in background on Android when update banner is visible
	useEffect(() => {
		if (
			!autoCheck ||
			!isPrefsHydrated ||
			!autoUpdatesEnabled ||
			!isVisible ||
			!update ||
			Platform.OS !== "android" ||
			!isDirectApkUrl(update.downloadUrl) ||
			downloadStatus !== "idle"
		) {
			return;
		}

		if (autoDownloadedKeysRef.current.has(update.releaseKey)) {
			return;
		}
		autoDownloadedKeysRef.current.add(update.releaseKey);

		void startInAppDownload(update);
	}, [
		autoCheck,
		autoUpdatesEnabled,
		downloadStatus,
		isPrefsHydrated,
		isVisible,
		startInAppDownload,
		update,
	]);

	const checkNow = useCallback(
		async (force = false): Promise<ReleaseCheckResultStatus> => {
			if (Platform.OS === "web") {
				return "unsupported";
			}

			if (buildInfo.channel === "development") {
				return "development";
			}

			if (isCheckingRef.current) {
				return update ? "update_available" : "up_to_date";
			}

			const now = Date.now();
			if (
				!force &&
				now - lastCheckAtRef.current < AUTO_CHECK_COOLDOWN_MS
			) {
				return update ? "update_available" : "up_to_date";
			}

			isCheckingRef.current = true;
			lastCheckAtRef.current = now;
			setIsChecking(true);

			try {
				const found = await checkGitHubReleaseUpdate(currentVersion, {
					isDevelopment: isDevelopmentBuild,
				});
				setUpdate(found);
				if (force && found) {
					setDismissedKey((prev) =>
						prev === found.releaseKey ? null : prev,
					);
				}
				return found ? "update_available" : "up_to_date";
			} catch {
				return "error";
			} finally {
				isCheckingRef.current = false;
				setIsChecking(false);
			}
		},
		[buildInfo.channel, currentVersion, isDevelopmentBuild, update],
	);

	useEffect(() => {
		if (!canAutoCheck) return;

		let cancelled = false;

		const triggerBackgroundCheck = () => {
			if (
				buildInfo.channel === "development" ||
				isCheckingRef.current ||
				Date.now() - lastCheckAtRef.current < AUTO_CHECK_COOLDOWN_MS
			) {
				return;
			}
			isCheckingRef.current = true;
			lastCheckAtRef.current = Date.now();
			void checkGitHubReleaseUpdate(currentVersion, {
				isDevelopment: isDevelopmentBuild,
			})
				.then((found) => {
					if (!cancelled) {
						setUpdate(found);
					}
				})
				.catch(() => {
					// Best-effort background check
				})
				.finally(() => {
					isCheckingRef.current = false;
				});
		};

		triggerBackgroundCheck();

		let previousState: AppStateStatus = AppState.currentState;
		const subscription = AppState.addEventListener(
			"change",
			(nextState) => {
				const returnedToForeground =
					previousState !== "active" && nextState === "active";
				previousState = nextState;
				if (returnedToForeground) {
					triggerBackgroundCheck();
				}
			},
		);

		return () => {
			cancelled = true;
			subscription.remove();
		};
	}, [buildInfo.channel, canAutoCheck, currentVersion, isDevelopmentBuild]);

	const dismiss = useCallback(async () => {
		if (!update) return;
		const key = update.releaseKey;
		setDismissedKey(key);
		try {
			await AsyncStorage.setItem(DISMISSED_RELEASE_STORAGE_KEY, key);
		} catch {
			// Best-effort persistence
		}
	}, [update]);

	const openExternalUrl = useCallback(async (targetUrl: string) => {
		try {
			await Linking.openURL(targetUrl);
		} catch {
			toast.error(
				"Could not open the GitHub release page right now.",
				"Open failed",
			);
		}
	}, []);

	const openDownload = useCallback(async () => {
		if (!update) return;
		const targetUrl = update.downloadUrl || update.releaseUrl;

		if (Platform.OS === "android" && isDirectApkUrl(targetUrl)) {
			if (downloadStatus === "downloading" || isInstalling) {
				return;
			}

			const existingCached = getCachedApkFile(
				update.releaseKey,
				update.assetSizeBytes,
			);
			const apkFile =
				existingCached ?? (await startInAppDownload(update));

			if (!apkFile) {
				await openExternalUrl(targetUrl);
				return;
			}

			setIsInstalling(true);
			try {
				const launched = await installApkFile(apkFile);
				if (!launched) {
					await openExternalUrl(targetUrl);
				}
			} finally {
				if (mountedRef.current) {
					setIsInstalling(false);
				}
			}
			return;
		}

		await openExternalUrl(targetUrl);
	}, [
		downloadStatus,
		isInstalling,
		openExternalUrl,
		startInAppDownload,
		update,
	]);

	const simulatedUpdate = useMemo<GitHubReleaseUpdateInfo | null>(() => {
		if (
			simulatedNotice !== "release_stable" &&
			simulatedNotice !== "release_nightly" &&
			simulatedNotice !== "release_downloading" &&
			simulatedNotice !== "release_ready" &&
			simulatedNotice !== "release_error"
		) {
			return null;
		}
		const channel =
			simulatedNotice === "release_nightly"
				? "nightly"
				: simulatedNotice === "release_stable"
					? "stable"
					: simulatedChannel;

		return {
			channel,
			releaseKey: `dev-sim:${channel}`,
			versionLabel:
				channel === "nightly" ? "NIGHTLY · deadbee" : "v9.9.9",
			title:
				channel === "nightly"
					? "Nightly Preview Build"
					: "Impulse 9.9.9",
			releaseUrl: "https://github.com/itedeptgct/impulse/releases",
			downloadUrl:
				"https://github.com/itedeptgct/impulse/releases/download/v9.9.9/impulse-preview.apk",
			assetSizeBytes: 87_765_811,
			publishedAt: null,
		};
	}, [simulatedChannel, simulatedNotice]);

	const handleSimulatedOpenDownload = useCallback(async () => {
		if (!simulatedUpdate) return;
		if (simulatedNotice === "release_downloading") return;
		if (simulatedNotice === "release_ready") {
			toast.success(
				"Simulated Android APK installer launched.",
				"Dev Preview",
			);
			return;
		}
		runSimulatedDownload(simulatedUpdate.channel);
	}, [runSimulatedDownload, simulatedNotice, simulatedUpdate]);

	const handleSimulatedDismiss = useCallback(async () => {
		resetSimulation();
	}, [resetSimulation]);

	if (simulatedUpdate) {
		const simStatus: ApkDownloadStatus =
			simulatedNotice === "release_downloading"
				? "downloading"
				: simulatedNotice === "release_ready"
					? "ready"
					: simulatedNotice === "release_error"
						? "error"
						: "idle";
		const simProgress =
			simStatus === "downloading"
				? simulatedProgress
				: simStatus === "ready"
					? 100
					: null;

		return {
			update: simulatedUpdate,
			isVisible: true,
			isChecking,
			buildInfo,
			downloadStatus: simStatus,
			downloadProgress: simProgress,
			isInstalling: false,
			checkNow,
			dismiss: handleSimulatedDismiss,
			openDownload: handleSimulatedOpenDownload,
		};
	}

	return {
		update,
		isVisible,
		isChecking,
		buildInfo,
		downloadStatus,
		downloadProgress,
		isInstalling,
		checkNow,
		dismiss,
		openDownload,
	};
}
