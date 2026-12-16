import type { VerificationStatus } from "@auth/types";
import { supabase } from "@lib/supabase";

import type { GuildId } from "@/features/guilds/types";
import type {
	ModerationActionRecord,
	ModerationAppeal,
	ModerationReport,
	ReportContextPost,
	ReportReporter,
} from "@/features/moderation/types";

import { recordAdminAuditAction } from "./api";

export type ModerationCaseStatus =
	| "open"
	| "in_review"
	| "resolved"
	| "dismissed";
export type ModerationCasePriority = "low" | "medium" | "high" | "urgent";
export type ModerationCaseTargetType = "post" | "comment" | "user" | "appeal";

export interface ModerationCase {
	id: string;
	subject_user_id: string | null;
	target_type: ModerationCaseTargetType;
	target_id: string;
	guild?: GuildId | null;
	title: string;
	status: ModerationCaseStatus;
	priority: ModerationCasePriority;
	assigned_to?: string | null;
	assigned_at?: string | null;
	created_by?: string | null;
	resolved_by?: string | null;
	resolved_at?: string | null;
	report_ids: string[];
	action_ids: string[];
	appeal_ids: string[];
	created_at: string;
	updated_at: string;
	subject_user?: ReportReporter | null;
	assignee?: ReportReporter | null;
	creator?: ReportReporter | null;
}

export interface ModerationCaseNote {
	id: string;
	case_id: string;
	author_id: string | null;
	body: string;
	created_at: string;
	author?: ReportReporter | null;
}

export interface ModerationCaseDetail {
	moderationCase: ModerationCase;
	notes: ModerationCaseNote[];
	reports: ModerationReport[];
	actions: ModerationActionRecord[];
	appeals: ModerationAppeal[];
	subjectRecentPosts: ReportContextPost[];
	targetPostId: string | null;
}

export type CreateModerationCaseResult = ModerationCase & {
	alreadyExisted?: boolean;
};

export interface UserSafetySignals {
	blocked_by_count: number;
	blocked_by_30d_count: number;
	blocking_count: number;
	reports_against_count: number;
	open_reports_against_count: number;
	actions_count: number;
	appeals_count: number;
}

export interface UserSafetyTimelineEntry {
	id: string;
	kind: "report" | "action" | "appeal" | "verification";
	created_at: string;
	title: string;
	subtitle: string;
	badgeLabel: string;
	guild?: GuildId | null;
	actorHandle?: string | null;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
	if (!value) return null;
	return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function isMissingCasesSchemaError(error: unknown): boolean {
	if (!error || typeof error !== "object") return false;
	const err = error as { code?: string };
	const code = err.code ?? "";
	return (
		code === "42P01" ||
		code === "PGRST205" ||
		code === "42883" ||
		code === "PGRST202"
	);
}

export async function fetchModerationCases(
	params: {
		status?: ModerationCaseStatus | "active" | "all";
		priority?: ModerationCasePriority | "all";
		assignee?: "all" | "unassigned" | "mine";
		currentUserId?: string;
		search?: string;
		limit?: number;
	} = {},
): Promise<ModerationCase[]> {
	const {
		status = "active",
		priority = "all",
		assignee = "all",
		currentUserId,
		search = "",
		limit = 60,
	} = params;

	let query = supabase
		.from("moderation_cases")
		.select(
			`
			*,
			subject_user:profiles!subject_user_id(id, username, display_name, avatar_url),
			assignee:profiles!assigned_to(id, username, display_name, avatar_url),
			creator:profiles!created_by(id, username, display_name, avatar_url)
		`,
		)
		.order("created_at", { ascending: false })
		.limit(limit);

	if (status === "active") {
		query = query.in("status", ["open", "in_review"]);
	} else if (status !== "all") {
		query = query.eq("status", status);
	}
	if (priority !== "all") {
		query = query.eq("priority", priority);
	}
	if (assignee === "unassigned") {
		query = query.is("assigned_to", null);
	} else if (assignee === "mine" && currentUserId) {
		query = query.eq("assigned_to", currentUserId);
	}

	const { data, error } = await query;
	if (error) {
		if (isMissingCasesSchemaError(error)) return [];
		throw error;
	}

	const mapped = (data ?? []).map((raw: Record<string, unknown>) => ({
		...(raw as unknown as ModerationCase),
		subject_user: unwrapSingle(
			raw.subject_user as ReportReporter | ReportReporter[] | null,
		),
		assignee: unwrapSingle(
			raw.assignee as ReportReporter | ReportReporter[] | null,
		),
		creator: unwrapSingle(
			raw.creator as ReportReporter | ReportReporter[] | null,
		),
	}));

	const trimmedSearch = search.trim().toLowerCase();
	if (!trimmedSearch) return mapped;

	return mapped.filter((c) => {
		const haystack = [
			c.title,
			c.subject_user?.username,
			c.subject_user?.display_name,
			c.assignee?.username,
			c.target_type,
			c.guild,
		]
			.filter(Boolean)
			.join(" ")
			.toLowerCase();
		return haystack.includes(trimmedSearch);
	});
}

export async function createModerationCase(input: {
	subjectUserId?: string | null;
	targetType: ModerationCaseTargetType;
	targetId: string;
	guild?: GuildId | null;
	title: string;
	priority?: ModerationCasePriority;
	assignedTo?: string | null;
	reportIds?: string[];
	actionIds?: string[];
	appealIds?: string[];
}): Promise<CreateModerationCaseResult> {
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		throw new Error("Authentication required.");
	}

	const trimmedTitle = input.title.trim();
	if (!trimmedTitle) {
		throw new Error("Case title is required.");
	}

	const nowIso = new Date().toISOString();

	const { data: existingActive, error: existingErr } = await supabase
		.from("moderation_cases")
		.select("*")
		.eq("target_type", input.targetType)
		.eq("target_id", input.targetId)
		.in("status", ["open", "in_review"])
		.order("created_at", { ascending: false })
		.limit(1)
		.maybeSingle();

	if (existingErr) throw existingErr;

	if (existingActive) {
		const existing = existingActive as ModerationCase;
		const mergedReportIds = Array.from(
			new Set([
				...(existing.report_ids ?? []),
				...(input.reportIds ?? []),
			]),
		);
		const mergedActionIds = Array.from(
			new Set([
				...(existing.action_ids ?? []),
				...(input.actionIds ?? []),
			]),
		);
		const mergedAppealIds = Array.from(
			new Set([
				...(existing.appeal_ids ?? []),
				...(input.appealIds ?? []),
			]),
		);

		const { data: updatedRow, error: mergeErr } = await supabase
			.from("moderation_cases")
			.update({
				report_ids: mergedReportIds,
				action_ids: mergedActionIds,
				appeal_ids: mergedAppealIds,
				updated_at: nowIso,
			})
			.eq("id", existing.id)
			.select("*")
			.single();

		if (mergeErr) throw mergeErr;
		return {
			...(updatedRow as ModerationCase),
			alreadyExisted: true,
		};
	}

	const { data, error } = await supabase
		.from("moderation_cases")
		.insert({
			subject_user_id: input.subjectUserId ?? null,
			target_type: input.targetType,
			target_id: input.targetId,
			guild: input.guild ?? null,
			title: trimmedTitle.slice(0, 180),
			status: input.assignedTo ? "in_review" : "open",
			priority: input.priority ?? "medium",
			assigned_to: input.assignedTo ?? null,
			assigned_at: input.assignedTo ? nowIso : null,
			created_by: user.id,
			report_ids: input.reportIds ?? [],
			action_ids: input.actionIds ?? [],
			appeal_ids: input.appealIds ?? [],
			created_at: nowIso,
			updated_at: nowIso,
		})
		.select("*")
		.single();

	if (error) throw error;

	const created = data as ModerationCase;

	await recordAdminAuditAction({
		actorId: user.id,
		targetUserId: created.subject_user_id,
		targetType: "case",
		targetId: created.id,
		guild: created.guild ?? null,
		action: "case_create",
		moderatorNote: `Opened case "${created.title}" (${created.priority}).`,
		reportIds: created.report_ids,
		metadata: {
			priority: created.priority,
			targetType: created.target_type,
		},
	});

	return created;
}

export async function updateModerationCase(params: {
	caseId: string;
	status?: ModerationCaseStatus;
	priority?: ModerationCasePriority;
	assignedTo?: string | null;
	guild?: GuildId | null;
	subjectUserId?: string | null;
}): Promise<ModerationCase> {
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		throw new Error("Authentication required.");
	}

	const nowIso = new Date().toISOString();
	const patch: Record<string, unknown> = {
		updated_at: nowIso,
	};

	if (params.status !== undefined) {
		patch.status = params.status;
		if (params.status === "resolved" || params.status === "dismissed") {
			patch.resolved_by = user.id;
			patch.resolved_at = nowIso;
		} else {
			patch.resolved_by = null;
			patch.resolved_at = null;
		}
	}
	if (params.priority !== undefined) {
		patch.priority = params.priority;
	}
	if (params.assignedTo !== undefined) {
		patch.assigned_to = params.assignedTo;
		patch.assigned_at = params.assignedTo ? nowIso : null;
	}

	const { data, error } = await supabase
		.from("moderation_cases")
		.update(patch)
		.eq("id", params.caseId)
		.select("*")
		.single();

	if (error) throw error;
	const updated = data as ModerationCase;

	if (params.status !== undefined) {
		await recordAdminAuditAction({
			actorId: user.id,
			targetUserId:
				updated.subject_user_id ?? params.subjectUserId ?? null,
			targetType: "case",
			targetId: updated.id,
			guild: updated.guild ?? params.guild ?? null,
			action: "case_status_update",
			moderatorNote: `Case status changed to ${params.status}.`,
			metadata: { status: params.status },
		});
	}
	if (params.priority !== undefined) {
		await recordAdminAuditAction({
			actorId: user.id,
			targetUserId:
				updated.subject_user_id ?? params.subjectUserId ?? null,
			targetType: "case",
			targetId: updated.id,
			guild: updated.guild ?? params.guild ?? null,
			action: "case_priority_update",
			moderatorNote: `Case priority changed to ${params.priority}.`,
			metadata: { priority: params.priority },
		});
	}
	if (params.assignedTo !== undefined) {
		await recordAdminAuditAction({
			actorId: user.id,
			targetUserId: params.assignedTo,
			targetType: "case",
			targetId: updated.id,
			guild: updated.guild ?? params.guild ?? null,
			action: "case_assign",
			moderatorNote: params.assignedTo
				? "Assigned case to staff member."
				: "Unassigned case.",
			metadata: { assignedTo: params.assignedTo },
		});
	}

	return updated;
}

export async function bulkUpdateModerationCases(params: {
	caseIds: string[];
	status?: ModerationCaseStatus;
	priority?: ModerationCasePriority;
	assignedTo?: string | null;
}): Promise<{ updatedCount: number }> {
	const uniqueIds = Array.from(new Set(params.caseIds.filter(Boolean)));
	if (uniqueIds.length === 0) return { updatedCount: 0 };

	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) throw new Error("Authentication required.");

	const nowIso = new Date().toISOString();
	const patch: Record<string, unknown> = { updated_at: nowIso };
	if (params.status !== undefined) {
		patch.status = params.status;
		if (params.status === "resolved" || params.status === "dismissed") {
			patch.resolved_by = user.id;
			patch.resolved_at = nowIso;
		} else {
			patch.resolved_by = null;
			patch.resolved_at = null;
		}
	}
	if (params.priority !== undefined) patch.priority = params.priority;
	if (params.assignedTo !== undefined) {
		patch.assigned_to = params.assignedTo;
		patch.assigned_at = params.assignedTo ? nowIso : null;
	}

	const { data, error } = await supabase
		.from("moderation_cases")
		.update(patch)
		.in("id", uniqueIds)
		.select("id, guild");

	if (error) throw error;
	const updatedRows = (data ?? []) as Array<{
		id: string;
		guild?: GuildId | null;
	}>;

	if (updatedRows.length > 0) {
		const action =
			params.status !== undefined
				? "case_status_update"
				: params.priority !== undefined
					? "case_priority_update"
					: "case_assign";
		await recordAdminAuditAction({
			actorId: user.id,
			targetType: "case",
			targetId: updatedRows[0].id,
			guild: updatedRows[0].guild ?? null,
			action,
			moderatorNote: `Bulk updated ${updatedRows.length} case(s).`,
			metadata: {
				count: updatedRows.length,
				caseIds: updatedRows.map((r) => r.id),
				...patch,
			},
		});
	}

	return { updatedCount: updatedRows.length };
}

export async function fetchModerationCaseDetail(
	caseId: string,
): Promise<ModerationCaseDetail> {
	const { data: caseRow, error: caseError } = await supabase
		.from("moderation_cases")
		.select(
			`
			*,
			subject_user:profiles!subject_user_id(id, username, display_name, avatar_url),
			assignee:profiles!assigned_to(id, username, display_name, avatar_url),
			creator:profiles!created_by(id, username, display_name, avatar_url)
		`,
		)
		.eq("id", caseId)
		.single();

	if (caseError) throw caseError;

	const moderationCase: ModerationCase = {
		...(caseRow as unknown as ModerationCase),
		subject_user: unwrapSingle(
			(caseRow as Record<string, unknown>).subject_user as
				| ReportReporter
				| ReportReporter[]
				| null,
		),
		assignee: unwrapSingle(
			(caseRow as Record<string, unknown>).assignee as
				| ReportReporter
				| ReportReporter[]
				| null,
		),
		creator: unwrapSingle(
			(caseRow as Record<string, unknown>).creator as
				| ReportReporter
				| ReportReporter[]
				| null,
		),
	};

	const subjectUserId = moderationCase.subject_user_id;

	const [
		notesRes,
		reportsRes,
		actionsRes,
		appealsRes,
		postsRes,
		commentTargetRes,
	] = await Promise.all([
		supabase
			.from("moderation_case_notes")
			.select(
				"*, author:profiles!author_id(id, username, display_name, avatar_url)",
			)
			.eq("case_id", caseId)
			.order("created_at", { ascending: true }),
		moderationCase.report_ids.length > 0
			? supabase
					.from("reports")
					.select(
						"*, reporter:profiles!reporter_id(id, username, display_name, avatar_url)",
					)
					.in("id", moderationCase.report_ids)
					.order("created_at", { ascending: false })
			: Promise.resolve({ data: [], error: null }),
		subjectUserId
			? supabase
					.from("moderation_actions")
					.select(
						"*, actor:profiles!actor_id(id, username, display_name, avatar_url)",
					)
					.eq("target_user_id", subjectUserId)
					.order("created_at", { ascending: false })
					.limit(20)
			: moderationCase.action_ids.length > 0
				? supabase
						.from("moderation_actions")
						.select(
							"*, actor:profiles!actor_id(id, username, display_name, avatar_url)",
						)
						.in("id", moderationCase.action_ids)
				: Promise.resolve({ data: [], error: null }),
		subjectUserId
			? supabase
					.from("moderation_appeals")
					.select("*")
					.eq("appellant_id", subjectUserId)
					.order("created_at", { ascending: false })
					.limit(15)
			: Promise.resolve({ data: [], error: null }),
		subjectUserId
			? supabase
					.from("posts")
					.select(
						"id, author_id, title, content, guild, upvotes_count, downvotes_count, comments_count, created_at",
					)
					.eq("author_id", subjectUserId)
					.order("created_at", { ascending: false })
					.limit(5)
			: Promise.resolve({ data: [], error: null }),
		moderationCase.target_type === "comment"
			? supabase
					.from("comments")
					.select("post_id")
					.eq("id", moderationCase.target_id)
					.maybeSingle()
			: Promise.resolve({ data: null, error: null }),
	]);

	if (notesRes.error) throw notesRes.error;

	const notes = (notesRes.data ?? []).map((row: Record<string, unknown>) => ({
		...(row as unknown as ModerationCaseNote),
		author: unwrapSingle(
			row.author as ReportReporter | ReportReporter[] | null,
		),
	}));

	const reports = (reportsRes.data ?? []).map(
		(row: Record<string, unknown>) => ({
			...(row as unknown as ModerationReport),
			reporter: unwrapSingle(
				row.reporter as ReportReporter | ReportReporter[] | null,
			),
		}),
	);

	const actions = (actionsRes.data ?? []).map(
		(row: Record<string, unknown>) => ({
			...(row as unknown as ModerationActionRecord),
			actor: unwrapSingle(
				row.actor as ReportReporter | ReportReporter[] | null,
			),
		}),
	);

	const targetPostId =
		moderationCase.target_type === "post"
			? moderationCase.target_id
			: moderationCase.target_type === "comment"
				? ((commentTargetRes.data as { post_id?: string | null } | null)
						?.post_id ?? null)
				: null;

	return {
		moderationCase,
		notes,
		reports,
		actions,
		appeals: (appealsRes.data ?? []) as ModerationAppeal[],
		subjectRecentPosts: (postsRes.data ?? []) as ReportContextPost[],
		targetPostId,
	};
}

export async function addModerationCaseNote(
	caseId: string,
	body: string,
	guild?: GuildId | null,
	subjectUserId?: string | null,
): Promise<ModerationCaseNote> {
	const trimmed = body.trim();
	if (!trimmed) {
		throw new Error("Note cannot be empty.");
	}
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) throw new Error("Authentication required.");

	const { data, error } = await supabase
		.from("moderation_case_notes")
		.insert({
			case_id: caseId,
			author_id: user.id,
			body: trimmed.slice(0, 2000),
		})
		.select(
			"*, author:profiles!author_id(id, username, display_name, avatar_url)",
		)
		.single();

	if (error) throw error;

	await recordAdminAuditAction({
		actorId: user.id,
		targetUserId: subjectUserId ?? null,
		targetType: "case",
		targetId: caseId,
		guild: guild ?? null,
		action: "case_note_add",
		moderatorNote: trimmed.slice(0, 240),
	});

	const row = data as Record<string, unknown>;
	return {
		...(row as unknown as ModerationCaseNote),
		author: unwrapSingle(
			row.author as ReportReporter | ReportReporter[] | null,
		),
	};
}

export async function fetchUserSafetySignals(
	targetUserId: string,
): Promise<UserSafetySignals | null> {
	const { data, error } = await supabase.rpc("get_user_safety_signals", {
		p_target_user_id: targetUserId,
	});
	if (error) {
		if (isMissingCasesSchemaError(error)) return null;
		throw error;
	}
	return data as UserSafetySignals;
}

export async function fetchUserSafetyTimeline(
	targetUserId: string,
): Promise<UserSafetyTimelineEntry[]> {
	const [postsRes, commentsRes, actionsRes, appealsRes, verifsRes] =
		await Promise.all([
			supabase
				.from("posts")
				.select("id, title, guild")
				.eq("author_id", targetUserId)
				.order("created_at", { ascending: false })
				.limit(60),
			supabase
				.from("comments")
				.select("id, content, post_id")
				.eq("author_id", targetUserId)
				.order("created_at", { ascending: false })
				.limit(60),
			supabase
				.from("moderation_actions")
				.select(
					"id, action, target_type, guild, moderator_note, public_explanation, created_at, actor:profiles!actor_id(username)",
				)
				.eq("target_user_id", targetUserId)
				.order("created_at", { ascending: false })
				.limit(50),
			supabase
				.from("moderation_appeals")
				.select(
					"id, status, reason, review_note, created_at, reviewed_at",
				)
				.eq("appellant_id", targetUserId)
				.order("created_at", { ascending: false })
				.limit(30),
			supabase
				.from("id_verifications")
				.select(
					"id, status, requested_account_type, rejection_reason, created_at, reviewed_at",
				)
				.eq("user_id", targetUserId)
				.order("created_at", { ascending: false })
				.limit(20),
		]);

	const postIds = (postsRes.data ?? []).map((p: { id: string }) => p.id);
	const commentIds = (commentsRes.data ?? []).map(
		(c: { id: string }) => c.id,
	);
	const targetIds = Array.from(new Set([...postIds, ...commentIds]));

	let reportsData: ModerationReport[] = [];
	if (targetIds.length > 0) {
		const { data } = await supabase
			.from("reports")
			.select("*")
			.in("target_id", targetIds.slice(0, 80))
			.order("created_at", { ascending: false })
			.limit(40);
		reportsData = (data ?? []) as ModerationReport[];
	}

	const entries: UserSafetyTimelineEntry[] = [];

	for (const r of reportsData) {
		entries.push({
			id: `report:${r.id}`,
			kind: "report",
			created_at: r.created_at,
			title: `${r.reason.toUpperCase()} report on ${r.target_type}`,
			subtitle: r.details?.trim() || "No reporter details provided.",
			badgeLabel: r.status.toUpperCase(),
			guild: r.guild ?? null,
		});
	}

	for (const raw of actionsRes.data ?? []) {
		const row = raw as {
			id: string;
			action: string;
			target_type: string;
			guild?: GuildId | null;
			moderator_note?: string | null;
			public_explanation?: string | null;
			created_at: string;
			actor?:
				| { username?: string | null }
				| { username?: string | null }[]
				| null;
		};
		const actor = unwrapSingle(row.actor);
		entries.push({
			id: `action:${row.id}`,
			kind: "action",
			created_at: row.created_at,
			title: row.action.replace(/_/g, " ").toUpperCase(),
			subtitle:
				row.public_explanation ||
				row.moderator_note ||
				`Target: ${row.target_type}`,
			badgeLabel: row.target_type.toUpperCase(),
			guild: row.guild ?? null,
			actorHandle: actor?.username ?? null,
		});
	}

	for (const raw of appealsRes.data ?? []) {
		const row = raw as {
			id: string;
			status: string;
			reason: string;
			review_note?: string | null;
			created_at: string;
			reviewed_at?: string | null;
		};
		entries.push({
			id: `appeal:${row.id}`,
			kind: "appeal",
			created_at: row.reviewed_at || row.created_at,
			title: `Appeal (${row.status.toUpperCase()})`,
			subtitle: row.review_note
				? `Review note: ${row.review_note}`
				: row.reason,
			badgeLabel: row.status.toUpperCase(),
		});
	}

	for (const raw of verifsRes.data ?? []) {
		const row = raw as {
			id: string;
			status: VerificationStatus;
			requested_account_type?: string | null;
			rejection_reason?: string | null;
			created_at: string;
			reviewed_at?: string | null;
		};
		entries.push({
			id: `verif:${row.id}`,
			kind: "verification",
			created_at: row.reviewed_at || row.created_at,
			title: `ID Verification (${row.status.toUpperCase()})`,
			subtitle:
				row.rejection_reason ||
				`Requested type: ${row.requested_account_type || "student"}`,
			badgeLabel: row.status.toUpperCase(),
		});
	}

	entries.sort(
		(a, b) =>
			new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
	);

	return entries;
}
