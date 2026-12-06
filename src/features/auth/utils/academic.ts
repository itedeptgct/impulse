import type { Course, YearLevel } from "../types";

export const YEAR_LEVEL_OPTIONS: readonly {
	value: YearLevel;
	shortLabel: string;
	longLabel: string;
}[] = [
	{ value: 1, shortLabel: "Y1", longLabel: "YEAR 1" },
	{ value: 2, shortLabel: "Y2", longLabel: "YEAR 2" },
	{ value: 3, shortLabel: "Y3", longLabel: "YEAR 3" },
	{ value: 4, shortLabel: "Y4", longLabel: "YEAR 4" },
	{ value: 5, shortLabel: "GRAD", longLabel: "GRADUATE" },
] as const;

export function formatYearLevel(
	yearLevel?: YearLevel | (number & {}) | null,
	style: "long" | "short" = "long",
): string | null {
	if (yearLevel === null || yearLevel === undefined) {
		return null;
	}
	const option = YEAR_LEVEL_OPTIONS.find((item) => item.value === yearLevel);
	if (!option) {
		return null;
	}
	return style === "short" ? option.shortLabel : option.longLabel;
}

export function formatAcademicLabel(
	profile?: {
		course?: Course | null;
		year_level?: YearLevel | (number & {}) | null;
		major?: string | null;
	} | null,
): string {
	return [
		profile?.course,
		formatYearLevel(profile?.year_level, "long"),
		!profile?.course && !profile?.year_level ? profile?.major : null,
	]
		.filter(Boolean)
		.join(" · ");
}

export function formatFullLegalName(
	firstName?: string | null,
	lastName?: string | null,
): string | null {
	const parts = [firstName?.trim(), lastName?.trim()].filter(
		(part): part is string => Boolean(part),
	);
	return parts.length > 0 ? parts.join(" ") : null;
}
