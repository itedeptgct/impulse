import type { PlatformSettings, VerificationIntakeMode } from "../types";

export interface PlatformSettingsWritePayload {
	id: 1;
	verification_intake_mode: VerificationIntakeMode;
	updated_by: string | null;
	updated_at: string;
	auto_reject_reason?: string;
}

export interface PlatformSettingsWriteClient {
	from(table: "platform_settings"): {
		upsert(
			values: PlatformSettingsWritePayload,
			options: { onConflict: "id" },
		): {
			select(columns: string): {
				single(): PromiseLike<{ data: unknown; error: unknown }>;
			};
		};
	};
}

export function buildPlatformSettingsWritePayload(
	mode: VerificationIntakeMode,
	updatedBy: string | null,
	updatedAt: string,
	autoRejectReason?: string,
): PlatformSettingsWritePayload {
	const payload: PlatformSettingsWritePayload = {
		id: 1,
		verification_intake_mode: mode,
		updated_by: updatedBy,
		updated_at: updatedAt,
	};

	if (autoRejectReason !== undefined) {
		const trimmed = autoRejectReason.trim();
		if (trimmed) {
			payload.auto_reject_reason = trimmed;
		}
	}

	return payload;
}

export async function upsertPlatformSettings(
	client: PlatformSettingsWriteClient,
	payload: PlatformSettingsWritePayload,
): Promise<PlatformSettings> {
	const { data, error } = await client
		.from("platform_settings")
		.upsert(payload, { onConflict: "id" })
		.select(
			"id, verification_intake_mode, auto_reject_reason, updated_by, updated_at",
		)
		.single();

	if (error) throw error;
	return data as PlatformSettings;
}
