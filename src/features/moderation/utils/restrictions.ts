import type { ModerationActionType, ModerationAuditActionType } from "../types";

export type RestrictionDuration = "1h" | "6h" | "24h" | "3d" | "7d";

export type RestrictModerationActionType =
	| "restrict_1h"
	| "restrict_6h"
	| "restrict_24h"
	| "restrict_3d"
	| "restrict_7d";

export interface RestrictionDurationMeta {
	value: RestrictionDuration;
	action: RestrictModerationActionType;
	shortLabel: string;
	compactLabel: string;
	label: string;
	durationText: string;
	badgeLabel: string;
	ms: number;
	desc: string;
	isSevere: boolean;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const RESTRICTION_DURATIONS: readonly RestrictionDurationMeta[] = [
	{
		value: "1h",
		action: "restrict_1h",
		shortLabel: "1HR",
		compactLabel: "1H",
		label: "1 Hour",
		durationText: "1 hour",
		badgeLabel: "1H LOCK",
		ms: HOUR_MS,
		desc: "Brief timeout for minor spam or heated threads",
		isSevere: false,
	},
	{
		value: "6h",
		action: "restrict_6h",
		shortLabel: "6HRS",
		compactLabel: "6H",
		label: "6 Hours",
		durationText: "6 hours",
		badgeLabel: "6H LOCK",
		ms: 6 * HOUR_MS,
		desc: "Same-day cooldown for disruptive behavior",
		isSevere: false,
	},
	{
		value: "24h",
		action: "restrict_24h",
		shortLabel: "1DAY",
		compactLabel: "1D",
		label: "1 Day",
		durationText: "24 hours",
		badgeLabel: "1D LOCK",
		ms: DAY_MS,
		desc: "Standard 24-hour posting cooldown",
		isSevere: false,
	},
	{
		value: "3d",
		action: "restrict_3d",
		shortLabel: "3DAYS",
		compactLabel: "3D",
		label: "3 Days",
		durationText: "3 days",
		badgeLabel: "3D LOCK",
		ms: 3 * DAY_MS,
		desc: "Multi-day restriction for repeat offenses",
		isSevere: true,
	},
	{
		value: "7d",
		action: "restrict_7d",
		shortLabel: "1 WEEK",
		compactLabel: "1W",
		label: "1 Week",
		durationText: "7 days",
		badgeLabel: "1W LOCK",
		ms: 7 * DAY_MS,
		desc: "Extended suspension for severe or repeated violations",
		isSevere: true,
	},
] as const;

const META_BY_DURATION = new Map<RestrictionDuration, RestrictionDurationMeta>(
	RESTRICTION_DURATIONS.map((item) => [item.value, item]),
);

const META_BY_ACTION = new Map<
	RestrictModerationActionType,
	RestrictionDurationMeta
>(RESTRICTION_DURATIONS.map((item) => [item.action, item]));

export function isRestrictAction(
	action: ModerationActionType | ModerationAuditActionType | null | undefined,
): action is RestrictModerationActionType {
	return (
		action === "restrict_1h" ||
		action === "restrict_6h" ||
		action === "restrict_24h" ||
		action === "restrict_3d" ||
		action === "restrict_7d"
	);
}

export function getRestrictionMeta(
	duration: RestrictionDuration,
): RestrictionDurationMeta {
	return META_BY_DURATION.get(duration) ?? RESTRICTION_DURATIONS[2];
}

export function getRestrictionMetaByAction(
	action: RestrictModerationActionType,
): RestrictionDurationMeta {
	return META_BY_ACTION.get(action) ?? RESTRICTION_DURATIONS[2];
}

export function getLegacyFallbackRestrictAction(
	duration: RestrictionDuration,
): "restrict_24h" | "restrict_7d" {
	return duration === "7d" ? "restrict_7d" : "restrict_24h";
}
