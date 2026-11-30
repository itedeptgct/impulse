export const AUTO_DECISION_EMAIL_WINDOW_MS = 10 * 60 * 1000;

export interface VerificationEmailRecord {
	id: string;
	user_id: string;
	status: string;
	rejection_reason: string | null;
	reviewed_by: string | null;
	reviewed_at: string | null;
}

export type SelfAutoDecisionValidationResult =
	| {
			allowed: true;
			status: "approved" | "rejected";
			rejectionReason: string | null;
	  }
	| {
			allowed: false;
			error: string;
	  };

export function validateSelfAutoDecisionEmail(params: {
	callerUserId: string;
	verificationIds: string[];
	verification: VerificationEmailRecord | undefined;
	nowMs?: number;
}): SelfAutoDecisionValidationResult {
	const {
		callerUserId,
		verificationIds,
		verification,
		nowMs = Date.now(),
	} = params;

	if (verificationIds.length !== 1 || !verification) {
		return {
			allowed: false,
			error: "Forbidden: Admin or moderator privileges required",
		};
	}

	if (verification.user_id !== callerUserId) {
		return {
			allowed: false,
			error: "Forbidden: Admin or moderator privileges required",
		};
	}

	if (
		verification.status !== "approved" &&
		verification.status !== "rejected"
	) {
		return {
			allowed: false,
			error: "Forbidden: Verification has not been auto-decided",
		};
	}

	if (verification.reviewed_by !== null) {
		return {
			allowed: false,
			error: "Forbidden: Admin or moderator privileges required",
		};
	}

	const reviewedAtMs = verification.reviewed_at
		? Date.parse(verification.reviewed_at)
		: Number.NaN;
	if (
		!Number.isFinite(reviewedAtMs) ||
		Math.abs(nowMs - reviewedAtMs) > AUTO_DECISION_EMAIL_WINDOW_MS
	) {
		return {
			allowed: false,
			error: "Forbidden: Auto-decision notification window expired",
		};
	}

	return {
		allowed: true,
		status: verification.status,
		rejectionReason: verification.rejection_reason,
	};
}
