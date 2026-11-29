export interface VerificationIdsBody {
	verificationId?: unknown;
	verificationIds?: unknown;
}

export function normalizeVerificationIds(
	body: VerificationIdsBody,
	maxBatch = 50,
): string[] {
	const seen = new Set<string>();
	const result: string[] = [];

	const addCandidate = (value: unknown) => {
		if (typeof value !== "string") return;
		const trimmed = value.trim();
		if (!trimmed || seen.has(trimmed)) return;
		seen.add(trimmed);
		result.push(trimmed);
	};

	if (body && typeof body === "object") {
		if (body.verificationId !== undefined) {
			addCandidate(body.verificationId);
		}
		if (Array.isArray(body.verificationIds)) {
			for (const item of body.verificationIds) {
				addCandidate(item);
			}
		}
	}

	if (result.length > maxBatch) {
		throw new Error(
			`Cannot send more than ${maxBatch} verification emails per batch`,
		);
	}

	return result;
}
