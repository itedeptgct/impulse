import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type AppStateStatus, Linking, Platform } from "react-native";

import { toast } from "@/lib/toast";

import {
	type AppBuildInfo,
	checkGitHubReleaseUpdate,
	type GitHubReleaseUpdateInfo,
	parseAppBuildInfo,
} from "./github-release";

const DISMISSED_RELEASE_STORAGE_KEY = "@impulse/dismissed-github-release";
const AUTO_CHECK_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export type ReleaseCheckResultStatus =
	| "update_available"
	| "up_to_date"
	| "development"
	| "error";

export interface UseGitHubReleaseUpdateResult {
	update: GitHubReleaseUpdateInfo | null;
	isVisible: boolean;
	isChecking: boolean;
	buildInfo: AppBuildInfo;
	checkNow: (force?: boolean) => Promise<ReleaseCheckResultStatus>;
	dismiss: () => Promise<void>;
	openDownload: () => Promise<void>;
}

export function useGitHubReleaseUpdate(
	autoCheck = true,
): UseGitHubReleaseUpdateResult {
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

	const lastCheckAtRef = useRef<number>(0);
	const isCheckingRef = useRef(false);

	const canAutoCheck =
		autoCheck &&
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

	const checkNow = useCallback(
		async (force = false): Promise<ReleaseCheckResultStatus> => {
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

	const openDownload = useCallback(async () => {
		if (!update) return;
		const targetUrl = update.downloadUrl || update.releaseUrl;
		try {
			await Linking.openURL(targetUrl);
		} catch {
			toast.error(
				"Could not open the GitHub release page right now.",
				"Open failed",
			);
		}
	}, [update]);

	const isVisible = Boolean(update) && update?.releaseKey !== dismissedKey;

	return {
		update,
		isVisible,
		isChecking,
		buildInfo,
		checkNow,
		dismiss,
		openDownload,
	};
}
