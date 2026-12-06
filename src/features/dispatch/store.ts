import { create } from "zustand";

import type { Post } from "@/features/posts/types";

interface DispatchComposerStore {
	isOpen: boolean;
	lastCreated: Post | null;
	openComposer: () => void;
	closeComposer: () => void;
	setLastCreated: (dispatch: Post | null) => void;
}

export const useDispatchComposerStore = create<DispatchComposerStore>(
	(set) => ({
		isOpen: false,
		lastCreated: null,
		openComposer: () => set({ isOpen: true }),
		closeComposer: () => set({ isOpen: false }),
		setLastCreated: (dispatch) => set({ lastCreated: dispatch }),
	}),
);
