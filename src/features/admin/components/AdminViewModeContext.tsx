import AsyncStorage from "@react-native-async-storage/async-storage";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";

import {
	type AdminViewMode,
	AdminViewModeContext,
} from "../hooks/useAdminViewMode";

const STORAGE_KEY = "@impulse/admin-view-mode";

export function AdminViewModeProvider({ children }: { children: ReactNode }) {
	const [viewMode, setViewModeState] = useState<AdminViewMode>("grid");

	useEffect(() => {
		let cancelled = false;
		void AsyncStorage.getItem(STORAGE_KEY)
			.then((stored) => {
				if (!cancelled && (stored === "grid" || stored === "list")) {
					setViewModeState(stored);
				}
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}, []);

	const setViewMode = useCallback((mode: AdminViewMode) => {
		setViewModeState(mode);
		void AsyncStorage.setItem(STORAGE_KEY, mode).catch(() => {});
	}, []);

	const value = useMemo(
		() => ({ viewMode, setViewMode }),
		[viewMode, setViewMode],
	);

	return (
		<AdminViewModeContext.Provider value={value}>
			{children}
		</AdminViewModeContext.Provider>
	);
}
