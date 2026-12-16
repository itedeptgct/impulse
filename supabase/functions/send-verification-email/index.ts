import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import {
	validateSelfAutoDecisionEmail,
	type VerificationEmailRecord,
} from "./auth.ts";
import { normalizeVerificationIds } from "./batch.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
	Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = (Deno.env.get("RESEND_API_KEY") ?? "").trim();
const VERIFICATION_EMAIL_FROM =
	(Deno.env.get("VERIFICATION_EMAIL_FROM") ?? "").trim() ||
	"Impulse <onboarding@resend.dev>";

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

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export function buildVerificationEmail(params: {
	recipientName: string;
	status: "approved" | "rejected";
	accountType?: "student" | "instructor";
	rejectionReason?: string | null;
}): { subject: string; html: string; text: string } {
	const isInstructor = params.accountType === "instructor";
	const displayName =
		params.recipientName.trim() ||
		(isInstructor ? "Instructor" : "Student");
	const safeName = escapeHtml(displayName);
	const trimmedReason = params.rejectionReason?.trim() || "";
	const verificationLabel = isInstructor
		? "faculty ID verification"
		: "student ID verification";

	if (params.status === "approved") {
		const subject = "Your Impulse account has been approved!";
		const text = [
			`Hi ${displayName},`,
			"",
			`Good news! Your ${verificationLabel} has been approved by our team.`,
			isInstructor
				? "You can now sign in to Impulse as an Instructor and join your campus community."
				: "You can now sign in to Impulse and join your campus community.",
			"",
			"— The Impulse Team",
		].join("\n");

		const approvedHtmlDetail = isInstructor
			? "Your faculty ID verification has been approved by our admin team. Welcome to Impulse as an Instructor!"
			: "Your student ID verification has been approved by our admin team.";

		const html = `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background-color:#faf9f5;font-family:'Courier New',Courier,monospace;color:#000000;">
	<div style="max-width:560px;margin:0 auto;background-color:#ffffff;border:2px solid #000000;box-shadow:4px 4px 0 #000000;padding:24px;">
		<div style="display:inline-block;background-color:#00ff66;border:2px solid #000000;padding:4px 10px;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;">
			VERIFICATION APPROVED
		</div>
		<h1 style="margin:16px 0 8px;font-size:24px;line-height:1.2;text-transform:uppercase;">
			WELCOME TO IMPULSE, ${safeName}
		</h1>
		<p style="margin:12px 0;font-size:14px;line-height:1.6;">
			${approvedHtmlDetail}
		</p>
		<p style="margin:12px 0;font-size:14px;line-height:1.6;">
			You can now open the Impulse app and sign in with your account credentials.
		</p>
		<div style="margin-top:24px;padding-top:16px;border-top:2px solid #000000;font-size:12px;color:#4c4546;">
			impulse.rocks
		</div>
	</div>
</body>
</html>`.trim();

		return { subject, html, text };
	}

	const subject = `Update on your Impulse ${verificationLabel}`;
	const textLines = [
		`Hi ${displayName},`,
		"",
		`Unfortunately, your ${verificationLabel} could not be approved at this time.`,
	];
	if (trimmedReason) {
		textLines.push("", `Reason: ${trimmedReason}`);
	}
	textLines.push(
		"",
		"If you believe this was a mistake, please reach out to an Impulse administrator.",
		"",
		"— The Impulse Team",
	);

	const reasonBlock = trimmedReason
		? `<div style="margin:16px 0;padding:12px 14px;background-color:#f4f4f0;border:2px solid #ff2a00;">
			<div style="font-size:11px;font-weight:bold;color:#ff2a00;text-transform:uppercase;margin-bottom:4px;">REJECTION REASON</div>
			<div style="font-size:13px;line-height:1.5;color:#000000;">${escapeHtml(trimmedReason)}</div>
		</div>`
		: "";

	const html = `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background-color:#faf9f5;font-family:'Courier New',Courier,monospace;color:#000000;">
	<div style="max-width:560px;margin:0 auto;background-color:#ffffff;border:2px solid #000000;box-shadow:4px 4px 0 #000000;padding:24px;">
		<div style="display:inline-block;background-color:#ff2a00;color:#faf9f5;border:2px solid #000000;padding:4px 10px;font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;">
			VERIFICATION REJECTED
		</div>
		<h1 style="margin:16px 0 8px;font-size:24px;line-height:1.2;text-transform:uppercase;">
			VERIFICATION UPDATE FOR ${safeName}
		</h1>
		<p style="margin:12px 0;font-size:14px;line-height:1.6;">
			Unfortunately, your ${verificationLabel} could not be approved at this time.
		</p>
		${reasonBlock}
		<p style="margin:12px 0;font-size:14px;line-height:1.6;">
			If you believe this was a mistake, please reach out to an Impulse administrator.
		</p>
		<div style="margin-top:24px;padding-top:16px;border-top:2px solid #000000;font-size:12px;color:#4c4546;">
			impulse.rocks
		</div>
	</div>
</body>
</html>`.trim();

	return { subject, html, text: textLines.join("\n") };
}

export async function handleSendVerificationEmail(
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

	const { data: callerProfile, error: profileQueryError } = await adminClient
		.from("profiles")
		.select("role")
		.eq("id", userData.user.id)
		.maybeSingle();

	const isReviewer =
		!profileQueryError &&
		(callerProfile?.role === "admin" || callerProfile?.role === "mod");

	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return jsonResponse({ error: "Invalid JSON payload" }, 400);
	}

	let verificationIds: string[];
	try {
		verificationIds = normalizeVerificationIds(body, 50);
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Invalid verificationIds";
		return jsonResponse({ error: message }, 400);
	}

	if (verificationIds.length === 0) {
		return jsonResponse(
			{ error: "verificationId or verificationIds is required" },
			400,
		);
	}

	if (!isReviewer && verificationIds.length !== 1) {
		return jsonResponse(
			{ error: "Forbidden: Admin or moderator privileges required" },
			403,
		);
	}

	const requestedStatus = body.status;
	const requestedRejectionReason =
		typeof body.rejectionReason === "string"
			? body.rejectionReason.trim()
			: null;

	if (
		isReviewer &&
		requestedStatus !== "approved" &&
		requestedStatus !== "rejected"
	) {
		return jsonResponse(
			{ error: "status must be 'approved' or 'rejected'" },
			400,
		);
	}

	if (!RESEND_API_KEY) {
		return jsonResponse(
			{ error: "RESEND_API_KEY secret is not configured" },
			500,
		);
	}

	const { data: verificationsData, error: verifErr } = await adminClient
		.from("id_verifications")
		.select(
			"id, user_id, status, rejection_reason, reviewed_by, reviewed_at, requested_account_type",
		)
		.in("id", verificationIds);

	if (verifErr) {
		return jsonResponse({ error: verifErr.message }, 500);
	}

	const foundVerifications = (verificationsData ?? []) as Array<
		VerificationEmailRecord & { requested_account_type?: string | null }
	>;

	if (foundVerifications.length === 0) {
		return jsonResponse({ error: "Verification record not found" }, 404);
	}

	let effectiveStatus: "approved" | "rejected";
	let effectiveRejectionReason: string | null = requestedRejectionReason;

	if (isReviewer) {
		effectiveStatus = requestedStatus as "approved" | "rejected";
	} else {
		const selfValidation = validateSelfAutoDecisionEmail({
			callerUserId: userData.user.id,
			verificationIds,
			verification: foundVerifications[0],
		});
		if (!selfValidation.allowed) {
			return jsonResponse({ error: selfValidation.error }, 403);
		}
		effectiveStatus = selfValidation.status;
		effectiveRejectionReason = selfValidation.rejectionReason;
	}

	const verificationById = new Map(
		foundVerifications.map((row) => [row.id, row]),
	);

	const uniqueUserIds = Array.from(
		new Set(foundVerifications.map((row) => row.user_id)),
	);

	const [profilesRes, privateProfilesRes] = await Promise.all([
		adminClient
			.from("profiles")
			.select("id, display_name, username")
			.in("id", uniqueUserIds),
		adminClient
			.from("private_profiles")
			.select("user_id, email, first_name")
			.in("user_id", uniqueUserIds),
	]);

	const profileById = new Map(
		(
			(profilesRes.data ?? []) as Array<{
				id: string;
				display_name: string | null;
				username: string | null;
			}>
		).map((p) => [p.id, p]),
	);

	const privateProfileByUserId = new Map(
		(
			(privateProfilesRes.data ?? []) as Array<{
				user_id: string;
				email: string | null;
				first_name: string | null;
			}>
		).map((p) => [
			p.user_id,
			{
				email: p.email?.trim() ?? "",
				firstName: p.first_name?.trim() || "",
			},
		]),
	);

	const missingEmailUserIds = uniqueUserIds.filter(
		(userId) => !privateProfileByUserId.get(userId)?.email,
	);
	const authEmailByUserId = new Map<string, string>(
		missingEmailUserIds.length > 0
			? await Promise.all(
					missingEmailUserIds.map(async (userId) => {
						const res =
							await adminClient.auth.admin.getUserById(userId);
						return [userId, res.data?.user?.email ?? ""] as const;
					}),
				)
			: [],
	);

	const isSingleRequest = verificationIds.length === 1;
	let failedCount = 0;

	const emailsToSend: Array<{
		from: string;
		to: [string];
		subject: string;
		html: string;
		text: string;
	}> = [];

	for (const verificationId of verificationIds) {
		const verification = verificationById.get(verificationId);
		if (!verification) {
			failedCount += 1;
			continue;
		}

		const privateProfile = privateProfileByUserId.get(verification.user_id);
		const recipientEmail =
			authEmailByUserId.get(verification.user_id) ||
			privateProfile?.email ||
			"";

		if (!recipientEmail) {
			if (isSingleRequest) {
				return jsonResponse(
					{ error: "No email address found for target user" },
					400,
				);
			}
			failedCount += 1;
			continue;
		}

		const accountType: "student" | "instructor" =
			verification.requested_account_type === "instructor"
				? "instructor"
				: "student";
		const profile = profileById.get(verification.user_id);
		const recipientName =
			privateProfile?.firstName ||
			profile?.display_name?.trim() ||
			profile?.username?.trim() ||
			recipientEmail.split("@")[0]?.trim() ||
			(accountType === "instructor" ? "Instructor" : "Student");

		const emailPayload = buildVerificationEmail({
			recipientName,
			status: effectiveStatus,
			accountType,
			rejectionReason:
				effectiveRejectionReason ?? verification.rejection_reason,
		});

		emailsToSend.push({
			from: VERIFICATION_EMAIL_FROM,
			to: [recipientEmail],
			subject: emailPayload.subject,
			html: emailPayload.html,
			text: emailPayload.text,
		});
	}

	if (emailsToSend.length === 0) {
		return jsonResponse(
			{
				success: true,
				sentCount: 0,
				failedCount,
			},
			200,
		);
	}

	if (emailsToSend.length === 1) {
		const resendResponse = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${RESEND_API_KEY}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(emailsToSend[0]),
		});

		const resendData = await resendResponse.json().catch(() => ({}));
		if (!resendResponse.ok) {
			const errorMessage =
				typeof (resendData as { message?: unknown }).message ===
				"string"
					? (resendData as { message: string }).message
					: "Failed to send verification email";
			console.error(
				`Resend API error (${resendResponse.status}): ${errorMessage}`,
			);
			return jsonResponse(
				{ error: errorMessage },
				resendResponse.status >= 400 && resendResponse.status < 600
					? resendResponse.status
					: 502,
			);
		}

		return jsonResponse(
			{
				success: true,
				sentCount: 1,
				failedCount,
				emailId: (resendData as { id?: string }).id ?? null,
			},
			200,
		);
	}

	const RESEND_BATCH_CHUNK_SIZE = 50;
	let sentCount = 0;

	for (let i = 0; i < emailsToSend.length; i += RESEND_BATCH_CHUNK_SIZE) {
		const chunk = emailsToSend.slice(i, i + RESEND_BATCH_CHUNK_SIZE);
		const resendResponse = await fetch(
			"https://api.resend.com/emails/batch",
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${RESEND_API_KEY}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(chunk),
			},
		);

		const resendData = await resendResponse.json().catch(() => ({}));
		if (!resendResponse.ok) {
			const errorMessage =
				typeof (resendData as { message?: unknown }).message ===
				"string"
					? (resendData as { message: string }).message
					: "Failed to send batch verification emails";
			console.error(
				`Resend batch API error (${resendResponse.status}): ${errorMessage}`,
			);
			return jsonResponse(
				{ error: errorMessage },
				resendResponse.status >= 400 && resendResponse.status < 600
					? resendResponse.status
					: 502,
			);
		}

		sentCount += chunk.length;
	}

	return jsonResponse(
		{
			success: true,
			sentCount,
			failedCount,
		},
		200,
	);
}

Deno.serve(async (request: Request) => {
	try {
		return await handleSendVerificationEmail(request);
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Internal Server Error";
		return jsonResponse({ error: message }, 500);
	}
});
