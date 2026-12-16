import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { partitionBulkDeleteTargets, purgeUsersFromR2 } from "./bulk-guards.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
	Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const R2_WORKER_URL = Deno.env.get("R2_WORKER_URL") ?? "";

const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const corsHeaders: Record<string, string> = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers":
		"authorization, x-client-info, apikey, content-type",
	"Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			...corsHeaders,
			"Content-Type": "application/json",
		},
	});
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[A-Za-z0-9_]+$/;
const RESERVED_USERNAMES = new Set([
	"everyone",
	"octagram",
	"chameleon",
	"bluejays",
	"blue_jays",
]);
const MAX_LEGAL_NAME_LENGTH = 50;

function parseOptionalLegalName(
	value: unknown,
	fieldLabel: string,
): { provided: boolean; value?: string | null; error?: string } {
	if (value === undefined) {
		return { provided: false };
	}
	if (value === null) {
		return { provided: true, value: null };
	}
	if (typeof value !== "string") {
		return {
			provided: true,
			error: `${fieldLabel} must be a string or null`,
		};
	}
	const trimmed = value.trim();
	if (trimmed.length > MAX_LEGAL_NAME_LENGTH) {
		return {
			provided: true,
			error: `${fieldLabel} cannot exceed ${MAX_LEGAL_NAME_LENGTH} characters`,
		};
	}
	return {
		provided: true,
		value: trimmed.length > 0 ? trimmed : null,
	};
}

export async function handleAdminUserActions(
	request: Request,
	adminClient = supabaseAdmin,
): Promise<Response> {
	if (request.method === "OPTIONS") {
		return new Response("ok", { headers: corsHeaders });
	}

	if (request.method !== "POST") {
		return jsonResponse({ error: "Method Not Allowed" }, 405);
	}

	const authHeader = request.headers.get("Authorization") ?? "";
	const match = authHeader.match(/^Bearer\s+(.+)$/i);
	const jwt = match ? match[1].trim() : "";

	if (!jwt) {
		return jsonResponse(
			{ error: "Unauthorized: Missing bearer token" },
			401,
		);
	}

	const { data: userData, error: userError } =
		await adminClient.auth.getUser(jwt);
	if (userError || !userData?.user?.id) {
		return jsonResponse(
			{ error: "Unauthorized: Invalid or expired token" },
			401,
		);
	}

	const callerId = userData.user.id;

	const { data: callerProfile, error: profileQueryError } = await adminClient
		.from("profiles")
		.select("role")
		.eq("id", callerId)
		.maybeSingle();

	if (profileQueryError || !callerProfile || callerProfile.role !== "admin") {
		return jsonResponse(
			{ error: "Forbidden: Admin privileges required" },
			403,
		);
	}

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return jsonResponse({ error: "Invalid JSON payload" }, 400);
	}

	if (!body || typeof body !== "object") {
		return jsonResponse({ error: "Invalid request payload" }, 400);
	}

	const action = body.action;
	const normalizedAuthHeader = `Bearer ${jwt}`;

	if (action === "delete_user") {
		const targetUserId = body.targetUserId;
		if (typeof targetUserId !== "string" || !targetUserId.trim()) {
			return jsonResponse({ error: "targetUserId is required" }, 400);
		}

		const trimmedTargetId = targetUserId.trim();
		if (trimmedTargetId === callerId) {
			return jsonResponse(
				{ error: "Admins cannot delete their own account" },
				400,
			);
		}

		const [
			{ data: targetProfile, error: targetProfileError },
			{ data: targetPrivate, error: targetPrivateError },
		] = await Promise.all([
			adminClient
				.from("profiles")
				.select("username, role")
				.eq("id", trimmedTargetId)
				.maybeSingle(),
			adminClient
				.from("private_profiles")
				.select("email")
				.eq("user_id", trimmedTargetId)
				.maybeSingle(),
		]);

		if (targetProfileError) {
			return jsonResponse({ error: targetProfileError.message }, 500);
		}
		if (targetPrivateError) {
			return jsonResponse({ error: targetPrivateError.message }, 500);
		}

		if (
			targetPrivate?.email?.trim().toLowerCase() ===
				"support@impulse.rocks" ||
			targetProfile?.role === "admin"
		) {
			return jsonResponse(
				{ error: "Cannot delete protected administrator accounts" },
				403,
			);
		}

		const onlyUnverified = body.onlyUnverified === true;
		if (onlyUnverified) {
			const { data: approvedRows, error: approvedError } =
				await adminClient
					.from("id_verifications")
					.select("id")
					.eq("user_id", trimmedTargetId)
					.eq("status", "approved")
					.limit(1);

			if (approvedError) {
				return jsonResponse({ error: approvedError.message }, 500);
			}

			if (approvedRows && approvedRows.length > 0) {
				return jsonResponse(
					{
						error: "Cannot delete an account with an approved verification",
					},
					409,
				);
			}
		}

		const r2Result = await purgeUsersFromR2({
			targetUserIds: [trimmedTargetId],
			authHeader: normalizedAuthHeader,
			r2WorkerUrl: R2_WORKER_URL,
		});

		const { error: deleteError } =
			await adminClient.auth.admin.deleteUser(trimmedTargetId);
		if (deleteError) {
			const status = (deleteError as { status?: number }).status ?? 500;
			return jsonResponse(
				{ error: deleteError.message },
				status >= 400 && status < 600 ? status : 500,
			);
		}

		return jsonResponse(
			{
				success: true,
				...(r2Result.warning ? { r2Warning: r2Result.warning } : {}),
			},
			200,
		);
	}

	if (action === "bulk_delete_users") {
		const rawTargetUserIds = body.targetUserIds;
		if (!Array.isArray(rawTargetUserIds)) {
			return jsonResponse(
				{ error: "targetUserIds must be an array" },
				400,
			);
		}

		const seenIds = new Set<string>();
		const requestedIds: string[] = [];
		for (const rawId of rawTargetUserIds) {
			if (typeof rawId !== "string") continue;
			const trimmed = rawId.trim();
			if (!trimmed || seenIds.has(trimmed)) continue;
			seenIds.add(trimmed);
			requestedIds.push(trimmed);
		}

		if (requestedIds.length === 0 || requestedIds.length > 50) {
			return jsonResponse(
				{
					error: "targetUserIds must contain between 1 and 50 user IDs",
				},
				400,
			);
		}

		const onlyUnverified = body.onlyUnverified === true;

		const [
			{ data: profilesData, error: profilesError },
			{ data: privateProfilesData, error: privateProfilesError },
		] = await Promise.all([
			adminClient
				.from("profiles")
				.select("id, username, role")
				.in("id", requestedIds),
			adminClient
				.from("private_profiles")
				.select("user_id, email")
				.in("user_id", requestedIds),
		]);

		if (profilesError) {
			return jsonResponse({ error: profilesError.message }, 500);
		}
		if (privateProfilesError) {
			return jsonResponse({ error: privateProfilesError.message }, 500);
		}

		const emailByUserId = new Map<string, string | null>(
			(
				(privateProfilesData ?? []) as Array<{
					user_id: string;
					email?: string | null;
				}>
			).map((row) => [row.user_id, row.email ?? null]),
		);

		let approvedUserIds = new Set<string>();
		if (onlyUnverified) {
			const { data: approvedRows, error: approvedError } =
				await adminClient
					.from("id_verifications")
					.select("user_id")
					.in("user_id", requestedIds)
					.eq("status", "approved");

			if (approvedError) {
				return jsonResponse({ error: approvedError.message }, 500);
			}

			approvedUserIds = new Set(
				(approvedRows ?? []).map(
					(row: { user_id: string }) => row.user_id,
				),
			);
		}

		const { eligibleIds, skippedIds } = partitionBulkDeleteTargets({
			callerId,
			requestedIds,
			profiles: (
				(profilesData ?? []) as Array<{
					id: string;
					username?: string | null;
					role?: string | null;
				}>
			).map((p) => ({
				...p,
				email: emailByUserId.get(p.id) ?? null,
			})),
			approvedUserIds,
			onlyUnverified,
		});

		const r2Warnings: string[] = [];
		if (eligibleIds.length > 0) {
			const r2Result = await purgeUsersFromR2({
				targetUserIds: eligibleIds,
				authHeader: normalizedAuthHeader,
				r2WorkerUrl: R2_WORKER_URL,
			});
			if (r2Result.warning) {
				r2Warnings.push(r2Result.warning);
			}
		}

		const deletedIds: string[] = [];
		const failed: Array<{ userId: string; error: string }> = [];
		const DELETE_CONCURRENCY = 5;

		for (let i = 0; i < eligibleIds.length; i += DELETE_CONCURRENCY) {
			const batch = eligibleIds.slice(i, i + DELETE_CONCURRENCY);
			const results = await Promise.all(
				batch.map(async (userId) => {
					const { error: deleteError } =
						await adminClient.auth.admin.deleteUser(userId);
					return { userId, deleteError };
				}),
			);
			for (const { userId, deleteError } of results) {
				if (deleteError) {
					failed.push({ userId, error: deleteError.message });
				} else {
					deletedIds.push(userId);
				}
			}
		}

		return jsonResponse(
			{
				success: true,
				deletedIds,
				skippedIds,
				failed,
				r2Warnings,
			},
			200,
		);
	}

	if (action === "update_user" || action === "update_user_account") {
		const targetUserId = body.targetUserId;
		if (typeof targetUserId !== "string" || !targetUserId.trim()) {
			return jsonResponse({ error: "targetUserId is required" }, 400);
		}

		const trimmedTargetId = targetUserId.trim();
		const { username, email, password, firstName, lastName } = body as {
			username?: unknown;
			email?: unknown;
			password?: unknown;
			firstName?: unknown;
			lastName?: unknown;
		};

		if (
			username === undefined &&
			email === undefined &&
			password === undefined &&
			firstName === undefined &&
			lastName === undefined
		) {
			return jsonResponse(
				{
					error: "At least one of username, email, password, firstName, or lastName must be provided",
				},
				400,
			);
		}

		let trimmedUsername: string | undefined;
		if (username !== undefined) {
			if (typeof username !== "string") {
				return jsonResponse(
					{ error: "Username must be a string" },
					400,
				);
			}
			trimmedUsername = username.trim();
			if (
				trimmedUsername.length < 1 ||
				trimmedUsername.length > 20 ||
				!USERNAME_REGEX.test(trimmedUsername)
			) {
				return jsonResponse(
					{
						error: "Username must be between 1 and 20 characters and contain only letters, numbers, and underscores",
					},
					400,
				);
			}
			if (RESERVED_USERNAMES.has(trimmedUsername.toLowerCase())) {
				return jsonResponse(
					{
						error: "This username is reserved for a special mention.",
					},
					400,
				);
			}
		}

		const authUpdates: { email?: string; password?: string } = {};

		if (email !== undefined) {
			if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
				return jsonResponse({ error: "Invalid email format" }, 400);
			}
			authUpdates.email = email.trim();
		}

		if (password !== undefined) {
			if (typeof password !== "string" || password.length < 6) {
				return jsonResponse(
					{ error: "Password must be at least 6 characters" },
					400,
				);
			}
			authUpdates.password = password;
		}

		const parsedFirstName = parseOptionalLegalName(firstName, "First name");
		if (parsedFirstName.error) {
			return jsonResponse({ error: parsedFirstName.error }, 400);
		}

		const parsedLastName = parseOptionalLegalName(lastName, "Last name");
		if (parsedLastName.error) {
			return jsonResponse({ error: parsedLastName.error }, 400);
		}

		if (trimmedUsername !== undefined) {
			const { error: updateProfileError } = await adminClient
				.from("profiles")
				.update({ username: trimmedUsername })
				.eq("id", trimmedTargetId);

			if (updateProfileError) {
				if (updateProfileError.code === "23505") {
					return jsonResponse(
						{ error: "Username is already taken" },
						409,
					);
				}
				return jsonResponse({ error: updateProfileError.message }, 400);
			}
		}

		if (Object.keys(authUpdates).length > 0) {
			const { error: authError } =
				await adminClient.auth.admin.updateUserById(
					trimmedTargetId,
					authUpdates,
				);

			if (authError) {
				const status = (authError as { status?: number }).status ?? 400;
				return jsonResponse(
					{ error: authError.message },
					status >= 400 && status < 600 ? status : 400,
				);
			}
		}

		const privateProfileUpdates: {
			email?: string;
			first_name?: string | null;
			last_name?: string | null;
		} = {};
		if (authUpdates.email) {
			privateProfileUpdates.email = authUpdates.email;
		}
		if (parsedFirstName.provided) {
			privateProfileUpdates.first_name = parsedFirstName.value ?? null;
		}
		if (parsedLastName.provided) {
			privateProfileUpdates.last_name = parsedLastName.value ?? null;
		}

		if (Object.keys(privateProfileUpdates).length > 0) {
			let emailForUpsert = privateProfileUpdates.email;

			if (emailForUpsert === undefined) {
				const { data: existingPrivate, error: existingPrivateError } =
					await adminClient
						.from("private_profiles")
						.select("email")
						.eq("user_id", trimmedTargetId)
						.maybeSingle();

				if (existingPrivateError) {
					return jsonResponse(
						{ error: existingPrivateError.message },
						500,
					);
				}

				if (
					existingPrivate &&
					typeof (existingPrivate as { email?: unknown }).email ===
						"string"
				) {
					emailForUpsert = (existingPrivate as { email: string })
						.email;
				} else {
					const { data: targetAuthData, error: targetAuthError } =
						await adminClient.auth.admin.getUserById(
							trimmedTargetId,
						);

					if (targetAuthError || !targetAuthData?.user) {
						return jsonResponse(
							{
								error:
									targetAuthError?.message ??
									"Target user not found",
							},
							404,
						);
					}

					emailForUpsert = targetAuthData.user.email ?? "";
				}
			}

			const { error: privateProfileError } = await adminClient
				.from("private_profiles")
				.upsert(
					{
						user_id: trimmedTargetId,
						email: emailForUpsert,
						...privateProfileUpdates,
					},
					{ onConflict: "user_id" },
				);

			if (privateProfileError) {
				return jsonResponse(
					{ error: privateProfileError.message },
					400,
				);
			}
		}

		return jsonResponse({ success: true }, 200);
	}

	return jsonResponse(
		{ error: `Unsupported action: ${String(action)}` },
		400,
	);
}

Deno.serve(async (request: Request) => {
	try {
		return await handleAdminUserActions(request);
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Internal Server Error";
		return jsonResponse({ error: message }, 500);
	}
});
