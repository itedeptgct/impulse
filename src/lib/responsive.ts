import { Platform, useWindowDimensions } from "react-native";

import {
	getResponsiveLayoutState,
	type ResponsiveLayoutState,
} from "./responsive-utils";

export {
	getResponsiveLayoutState,
	isStandaloneWebRoute,
	isWideWebRoute,
	isWorkspaceWebRoute,
	LAYOUT_WIDTHS,
	WEB_BREAKPOINTS,
	type ResponsiveLayoutState,
} from "./responsive-utils";

export function useResponsiveLayout(): ResponsiveLayoutState {
	const { width, height } = useWindowDimensions();
	return getResponsiveLayoutState(Platform.OS, width, height);
}
