import { create } from "zustand";

interface FloatingTabBarStore {
	dockHeight: number;
	setDockHeight: (height: number) => void;
}

export const useFloatingTabBarStore = create<FloatingTabBarStore>((set) => ({
	dockHeight: 0,
	setDockHeight: (height) => {
		const rounded = Math.max(0, Math.round(height));
		set((state) =>
			state.dockHeight === rounded ? state : { dockHeight: rounded },
		);
	},
}));

export function useFloatingTabBarHeight(): number {
	return useFloatingTabBarStore((state) => state.dockHeight);
}
