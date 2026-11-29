/**
 * Toggles an ID in a bulk selection list without mutating the input array.
 */
export function toggleSelectionId(selectedIds: string[], id: string): string[] {
	return selectedIds.includes(id)
		? selectedIds.filter((existingId) => existingId !== id)
		: [...selectedIds, id];
}

/**
 * Returns a deduplicated array of all selectable IDs in first-seen order.
 */
export function selectAllIds(selectableIds: string[]): string[] {
	return Array.from(new Set(selectableIds));
}

/**
 * Removes selected IDs that are no longer present in `validIds`.
 * Preserves the original array reference when every selected ID remains valid.
 */
export function pruneSelectionIds(
	selectedIds: string[],
	validIds: Iterable<string>,
): string[] {
	if (selectedIds.length === 0) return selectedIds;
	const validSet = validIds instanceof Set ? validIds : new Set(validIds);
	const pruned = selectedIds.filter((id) => validSet.has(id));
	return pruned.length === selectedIds.length ? selectedIds : pruned;
}
