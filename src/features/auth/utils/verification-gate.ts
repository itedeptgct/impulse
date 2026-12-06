import type { Session } from "@supabase/supabase-js";

import type { IdVerification, Profile, UserRole } from "../types";

export type VerificationAccessState =
	| "unauthenticated"
	| "loading"
	| "sync_error"
	| "pending"
	| "rejected"
	| "approved";

export function isStaffRole(role?: UserRole | (string & {}) | null): boolean {
	return role === "admin" || role === "mod" || role === "house_mod";
}

export function resolveVerificationAccess(params: {
	session: Session | null;
	isLoading: boolean;
	loadedUserId: string | null;
	syncError: string | null;
	profile: Profile | null;
	verification: IdVerification | null;
}): VerificationAccessState {
	const {
		session,
		isLoading,
		loadedUserId,
		syncError,
		profile,
		verification,
	} = params;

	if (isLoading) {
		return "loading";
	}

	if (!session) {
		return "unauthenticated";
	}

	if (loadedUserId !== session.user.id) {
		return syncError ? "sync_error" : "loading";
	}

	if (isStaffRole(profile?.role)) {
		return "approved";
	}

	if (verification?.status === "approved") {
		return "approved";
	}

	if (verification?.status === "rejected") {
		return "rejected";
	}

	return "pending";
}

export function getPostAuthRoute(
	state: VerificationAccessState,
):
	| "/(tabs)"
	| "/(auth)/verification-pending"
	| "/(auth)/verification-rejected"
	| "/(onboarding)/onboarding" {
	switch (state) {
		case "approved":
			return "/(tabs)";
		case "rejected":
			return "/(auth)/verification-rejected";
		case "pending":
			return "/(auth)/verification-pending";
		case "unauthenticated":
			return "/(onboarding)/onboarding";
		default:
			return "/(tabs)";
	}
}

export function isRouteAllowedWhileUnverified(pathname: string): boolean {
	if (!pathname) return false;
	return (
		pathname === "/verification-pending" ||
		pathname.startsWith("/verification-pending/") ||
		pathname === "/verification-rejected" ||
		pathname.startsWith("/verification-rejected/") ||
		pathname.includes("sign-up") ||
		pathname.includes("reset-password") ||
		pathname === "/auth/callback" ||
		pathname.startsWith("/auth/callback/") ||
		pathname === "/legal" ||
		pathname.startsWith("/legal/")
	);
}
