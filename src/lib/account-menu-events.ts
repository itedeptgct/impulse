import { create } from "zustand";

interface AccountMenuState {
	isOpen: boolean;
	setOpen: (open: boolean) => void;
	openMenu: () => void;
}

export const useAccountMenuStore = create<AccountMenuState>((set) => ({
	isOpen: false,
	setOpen: (open) => set({ isOpen: open }),
	openMenu: () => set({ isOpen: true }),
}));
