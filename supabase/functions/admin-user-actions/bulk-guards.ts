export interface BulkDeleteProfile {
	id: string;
	username?: string | null;
	email?: string | null;
	role?: string | null;
}

export interface PartitionBulkDeleteParams {
	callerId: string;
	requestedIds: string[];
	profiles: BulkDeleteProfile[];
	approvedUserIds: Set<string>;
	onlyUnverified: boolean;
}

export interface PartitionBulkDeleteResult {
	eligibleIds: string[];
	skippedIds: string[];
}

export function partitionBulkDeleteTargets(
	params: PartitionBulkDeleteParams,
): PartitionBulkDeleteResult {
	const {
		callerId,
		requestedIds,
		profiles,
		approvedUserIds,
		onlyUnverified,
	} = params;

	const profileById = new Map<string, BulkDeleteProfile>();
	for (const profile of profiles) {
		profileById.set(profile.id, profile);
	}

	const seen = new Set<string>();
	const eligibleIds: string[] = [];
	const skippedIds: string[] = [];

	for (const rawId of requestedIds) {
		const id = typeof rawId === "string" ? rawId.trim() : "";
		if (!id || seen.has(id)) {
			continue;
		}
		seen.add(id);

		const profile = profileById.get(id);
		const isSelf = id === callerId;
		const isHausmaster =
			profile?.email?.trim().toLowerCase() === "support@impulse.rocks";
		const isAdmin = profile?.role === "admin";
		const isProtectedVerified = onlyUnverified && approvedUserIds.has(id);

		if (isSelf || isHausmaster || isAdmin || isProtectedVerified) {
			skippedIds.push(id);
		} else {
			eligibleIds.push(id);
		}
	}

	return { eligibleIds, skippedIds };
}

export interface PurgeUsersFromR2Params {
	targetUserIds: string[];
	authHeader: string;
	r2WorkerUrl: string;
	fetchImpl?: typeof fetch;
}

export interface PurgeUsersFromR2Result {
	ok: boolean;
	warning?: string;
}

export async function purgeUsersFromR2(
	params: PurgeUsersFromR2Params,
): Promise<PurgeUsersFromR2Result> {
	const {
		targetUserIds,
		authHeader,
		r2WorkerUrl,
		fetchImpl = fetch,
	} = params;

	if (targetUserIds.length === 0) {
		return { ok: true };
	}

	const trimmedBaseUrl = r2WorkerUrl.trim().replace(/\/+$/, "");
	if (!trimmedBaseUrl) {
		return {
			ok: true,
			warning:
				"R2_WORKER_URL is not configured; skipped R2 object cleanup",
		};
	}

	try {
		const response = await fetchImpl(
			`${trimmedBaseUrl}/admin/user-objects`,
			{
				method: "DELETE",
				headers: {
					Authorization: authHeader,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ targetUserIds }),
			},
		);

		if (!response.ok) {
			let detail = "";
			try {
				const data = (await response.json()) as { error?: unknown };
				if (typeof data?.error === "string" && data.error.trim()) {
					detail = `: ${data.error.trim()}`;
				}
			} catch {
				// Ignore non-JSON error body
			}
			return {
				ok: false,
				warning: `R2 cleanup failed with status ${response.status}${detail}`,
			};
		}

		return { ok: true };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return {
			ok: false,
			warning: `R2 cleanup request failed: ${message}`,
		};
	}
}
