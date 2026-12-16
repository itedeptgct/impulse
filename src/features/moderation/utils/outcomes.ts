import type {
	ModerationActionType,
	OutcomeNotificationPayload,
	ReportReason,
	ReportTargetType,
} from "../types";
import { getRestrictionMetaByAction, isRestrictAction } from "./restrictions";

const REASON_EXPLANATIONS: Record<ReportReason, string> = {
	spam: "it was flagged as spam or unsolicited promotion.",
	harassment: "it violated our community guidelines against harassment.",
	misinformation: "it was flagged for misleading or false information.",
	inappropriate:
		"it was flagged as inappropriate or conduct-violating content.",
	other: "it violated campus community guidelines.",
};

function getTargetLabel(targetType: ReportTargetType): string {
	return targetType === "post" ? "post" : "comment";
}

/**
 * Pure builder for reporter-facing moderation outcome notifications.
 * Intentionally never accepts or embeds internal moderator notes.
 */
export function buildReporterOutcomeNotification(params: {
	targetType: ReportTargetType;
	action: ModerationActionType;
	alsoRemovedContent?: boolean;
}): OutcomeNotificationPayload {
	const targetLabel = getTargetLabel(params.targetType);
	const data: Record<string, unknown> = {
		kind: "moderation_reporter_outcome",
		targetType: params.targetType,
		action: params.action,
		...(params.alsoRemovedContent ? { alsoRemovedContent: true } : {}),
	};

	if (isRestrictAction(params.action)) {
		const meta = getRestrictionMetaByAction(params.action);
		return {
			title: params.alsoRemovedContent
				? `Report Action: Removed & ${meta.compactLabel} Restriction`
				: `Report Action: ${meta.compactLabel} Restriction`,
			body: params.alsoRemovedContent
				? `Moderators reviewed the reported ${targetLabel}, removed it, and restricted the author for ${meta.durationText}.`
				: `Moderators reviewed the reported ${targetLabel} and restricted the author for ${meta.durationText}.`,
			data,
		};
	}

	switch (params.action) {
		case "dismiss":
			return {
				title: "Report Reviewed",
				body: `No guideline violation was found in the reported ${targetLabel}.`,
				data,
			};
		case "warn":
			return {
				title: "Report Action: Warning Issued",
				body: `Moderators reviewed the reported ${targetLabel} and warned the author.`,
				data,
			};
		case "remove_content":
			return {
				title: "Report Action: Content Removed",
				body: `Moderators reviewed the reported ${targetLabel} and removed it.`,
				data,
			};
	}
}

/**
 * Pure builder for reported-user-facing moderation outcome notifications.
 * Includes appeal metadata when action is not "dismiss" and never embeds internal moderator notes.
 */
export function buildReportedUserOutcomeNotification(params: {
	targetType: ReportTargetType;
	action: ModerationActionType;
	reason: ReportReason;
	publicExplanation?: string | null;
	actionId: string;
	postId?: string | null;
	commentId?: string | null;
	alsoRemovedContent?: boolean;
}): OutcomeNotificationPayload {
	const targetLabel = getTargetLabel(params.targetType);
	const explanation =
		params.publicExplanation?.trim() ||
		REASON_EXPLANATIONS[params.reason] ||
		REASON_EXPLANATIONS.other;

	const data: Record<string, unknown> = {
		kind: "moderation_subject_outcome",
		targetType: params.targetType,
		action: params.action,
		reason: params.reason,
		actionId: params.actionId,
		canAppeal: params.action !== "dismiss",
		...(params.alsoRemovedContent ? { alsoRemovedContent: true } : {}),
	};

	if (params.postId) {
		data.postId = params.postId;
	}
	if (params.commentId) {
		data.commentId = params.commentId;
	}

	if (isRestrictAction(params.action)) {
		const meta = getRestrictionMetaByAction(params.action);
		return {
			title: params.alsoRemovedContent
				? `Content Removed & Restricted (${meta.compactLabel})`
				: `Posting Restricted (${meta.compactLabel})`,
			body: params.alsoRemovedContent
				? `Your ${targetLabel} was removed and you received a ${meta.durationText} posting restriction: ${explanation}`
				: `${meta.label} posting restriction due to your ${targetLabel}: ${explanation}`,
			data,
		};
	}

	switch (params.action) {
		case "dismiss":
			return {
				title: "Report Dismissed",
				body: `A report on your ${targetLabel} was dismissed. No action was taken.`,
				data,
			};
		case "warn":
			return {
				title: "Community Warning",
				body: `Warning on your ${targetLabel}: ${explanation}`,
				data,
			};
		case "remove_content":
			return {
				title: "Content Removed",
				body: `Your ${targetLabel} was removed: ${explanation}`,
				data,
			};
	}
}

/**
 * Pure builder for moderation appeal decision notifications.
 */
export function buildAppealOutcomeNotification(params: {
	decision: "approved" | "rejected";
	reviewNote?: string | null;
	restrictionLifted?: boolean;
}): OutcomeNotificationPayload {
	const trimmedNote = params.reviewNote?.trim() || "";
	const restrictionLifted =
		params.decision === "approved" && Boolean(params.restrictionLifted);

	const data: Record<string, unknown> = {
		kind: "moderation_appeal_outcome",
		decision: params.decision,
		restriction_lifted: restrictionLifted,
	};

	if (params.decision === "approved") {
		const baseBody = restrictionLifted
			? "Your appeal was approved and your posting restriction has been lifted."
			: "Your moderation appeal was reviewed and approved.";

		return {
			title: "Appeal Approved",
			body: trimmedNote ? `${baseBody} Note: ${trimmedNote}` : baseBody,
			data,
		};
	}

	const baseBody = "Your moderation appeal was reviewed and denied.";
	return {
		title: "Appeal Denied",
		body: trimmedNote ? `${baseBody} Note: ${trimmedNote}` : baseBody,
		data,
	};
}

/**
 * Pure builder for early restriction-lifted notifications.
 * Intentionally never embeds internal moderator notes.
 */
export function buildRestrictionLiftedNotification(
	params: { moderatorNote?: string | null } = {},
): OutcomeNotificationPayload {
	void params;
	return {
		title: "Restriction Lifted",
		body: "Your temporary posting restriction has been lifted. You can post and comment again.",
		data: {
			kind: "moderation_restriction_lifted",
			action: "lift_restriction",
		},
	};
}
