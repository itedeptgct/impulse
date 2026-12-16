export function getExcludedUserIds(
	blockedIds: readonly string[],
	blockedByIds: readonly string[],
): Set<string> {
	const excluded = new Set<string>();
	for (const id of blockedIds) {
		if (id) excluded.add(id);
	}
	for (const id of blockedByIds) {
		if (id) excluded.add(id);
	}
	return excluded;
}

export function isUserExcluded(
	userId: string | null | undefined,
	blockedIds: readonly string[],
	blockedByIds: readonly string[],
): boolean {
	if (!userId) return false;
	return blockedIds.includes(userId) || blockedByIds.includes(userId);
}
