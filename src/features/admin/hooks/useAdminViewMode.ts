import { createContext, useContext } from "react";

export type AdminViewMode = "grid" | "list";

export interface AdminViewModeContextValue {
	viewMode: AdminViewMode;
	setViewMode: (mode: AdminViewMode) => void;
}

export const AdminViewModeContext = createContext<AdminViewModeContextValue>({
	viewMode: "grid",
	setViewMode: () => {},
});

export function useAdminViewMode(): AdminViewModeContextValue {
	return useContext(AdminViewModeContext);
}
