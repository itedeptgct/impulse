export const WEB_BREAKPOINTS = {
	tablet: 768,
	desktop: 1024,
	wide: 1280,
} as const;

export const LAYOUT_WIDTHS = {
	sidebarExpanded: 275,
	sidebarCompact: 72,
	rightRail: 350,
	shellMaxWidth: 1440,
	feedColumn: 760,
	contentStandard: 780,
	contentWide: 1204,
	authCard: 460,
} as const;

export interface ResponsiveLayoutState {
	width: number;
	height: number;
	isWeb: boolean;
	/** Phone-sized web browser (< 768px) or native mobile. */
	isCompactViewport: boolean;
	/** Tablet or desktop viewport (>= 768px) on any platform (native tablet or web). */
	isWideViewport: boolean;
	/** Tablet-sized web viewport (768px - 1023px): shows compact icon rail. */
	isTabletWeb: boolean;
	/** Desktop-sized web viewport (>= 1024px): shows full sidebar. */
	isDesktopWeb: boolean;
	/** Wide desktop viewport (>= 1280px): enough room for framed gutters. */
	isWideWeb: boolean;
	/** True when the persistent left navigation rail/sidebar should be shown. */
	showDesktopNav: boolean;
}

const STANDALONE_ROUTE_PREFIXES = [
	"/onboarding",
	"/sign-in",
	"/sign-up",
	"/reset-password",
	"/verification-pending",
	"/verification-rejected",
	"/auth/callback",
] as const;

const WORKSPACE_ROUTE_PREFIXES = ["/admin", "/messages"] as const;

export function isStandaloneWebRoute(pathname: string): boolean {
	return STANDALONE_ROUTE_PREFIXES.some(
		(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
	);
}

export function isWorkspaceWebRoute(pathname: string): boolean {
	return WORKSPACE_ROUTE_PREFIXES.some(
		(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
	);
}

export const isWideWebRoute = isWorkspaceWebRoute;

export function getResponsiveLayoutState(
	platformOS: string,
	width: number,
	height: number,
): ResponsiveLayoutState {
	const isWeb = platformOS === "web";
	const isWideViewport = width >= WEB_BREAKPOINTS.tablet;
	const showDesktopNav = isWeb && width >= WEB_BREAKPOINTS.tablet;
	const isTabletWeb =
		isWeb &&
		width >= WEB_BREAKPOINTS.tablet &&
		width < WEB_BREAKPOINTS.desktop;
	const isDesktopWeb = isWeb && width >= WEB_BREAKPOINTS.desktop;
	const isWideWeb = isWeb && width >= WEB_BREAKPOINTS.wide;
	const isCompactViewport = !showDesktopNav;

	return {
		width,
		height,
		isWeb,
		isCompactViewport,
		isWideViewport,
		isTabletWeb,
		isDesktopWeb,
		isWideWeb,
		showDesktopNav,
	};
}
