import type { AccountType } from "@auth/types";

export const DEFAULT_AUTO_REJECT_REASON =
	"New verifications are currently paused. Please try again later.";

export const VERIFICATION_REJECTION_PRESETS: readonly string[] = [
	"Photo is too blurry, unreadable, or obscured.",
	"Submitted ID has expired or is no longer valid.",
	"Name on submitted ID does not match account legal name.",
	"Document is not an official Garcia College of Technology (GCT) Student or Faculty ID.",
	"Selected account type does not match submitted Garcia College of Technology ID.",
	"ID card edges are cropped; full document must be visible.",
];

export function normalizeVerificationAccountType(
	value?: string | null,
): AccountType {
	return value === "instructor" ? "instructor" : "student";
}
