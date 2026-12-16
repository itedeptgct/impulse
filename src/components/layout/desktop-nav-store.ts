import { Platform } from "react-native";
import { create } from "zustand";

const STORAGE_KEY = "impulse_desktop_sidebar_collapsed";

function readInitialCollapsedState(): boolean {
	if (Platform.OS !== "web" || typeof window === "undefined") {
		return false;
	}
	try {
		return window.localStorage.getItem(STORAGE_KEY) === "1";
	} catch {
		return false;
	}
}

function writeCollapsedState(collapsed: boolean): void {
	if (Platform.OS !== "web" || typeof window === "undefined") {
		return;
	}
	try {
		window.localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
	} catch {
		// Ignore storage quota or private browsing errors
	}
}

interface DesktopNavStore {
	isCollapsed: boolean;
	toggleCollapsed: () => void;
	setCollapsed: (collapsed: boolean) => void;
}

export const useDesktopNavStore = create<DesktopNavStore>((set) => ({
	isCollapsed: readInitialCollapsedState(),
	toggleCollapsed: () =>
		set((state) => {
			const next = !state.isCollapsed;
			writeCollapsedState(next);
			return { isCollapsed: next };
		}),
	setCollapsed: (collapsed) => {
		writeCollapsedState(collapsed);
		set({ isCollapsed: collapsed });
	},
}));
