import type { Profile } from "@auth/types";
import { router } from "expo-router";

import { getGuildInfo } from "@/features/guilds/constants";
import { toast } from "@/lib/toast";

import { getSpecialMentionMeta } from "./mentions";

export function handleSpecialMentionPress(
	rawHandle: string,
	profile: Pick<Profile, "role" | "guild"> | null | undefined,
): void {
	const meta = getSpecialMentionMeta(rawHandle);
	if (!meta || !meta.guild) return;

	const canViewHouseFeed =
		profile?.role === "admin" ||
		profile?.role === "mod" ||
		profile?.guild === meta.guild;

	if (canViewHouseFeed) {
		router.push(`/(tabs)?guild=${meta.guild}` as never);
		return;
	}

	const guildInfo = getGuildInfo(meta.guild);
	const name = guildInfo?.name ?? meta.title;
	toast.info(
		`${name} House`,
		`Only ${name} members and staff can view this house feed.`,
	);
}
