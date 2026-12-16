import type {
	AccountType,
	IdVerification,
	Profile,
	UserRole,
	YearLevel,
} from "@auth/types";
import { getR2SignedDocumentUrl } from "@lib/r2-storage";
import { supabase } from "@lib/supabase";

import type { GuildId } from "@/features/guilds/types";
import type {
	AdminModerationAppeal,
	ModerationActionRecord,
	ModerationAppealStatus,
	ModerationAuditActionType,
	ModerationAuditTargetType,
	ReportReporter,
} from "@/features/moderation/types";
import {
	buildAppealOutcomeNotification,
	buildRestrictionLiftedNotification,
} from "@/features/moderation/utils/outcomes";
import {
	getLegacyFallbackRestrictAction,
	getRestrictionMeta,
	isRestrictAction,
	type RestrictionDuration,
} from "@/features/moderation/utils/restrictions";
import { fetchFeedPosts, normalizePostTags } from "@/features/posts/api";
import type { Post, PostAuthor } from "@/features/posts/types";
import { buildPostSearchOrFilter } from "@/features/posts/utils/search-filter";

import type {
	AdminAppealsSortBy,
	AdminPostContentFilter,
	AdminPostDateRangeFilter,
	AdminPostSortBy,
	AdminPostTypeFilter,
	AdminPostVisibilityFilter,
	AdminStats,
	AdminUpdateUserPayload,
	AdminUserAccountTypeFilter,
	AdminUserGuildFilter,
	AdminUserItem,
	AdminUsersPage,
	AdminUserSortBy,
	AdminUserStatusFilter,
	AdminUserVerificationFilter,
	AdminVerificationItem,
	BulkDeleteUsersResult,
	ModerationAnalytics,
	PlatformSettings,
	VerificationAccountTypeFilter,
	VerificationFilter,
	VerificationHouseFilter,
	VerificationIntakeMode,
	VerificationSortBy,
} from "./types";
import {
	canRestrictTarget,
	filterAndSortAdminPosts,
	isProfileRestricted,
} from "./utils/filters";
import {
	buildPlatformSettingsWritePayload,
	upsertPlatformSettings,
} from "./utils/platform-settings";
import {
	DEFAULT_AUTO_REJECT_REASON,
	normalizeVerificationAccountType,
} from "./utils/verification";

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH_CHUNK_SIZE = 50;

const VERIFICATION_PROJECTION =
	"id, user_id, document_url, status, requested_account_type, rejection_reason, reviewed_by, reviewed_at, created_at, updated_at";
const PROFILE_PROJECTION =
	"id, username, display_name, avatar_url, role, account_type, guild, karma, restricted_until, created_at, updated_at";
const ADMIN_POST_PROJECTION =
	"id, author_id, title, content, visibility, guild, code_snippet, code_language, image_url, tags, post_type, event_date, event_location, upvotes_count, downvotes_count, comments_count, is_edited, created_at, updated_at, author:author_id(id, username, display_name, avatar_url, role, account_type, guild)";
const LEGACY_ADMIN_POST_PROJECTION =
	"id, author_id, title, content, visibility, guild, code_snippet, code_language, image_url, tags, upvotes_count, downvotes_count, comments_count, is_edited, created_at, updated_at, author:author_id(id, username, display_name, avatar_url, role, account_type, guild)";

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PrivateProfileRecord {
	user_id: string;
	email?: string | null;
	first_name?: string | null;
	last_name?: string | null;
}

function sanitizePostgrestSearch(query: string): string {
	return query
		.trim()
		.replace(/[,()"'{}]/g, " ")
		.trim();
}

function buildPrivateProfileSearchFilter(safeSearch: string): string {
	const clauses = [
		`email.ilike.%${safeSearch}%`,
		`first_name.ilike.%${safeSearch}%`,
		`last_name.ilike.%${safeSearch}%`,
	];
	const tokens = safeSearch.split(/\s+/).filter(Boolean);
	if (tokens.length >= 2) {
		const maxSplits = Math.min(tokens.length - 1, 3);
		for (let i = 1; i <= maxSplits; i++) {
			const firstPart = tokens.slice(0, i).join(" ");
			const lastPart = tokens.slice(i).join(" ");
			clauses.push(
				`and(first_name.ilike.%${firstPart}%,last_name.ilike.%${lastPart}%)`,
			);
		}
	}
	return clauses.join(",");
}

function buildPrivateProfileMap(
	rows: PrivateProfileRecord[] | null | undefined,
): Map<
	string,
	{ email: string; first_name: string | null; last_name: string | null }
> {
	return new Map(
		(rows || []).map((row) => [
			row.user_id,
			{
				email: row.email || "",
				first_name: row.first_name ?? null,
				last_name: row.last_name ?? null,
			},
		]),
	);
}

async function findMatchingProfileIds(
	safeSearch: string,
	includePrivate = false,
): Promise<string[]> {
	const [profilesRes, privateRes] = await Promise.all([
		supabase
			.from("profiles")
			.select("id")
			.or(
				`username.ilike.%${safeSearch}%,display_name.ilike.%${safeSearch}%`,
			)
			.limit(200),
		includePrivate
			? supabase
					.from("private_profiles")
					.select("user_id")
					.or(buildPrivateProfileSearchFilter(safeSearch))
					.limit(200)
			: Promise.resolve({
					data: [] as Array<{ user_id: string }>,
					error: null,
				}),
	]);

	if (profilesRes.error) throw profilesRes.error;
	if (privateRes.error) throw privateRes.error;

	const ids = new Set<string>();
	for (const row of (profilesRes.data || []) as Array<{ id: string }>) {
		if (row.id) ids.add(row.id);
	}
	for (const row of (privateRes.data || []) as Array<{ user_id: string }>) {
		if (row.user_id) ids.add(row.user_id);
	}
	return Array.from(ids);
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
	if (Array.isArray(value)) {
		return value[0] ?? null;
	}
	return value ?? null;
}

function chunkArray<T>(items: T[], size: number): T[][] {
	const chunks: T[][] = [];
	for (let i = 0; i < items.length; i += size) {
		chunks.push(items.slice(i, i + size));
	}
	return chunks;
}

async function getCallerProfile(): Promise<{
	id: string;
	role: string | null;
	guild: GuildId | null;
}> {
	const {
		data: { user },
	} = await supabase.auth.getUser();

	if (!user) {
		throw new Error("Authentication required.");
	}

	const { data: profile, error } = await supabase
		.from("profiles")
		.select("id, role, guild")
		.eq("id", user.id)
		.maybeSingle();

	if (error) throw error;

	const row = profile as {
		id: string;
		role?: string | null;
		guild?: GuildId | null;
	} | null;

	return {
		id: user.id,
		role: row?.role ?? null,
		guild: row?.guild ?? null,
	};
}

export async function getDocumentPreviewUrl(filePath: string): Promise<string> {
	if (!filePath) return "";
	if (filePath.startsWith("http://") || filePath.startsWith("https://")) {
		return filePath;
	}

	const now = Date.now();
	const cached = signedUrlCache.get(filePath);
	if (cached && cached.expiresAt > now + 60000) {
		return cached.url;
	}

	try {
		const signedUrl = await getR2SignedDocumentUrl(filePath, 3600);
		if (signedUrl) {
			signedUrlCache.set(filePath, {
				url: signedUrl,
				expiresAt: now + 3600 * 1000,
			});
			return signedUrl;
		}
	} catch {}

	return "";
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
	const { data, error } = await supabase
		.from("platform_settings")
		.select(
			"id, verification_intake_mode, auto_reject_reason, updated_by, updated_at",
		)
		.eq("id", 1)
		.maybeSingle();

	if (error) throw error;

	if (!data) {
		return {
			id: 1,
			verification_intake_mode: "manual",
			auto_reject_reason: DEFAULT_AUTO_REJECT_REASON,
			updated_by: null,
			updated_at: new Date().toISOString(),
		};
	}

	return data as PlatformSettings;
}

const PLATFORM_SETTINGS_AUDIT_TARGET_ID =
	"00000000-0000-0000-0000-000000000001";

export async function recordAdminAuditAction(params: {
	actorId?: string | null;
	targetUserId?: string | null;
	targetType: ModerationAuditTargetType;
	targetId: string;
	guild?: GuildId | null;
	action: ModerationAuditActionType;
	moderatorNote?: string | null;
	publicExplanation?: string | null;
	reportIds?: string[];
	metadata?: Record<string, unknown>;
}): Promise<void> {
	let actorId = params.actorId ?? null;
	if (!actorId) {
		const {
			data: { user },
		} = await supabase.auth.getUser();
		actorId = user?.id ?? null;
	}
	if (!actorId) return;

	const basePayload = {
		actor_id: actorId,
		target_user_id: params.targetUserId ?? null,
		target_type: params.targetType,
		target_id: params.targetId,
		guild: params.guild ?? null,
		action: params.action,
		moderator_note: params.moderatorNote?.trim() || null,
		public_explanation: params.publicExplanation?.trim() || null,
		report_ids: params.reportIds ?? [],
	};

	const { error } = await supabase.from("moderation_actions").insert({
		...basePayload,
		metadata: params.metadata ?? {},
	});

	if (!error) return;

	const err = error as { code?: string; message?: string };
	// Fallback when remote DB has not applied metadata column yet
	if (
		err.code === "42703" ||
		err.code === "PGRST204" ||
		err.message?.includes("metadata")
	) {
		await supabase.from("moderation_actions").insert(basePayload);
	}
}

export async function updateVerificationIntakeMode(
	mode: VerificationIntakeMode,
	autoRejectReason?: string,
): Promise<PlatformSettings> {
	const {
		data: { user },
	} = await supabase.auth.getUser();

	const updatePayload = buildPlatformSettingsWritePayload(
		mode,
		user?.id ?? null,
		new Date().toISOString(),
		autoRejectReason,
	);

	const saved = await upsertPlatformSettings(supabase, updatePayload);
	await recordAdminAuditAction({
		actorId: user?.id ?? null,
		targetType: "settings",
		targetId: PLATFORM_SETTINGS_AUDIT_TARGET_ID,
		action: "intake_mode_update",
		moderatorNote: `Intake mode set to ${mode}.`,
		metadata: {
			mode,
			autoRejectReason: saved.auto_reject_reason,
		},
	});
	return saved;
}

export async function fetchAdminStats(): Promise<AdminStats> {
	const { count: totalUsersCount, error: usersErr } = await supabase
		.from("profiles")
		.select("*", { count: "exact", head: true });

	if (usersErr) throw usersErr;

	const nowIso = new Date().toISOString();

	const [
		pendingRes,
		approvedRes,
		rejectedRes,
		postsRes,
		openReportsRes,
		pendingAppealsRes,
		activeRestrictionsRes,
	] = await Promise.all([
		supabase
			.from("id_verifications")
			.select("*", { count: "exact", head: true })
			.eq("status", "pending"),
		supabase
			.from("id_verifications")
			.select("*", { count: "exact", head: true })
			.eq("status", "approved"),
		supabase
			.from("id_verifications")
			.select("*", { count: "exact", head: true })
			.eq("status", "rejected"),
		supabase.from("posts").select("*", { count: "exact", head: true }),
		supabase
			.from("reports")
			.select("*", { count: "exact", head: true })
			.eq("status", "open"),
		supabase
			.from("moderation_appeals")
			.select("*", { count: "exact", head: true })
			.eq("status", "pending"),
		supabase
			.from("profiles")
			.select("*", { count: "exact", head: true })
			.gt("restricted_until", nowIso),
	]);

	return {
		totalUsers: totalUsersCount || 0,
		totalPosts: postsRes.count || 0,
		pendingVerifications: pendingRes.count || 0,
		approvedVerifications: approvedRes.count || 0,
		rejectedVerifications: rejectedRes.count || 0,
		openReports: openReportsRes.count || 0,
		pendingAppeals: pendingAppealsRes.count || 0,
		activeRestrictions: activeRestrictionsRes.count || 0,
	};
}

export async function fetchAdminVerifications(
	filter: VerificationFilter = "all",
	search = "",
	limit = 50,
	offset = 0,
	accountTypeFilter: VerificationAccountTypeFilter = "all",
	houseFilter: VerificationHouseFilter = "all",
	sortBy: VerificationSortBy = "newest",
): Promise<AdminVerificationItem[]> {
	const trimmedSearch = search.trim();
	const safeLimit = Math.max(1, limit);
	const safeOffset = Math.max(0, offset);

	if (filter === "none") {
		const { data: submittedRows, error: submittedErr } = await supabase
			.from("id_verifications")
			.select("user_id");
		if (submittedErr) throw submittedErr;

		const submittedUserIds = new Set(
			((submittedRows || []) as Array<{ user_id: string }>).map(
				(row) => row.user_id,
			),
		);

		let searchMatchedIds: string[] | null = null;
		if (trimmedSearch) {
			const safeSearch = sanitizePostgrestSearch(trimmedSearch);
			if (!safeSearch) return [];
			const matched = await findMatchingProfileIds(safeSearch, true);
			if (UUID_REGEX.test(trimmedSearch)) {
				matched.push(trimmedSearch);
			}
			searchMatchedIds = Array.from(new Set(matched)).filter(
				(id) => !submittedUserIds.has(id),
			);
			if (searchMatchedIds.length === 0) return [];
		}

		const ascending = sortBy === "oldest";
		const targetCount = safeOffset + safeLimit;
		const batchSize = Math.max(safeLimit * 2, 100);
		const matchedProfiles: Array<
			Omit<Profile, "email"> & {
				restricted_until?: string | null;
			}
		> = [];
		let batchOffset = 0;

		for (let iteration = 0; iteration < 50; iteration++) {
			let query = supabase
				.from("profiles")
				.select(PROFILE_PROJECTION)
				.order("created_at", { ascending })
				.order("id", { ascending });

			if (accountTypeFilter !== "all") {
				query = query.eq("account_type", accountTypeFilter);
			}
			if (houseFilter === "none") {
				query = query.is("guild", null);
			} else if (houseFilter !== "all") {
				query = query.eq("guild", houseFilter);
			}
			if (searchMatchedIds) {
				query = query.in("id", searchMatchedIds);
			}

			query = query.range(batchOffset, batchOffset + batchSize - 1);
			const { data: profileBatch, error: profileErr } = await query;
			if (profileErr) throw profileErr;

			const rows = (profileBatch || []) as Array<
				Omit<Profile, "email"> & {
					restricted_until?: string | null;
				}
			>;

			for (const row of rows) {
				if (!submittedUserIds.has(row.id)) {
					matchedProfiles.push(row);
				}
			}

			if (
				rows.length < batchSize ||
				matchedProfiles.length >= targetCount
			) {
				break;
			}
			batchOffset += rows.length;
		}

		const pageProfiles = matchedProfiles.slice(safeOffset, targetCount);
		if (pageProfiles.length === 0) return [];

		const pageUserIds = pageProfiles.map((p) => p.id);
		const { data: privateProfiles, error: privErr } = await supabase
			.from("private_profiles")
			.select("user_id, email, first_name, last_name")
			.in("user_id", pageUserIds);
		if (privErr) throw privErr;

		const privateMap = buildPrivateProfileMap(
			privateProfiles as PrivateProfileRecord[] | null,
		);

		return pageProfiles.map((p) => {
			const priv = privateMap.get(p.id);
			return {
				id: `none-${p.id}`,
				user_id: p.id,
				document_url: "",
				status: "none",
				requested_account_type:
					p.account_type === "instructor" ? "instructor" : "student",
				rejection_reason: null,
				reviewed_by: null,
				reviewed_at: null,
				created_at: p.created_at,
				updated_at: p.updated_at,
				profile: {
					...p,
					email: priv?.email ?? "",
					first_name: priv?.first_name ?? null,
					last_name: priv?.last_name ?? null,
				} as Profile,
				documentSignedUrl: null,
			};
		});
	}

	const useLatestRpc = filter === "pending" || filter === "rejected";
	let verifications: IdVerification[] = [];

	if (useLatestRpc) {
		const needsExtendedFilter =
			accountTypeFilter !== "all" ||
			houseFilter !== "all" ||
			sortBy !== "newest";

		if (!needsExtendedFilter) {
			const { data, error } = await supabase.rpc(
				"get_latest_verifications",
				{
					p_status: filter,
					p_search: trimmedSearch,
					p_limit: safeLimit,
					p_offset: safeOffset,
				},
			);
			if (error) throw error;
			verifications = (data || []) as IdVerification[];
		} else {
			let houseAllowedIds: Set<string> | null = null;
			if (houseFilter !== "all") {
				let houseQuery = supabase.from("profiles").select("id");
				if (houseFilter === "none") {
					houseQuery = houseQuery.is("guild", null);
				} else {
					houseQuery = houseQuery.eq("guild", houseFilter);
				}
				const { data: houseRows, error: houseErr } = await houseQuery;
				if (houseErr) throw houseErr;
				houseAllowedIds = new Set(
					((houseRows || []) as Array<{ id: string }>).map(
						(r) => r.id,
					),
				);
				if (houseAllowedIds.size === 0) return [];
			}

			const batchSize = 200;
			const allMatched: IdVerification[] = [];
			let rpcOffset = 0;

			for (let iteration = 0; iteration < 50; iteration++) {
				const { data, error } = await supabase.rpc(
					"get_latest_verifications",
					{
						p_status: filter,
						p_search: trimmedSearch,
						p_limit: batchSize,
						p_offset: rpcOffset,
					},
				);
				if (error) throw error;
				const batch = (data || []) as IdVerification[];
				for (const row of batch) {
					if (
						accountTypeFilter !== "all" &&
						normalizeVerificationAccountType(
							row.requested_account_type,
						) !== accountTypeFilter
					) {
						continue;
					}
					if (houseAllowedIds && !houseAllowedIds.has(row.user_id)) {
						continue;
					}
					allMatched.push(row);
				}
				if (
					batch.length < batchSize ||
					(sortBy === "newest" &&
						allMatched.length >= safeOffset + safeLimit)
				) {
					break;
				}
				rpcOffset += batch.length;
			}

			if (sortBy === "oldest") {
				allMatched.sort((a, b) => {
					const diff =
						Date.parse(a.created_at) - Date.parse(b.created_at);
					return diff !== 0 ? diff : a.id.localeCompare(b.id);
				});
			}

			verifications = allMatched.slice(
				safeOffset,
				safeOffset + safeLimit,
			);
		}
	} else {
		let allowedUserIds: string[] | null = null;

		if (trimmedSearch) {
			const safeSearch = sanitizePostgrestSearch(trimmedSearch);
			if (!safeSearch) return [];

			const matchedUserIds = await findMatchingProfileIds(
				safeSearch,
				true,
			);
			if (UUID_REGEX.test(trimmedSearch)) {
				matchedUserIds.push(trimmedSearch);
			}
			allowedUserIds = Array.from(new Set(matchedUserIds));
			if (allowedUserIds.length === 0) return [];
		}

		if (houseFilter !== "all") {
			let houseQuery = supabase.from("profiles").select("id");
			if (houseFilter === "none") {
				houseQuery = houseQuery.is("guild", null);
			} else {
				houseQuery = houseQuery.eq("guild", houseFilter);
			}
			if (allowedUserIds) {
				houseQuery = houseQuery.in("id", allowedUserIds);
			}
			const { data: houseRows, error: houseErr } = await houseQuery;
			if (houseErr) throw houseErr;
			allowedUserIds = ((houseRows || []) as Array<{ id: string }>).map(
				(r) => r.id,
			);
			if (allowedUserIds.length === 0) return [];
		}

		const ascending = sortBy === "oldest";
		let query = supabase
			.from("id_verifications")
			.select(VERIFICATION_PROJECTION)
			.order("created_at", { ascending })
			.order("id", { ascending });

		if (filter !== "all") {
			query = query.eq("status", filter);
		}

		if (accountTypeFilter !== "all") {
			query = query.eq("requested_account_type", accountTypeFilter);
		}

		if (allowedUserIds) {
			if (allowedUserIds.length <= 200) {
				query = query.in("user_id", allowedUserIds);
				query = query.range(safeOffset, safeOffset + safeLimit - 1);
				const { data, error } = await query;
				if (error) throw error;
				verifications = (data || []) as IdVerification[];
			} else {
				const allowedSet = new Set(allowedUserIds);
				const targetCount = safeOffset + safeLimit;
				const batchSize = 200;
				const matched: IdVerification[] = [];
				let batchOffset = 0;

				for (let iteration = 0; iteration < 50; iteration++) {
					let batchQuery = supabase
						.from("id_verifications")
						.select(VERIFICATION_PROJECTION)
						.order("created_at", { ascending })
						.order("id", { ascending });
					if (filter !== "all") {
						batchQuery = batchQuery.eq("status", filter);
					}
					if (accountTypeFilter !== "all") {
						batchQuery = batchQuery.eq(
							"requested_account_type",
							accountTypeFilter,
						);
					}
					const { data: batchData, error: batchErr } =
						await batchQuery.range(
							batchOffset,
							batchOffset + batchSize - 1,
						);
					if (batchErr) throw batchErr;
					const batch = (batchData || []) as IdVerification[];
					for (const row of batch) {
						if (allowedSet.has(row.user_id)) {
							matched.push(row);
						}
					}
					if (
						batch.length < batchSize ||
						matched.length >= targetCount
					) {
						break;
					}
					batchOffset += batch.length;
				}

				verifications = matched.slice(safeOffset, targetCount);
			}
		} else {
			query = query.range(safeOffset, safeOffset + safeLimit - 1);
			const { data, error } = await query;
			if (error) throw error;
			verifications = (data || []) as IdVerification[];
		}
	}

	if (verifications.length === 0) return [];

	const userIds = Array.from(new Set(verifications.map((v) => v.user_id)));
	const [
		{ data: profiles, error: profErr },
		{ data: privateProfiles, error: privErr },
	] = await Promise.all([
		supabase.from("profiles").select(PROFILE_PROJECTION).in("id", userIds),
		supabase
			.from("private_profiles")
			.select("user_id, email, first_name, last_name")
			.in("user_id", userIds),
	]);

	if (profErr) throw profErr;
	if (privErr) throw privErr;

	const privateMap = buildPrivateProfileMap(
		privateProfiles as PrivateProfileRecord[] | null,
	);

	const profileMap = new Map(
		(profiles || []).map((p) => {
			const priv = privateMap.get(p.id);
			return [
				p.id,
				{
					...p,
					email: priv?.email ?? "",
					first_name: priv?.first_name ?? null,
					last_name: priv?.last_name ?? null,
				} as Profile,
			];
		}),
	);

	return verifications.map((v) => ({
		...v,
		profile: profileMap.get(v.user_id) || null,
		documentSignedUrl: null,
	}));
}

async function notifyVerificationDecisionByEmail(
	verificationId: string,
	status: "approved" | "rejected",
	rejectionReason?: string,
): Promise<void> {
	try {
		const { error } = await supabase.functions.invoke(
			"send-verification-email",
			{
				body: {
					verificationId,
					status,
					...(rejectionReason ? { rejectionReason } : {}),
				},
			},
		);
		if (error) {
			const message = await extractFunctionErrorMessage(
				error,
				error.message,
			);
			console.warn(
				`Failed to send verification ${status} email:`,
				message,
			);
		}
	} catch (err) {
		console.warn(`Failed to send verification ${status} email:`, err);
	}
}

async function notifyVerificationDecisionsByEmail(
	verificationIds: string[],
	status: "approved" | "rejected",
	rejectionReason?: string,
): Promise<void> {
	const uniqueIds = Array.from(new Set(verificationIds.filter(Boolean)));
	if (uniqueIds.length === 0) return;

	for (const chunk of chunkArray(uniqueIds, BATCH_CHUNK_SIZE)) {
		try {
			const { error } = await supabase.functions.invoke(
				"send-verification-email",
				{
					body: {
						verificationIds: chunk,
						status,
						...(rejectionReason ? { rejectionReason } : {}),
					},
				},
			);
			if (error) {
				const message = await extractFunctionErrorMessage(
					error,
					error.message,
				);
				console.warn(
					`Failed to send batch verification ${status} emails:`,
					message,
				);
			}
		} catch (err) {
			console.warn(
				`Failed to send batch verification ${status} emails:`,
				err,
			);
		}
	}
}

export async function approveVerification(
	verificationId: string,
	adminId: string,
): Promise<void> {
	const now = new Date().toISOString();
	const { data: updatedRow, error } = await supabase
		.from("id_verifications")
		.update({
			status: "approved",
			reviewed_by: adminId,
			reviewed_at: now,
			rejection_reason: null,
			updated_at: now,
		})
		.eq("id", verificationId)
		.select("id, user_id, requested_account_type")
		.maybeSingle();

	if (error) throw error;
	await notifyVerificationDecisionByEmail(verificationId, "approved");

	const typedRow = updatedRow as {
		id: string;
		user_id?: string | null;
		requested_account_type?: string | null;
	} | null;
	await recordAdminAuditAction({
		actorId: adminId,
		targetUserId: typedRow?.user_id ?? null,
		targetType: "verification",
		targetId: verificationId,
		action: "verify_approve",
		moderatorNote: "Verification approved.",
		metadata: typedRow?.requested_account_type
			? { requested_account_type: typedRow.requested_account_type }
			: undefined,
	});
}

export async function rejectVerification(
	verificationId: string,
	adminId: string,
	reason: string,
): Promise<void> {
	const now = new Date().toISOString();
	const trimmedReason = reason.trim();
	const { data: updatedRow, error } = await supabase
		.from("id_verifications")
		.update({
			status: "rejected",
			reviewed_by: adminId,
			reviewed_at: now,
			rejection_reason: trimmedReason,
			updated_at: now,
		})
		.eq("id", verificationId)
		.select("id, user_id, requested_account_type")
		.maybeSingle();

	if (error) throw error;
	await notifyVerificationDecisionByEmail(
		verificationId,
		"rejected",
		trimmedReason,
	);

	const typedRow = updatedRow as {
		id: string;
		user_id?: string | null;
		requested_account_type?: string | null;
	} | null;
	await recordAdminAuditAction({
		actorId: adminId,
		targetUserId: typedRow?.user_id ?? null,
		targetType: "verification",
		targetId: verificationId,
		action: "verify_reject",
		moderatorNote: trimmedReason,
		publicExplanation: trimmedReason,
		metadata: typedRow?.requested_account_type
			? { requested_account_type: typedRow.requested_account_type }
			: undefined,
	});
}

export async function bulkApproveVerifications(
	verificationIds: string[],
	adminId: string,
): Promise<{ approvedCount: number }> {
	const uniqueIds = Array.from(new Set(verificationIds.filter(Boolean)));
	if (uniqueIds.length === 0) {
		return { approvedCount: 0 };
	}

	const now = new Date().toISOString();
	const { data, error } = await supabase
		.from("id_verifications")
		.update({
			status: "approved",
			reviewed_by: adminId,
			reviewed_at: now,
			rejection_reason: null,
			updated_at: now,
		})
		.in("id", uniqueIds)
		.select("id, user_id");

	if (error) throw error;

	const approvedRows = (data || []) as Array<{
		id: string;
		user_id?: string | null;
	}>;
	const approvedIds = approvedRows.map((row) => row.id);
	await notifyVerificationDecisionsByEmail(approvedIds, "approved");

	if (approvedIds.length > 0) {
		await recordAdminAuditAction({
			actorId: adminId,
			targetUserId: approvedRows[0]?.user_id ?? null,
			targetType: "verification",
			targetId: approvedIds[0],
			action: "verify_bulk_approve",
			moderatorNote: `Bulk approved ${approvedIds.length} verification(s).`,
			metadata: {
				count: approvedIds.length,
				verificationIds: approvedIds,
			},
		});
	}

	return { approvedCount: approvedIds.length };
}

export async function bulkRejectVerifications(params: {
	verificationIds: string[];
	userIds: string[];
	adminId: string;
	reason: string;
	deleteAccounts?: boolean;
}): Promise<{ rejectedCount: number; deletedResult?: BulkDeleteUsersResult }> {
	const uniqueVerificationIds = Array.from(
		new Set(params.verificationIds.filter(Boolean)),
	);
	if (uniqueVerificationIds.length === 0) {
		return { rejectedCount: 0 };
	}

	const now = new Date().toISOString();
	const trimmedReason = params.reason.trim();

	const { data, error } = await supabase
		.from("id_verifications")
		.update({
			status: "rejected",
			reviewed_by: params.adminId,
			reviewed_at: now,
			rejection_reason: trimmedReason,
			updated_at: now,
		})
		.in("id", uniqueVerificationIds)
		.select("id, user_id");

	if (error) throw error;

	const rejectedRows = (data || []) as Array<{
		id: string;
		user_id?: string | null;
	}>;
	const rejectedIds = rejectedRows.map((row) => row.id);

	// Send batch rejection emails BEFORE any account deletion while email records still exist
	await notifyVerificationDecisionsByEmail(
		rejectedIds,
		"rejected",
		trimmedReason,
	);

	if (rejectedIds.length > 0) {
		await recordAdminAuditAction({
			actorId: params.adminId,
			targetUserId: rejectedRows[0]?.user_id ?? null,
			targetType: "verification",
			targetId: rejectedIds[0],
			action: "verify_bulk_reject",
			moderatorNote: `Bulk rejected ${rejectedIds.length} verification(s): ${trimmedReason}`,
			publicExplanation: trimmedReason,
			metadata: {
				count: rejectedIds.length,
				deleteAccounts: Boolean(params.deleteAccounts),
				verificationIds: rejectedIds,
			},
		});
	}

	if (params.deleteAccounts) {
		const uniqueUserIds = Array.from(
			new Set(params.userIds.filter(Boolean)),
		);
		if (uniqueUserIds.length > 0) {
			const deletedResult = await adminBulkDeleteUsers(
				uniqueUserIds,
				true,
			);
			return {
				rejectedCount: rejectedIds.length,
				deletedResult,
			};
		}
	}

	return { rejectedCount: rejectedIds.length };
}

export async function requestUserReverification(
	targetUserId: string,
	reason?: string,
): Promise<IdVerification> {
	const trimmedUserId = targetUserId?.trim();
	if (!trimmedUserId) {
		throw new Error("Target user ID is required.");
	}
	const { data, error } = await supabase.rpc("admin_request_reverification", {
		p_target_user_id: trimmedUserId,
		p_reason: reason?.trim() || null,
	});
	if (error) throw error;
	return data as IdVerification;
}

export interface FetchAdminUsersParams {
	search?: string;
	roleFilter?: string;
	statusFilter?: AdminUserStatusFilter;
	verificationFilter?: AdminUserVerificationFilter;
	guildFilter?: AdminUserGuildFilter;
	accountTypeFilter?: AdminUserAccountTypeFilter;
	sortBy?: AdminUserSortBy;
	limit?: number;
	offset?: number;
}

interface GetAdminUsersRpcRow {
	id: string;
	username: string;
	display_name: string;
	avatar_url: string | null;
	role: UserRole;
	account_type: AccountType;
	guild: GuildId | null;
	karma: number;
	restricted_until: string | null;
	created_at: string;
	updated_at: string;
	email: string;
	first_name: string | null;
	last_name: string | null;
	verification_id: string | null;
	verification_status: IdVerification["status"] | null;
	verification_requested_account_type: AccountType | null;
	verification_rejection_reason: string | null;
	verification_document_url: string | null;
	verification_reviewed_by: string | null;
	verification_reviewed_at: string | null;
	verification_created_at: string | null;
	verification_updated_at: string | null;
	total_count: number | string;
}

function isMissingRpcError(err: unknown, fnName: string): boolean {
	const e = err as { code?: string; message?: string } | null;
	if (!e) return false;
	return (
		e.code === "42883" ||
		e.code === "PGRST202" ||
		Boolean(e.message?.includes(fnName))
	);
}

export async function fetchAdminUsers(
	params: FetchAdminUsersParams = {},
): Promise<AdminUsersPage> {
	const {
		search = "",
		roleFilter = "all",
		statusFilter = "all",
		verificationFilter = "all",
		guildFilter = "all",
		accountTypeFilter = "all",
		sortBy = "newest",
		limit = 50,
		offset = 0,
	} = params;

	const safeLimit = Math.max(1, limit);
	const safeOffset = Math.max(0, offset);
	const trimmedSearch = search.trim();

	const { data: rpcData, error: rpcError } = await supabase.rpc(
		"get_admin_users",
		{
			p_search: trimmedSearch,
			p_role: roleFilter || "all",
			p_status: statusFilter,
			p_verification: verificationFilter,
			p_guild: guildFilter,
			p_account_type: accountTypeFilter,
			p_sort: sortBy,
			p_limit: safeLimit,
			p_offset: safeOffset,
		},
	);

	if (!rpcError) {
		const rows = (rpcData || []) as GetAdminUsersRpcRow[];
		const totalCount =
			rows.length > 0 ? Number(rows[0].total_count ?? rows.length) : 0;
		const items: AdminUserItem[] = rows.map((row) => ({
			id: row.id,
			username: row.username,
			display_name: row.display_name,
			avatar_url: row.avatar_url,
			role: row.role,
			account_type: row.account_type,
			guild: row.guild,
			karma: row.karma,
			restricted_until: row.restricted_until,
			created_at: row.created_at,
			updated_at: row.updated_at,
			email: row.email ?? "",
			first_name: row.first_name ?? null,
			last_name: row.last_name ?? null,
			verification: row.verification_id
				? {
						id: row.verification_id,
						user_id: row.id,
						document_url: row.verification_document_url ?? "",
						status: row.verification_status ?? "pending",
						requested_account_type:
							row.verification_requested_account_type ??
							undefined,
						rejection_reason:
							row.verification_rejection_reason ?? null,
						reviewed_by: row.verification_reviewed_by ?? null,
						reviewed_at: row.verification_reviewed_at ?? null,
						created_at:
							row.verification_created_at ?? row.created_at,
						updated_at:
							row.verification_updated_at ?? row.updated_at,
					}
				: null,
		}));

		return { items, totalCount };
	}

	if (!isMissingRpcError(rpcError, "get_admin_users")) {
		throw rpcError;
	}

	// Fallback if get_admin_users RPC is not yet deployed
	let searchOrFilter: string | null = null;
	if (trimmedSearch) {
		const safeSearch = sanitizePostgrestSearch(trimmedSearch);
		if (!safeSearch) return { items: [], totalCount: 0 };

		const { data: matchedPrivate, error: matchedPrivateErr } =
			await supabase
				.from("private_profiles")
				.select("user_id")
				.or(buildPrivateProfileSearchFilter(safeSearch))
				.limit(200);
		if (matchedPrivateErr) throw matchedPrivateErr;

		const privateMatchedUserIds = Array.from(
			new Set(
				((matchedPrivate || []) as Array<{ user_id: string }>)
					.map((m) => m.user_id)
					.filter(Boolean),
			),
		);

		const orClauses = [
			`username.ilike.%${safeSearch}%`,
			`display_name.ilike.%${safeSearch}%`,
		];
		if (UUID_REGEX.test(trimmedSearch)) {
			orClauses.push(`id.eq.${trimmedSearch}`);
		}
		if (privateMatchedUserIds.length > 0) {
			orClauses.push(`id.in.(${privateMatchedUserIds.join(",")})`);
		}
		searchOrFilter = orClauses.join(",");
	}

	const nowIso = new Date().toISOString();
	const buildProfilesQuery = (withExactCount: boolean) => {
		let query = supabase
			.from("profiles")
			.select(
				PROFILE_PROJECTION,
				withExactCount ? { count: "exact" } : undefined,
			);

		switch (sortBy) {
			case "oldest":
				query = query
					.order("created_at", { ascending: true })
					.order("id", { ascending: true });
				break;
			case "karma":
				query = query
					.order("karma", { ascending: false })
					.order("created_at", { ascending: false })
					.order("id", { ascending: false });
				break;
			case "name":
				query = query
					.order("username", { ascending: true })
					.order("id", { ascending: true });
				break;
			default:
				query = query
					.order("created_at", { ascending: false })
					.order("id", { ascending: false });
				break;
		}

		if (roleFilter && roleFilter !== "all") {
			query = query.eq("role", roleFilter);
		}
		if (statusFilter === "restricted") {
			query = query.gt("restricted_until", nowIso);
		} else if (statusFilter === "active") {
			query = query.or(
				`restricted_until.is.null,restricted_until.lte.${nowIso}`,
			);
		}
		if (guildFilter === "none") {
			query = query.is("guild", null);
		} else if (guildFilter !== "all") {
			query = query.eq("guild", guildFilter);
		}
		if (accountTypeFilter !== "all") {
			query = query.eq("account_type", accountTypeFilter);
		}
		if (searchOrFilter) {
			query = query.or(searchOrFilter);
		}
		return query;
	};

	const enrichProfiles = async (
		profiles: Array<
			Omit<Profile, "email"> & { restricted_until?: string | null }
		>,
	): Promise<AdminUserItem[]> => {
		if (profiles.length === 0) return [];
		const userIds = profiles.map((p) => p.id);
		const [
			{ data: verifications, error: verifErr },
			{ data: privateProfiles, error: privErr },
		] = await Promise.all([
			supabase
				.from("id_verifications")
				.select(VERIFICATION_PROJECTION)
				.in("user_id", userIds)
				.order("created_at", { ascending: false })
				.order("id", { ascending: false }),
			supabase
				.from("private_profiles")
				.select("user_id, email, first_name, last_name")
				.in("user_id", userIds),
		]);

		if (verifErr) throw verifErr;
		if (privErr) throw privErr;

		const verifMap = new Map<string, IdVerification>();
		for (const v of verifications || []) {
			if (!verifMap.has(v.user_id)) {
				verifMap.set(v.user_id, v as IdVerification);
			}
		}

		const privateMap = buildPrivateProfileMap(
			privateProfiles as PrivateProfileRecord[] | null,
		);

		return profiles.map((p) => {
			const priv = privateMap.get(p.id);
			return {
				...p,
				email: priv?.email ?? "",
				first_name: priv?.first_name ?? null,
				last_name: priv?.last_name ?? null,
				verification: verifMap.get(p.id) || null,
			};
		});
	};

	if (verificationFilter === "all") {
		const {
			data: profiles,
			error,
			count,
		} = await buildProfilesQuery(true).range(
			safeOffset,
			safeOffset + safeLimit - 1,
		);
		if (error) throw error;
		const items = await enrichProfiles((profiles || []) as any[]);
		return {
			items,
			totalCount: count ?? items.length,
		};
	}

	const batchSize = 150;
	const matched: AdminUserItem[] = [];
	let batchOffset = 0;

	for (let iteration = 0; iteration < 50; iteration++) {
		const { data: batchProfiles, error } = await buildProfilesQuery(
			false,
		).range(batchOffset, batchOffset + batchSize - 1);
		if (error) throw error;
		const rows = (batchProfiles || []) as any[];
		const enriched = await enrichProfiles(rows);
		for (const item of enriched) {
			const status = item.verification?.status ?? "none";
			if (status === verificationFilter) {
				matched.push(item);
			}
		}
		if (rows.length < batchSize) {
			break;
		}
		batchOffset += rows.length;
	}

	return {
		items: matched.slice(safeOffset, safeOffset + safeLimit),
		totalCount: matched.length,
	};
}

export async function updateUserGuild(
	userId: string,
	guild: GuildId | null,
): Promise<void> {
	const trimmedUserId = userId?.trim();
	if (!trimmedUserId) {
		throw new Error("Target user ID is required.");
	}

	if (guild === null) {
		const { data: profile, error: profErr } = await supabase
			.from("profiles")
			.select("role")
			.eq("id", trimmedUserId)
			.single();

		if (profErr) throw profErr;
		if (profile?.role === "house_mod") {
			throw new Error(
				"Change this user's role from House Mod before removing their House.",
			);
		}
	}

	const { error } = await supabase
		.from("profiles")
		.update({
			guild,
			updated_at: new Date().toISOString(),
		})
		.eq("id", trimmedUserId);

	if (error) throw error;

	await recordAdminAuditAction({
		targetUserId: trimmedUserId,
		targetType: "user",
		targetId: trimmedUserId,
		guild,
		action: "user_guild_update",
		moderatorNote: guild
			? `Assigned user house to ${guild}.`
			: "Cleared user house assignment.",
		metadata: { guild },
	});
}

export async function updateUserAccountType(
	userId: string,
	accountType: AccountType,
): Promise<void> {
	const trimmedUserId = userId?.trim();
	if (!trimmedUserId) {
		throw new Error("Target user ID is required.");
	}
	if (accountType !== "student" && accountType !== "instructor") {
		throw new Error("Invalid account type.");
	}

	const updates: {
		account_type: AccountType;
		year_level?: YearLevel;
		updated_at: string;
	} = {
		account_type: accountType,
		updated_at: new Date().toISOString(),
	};

	if (accountType === "instructor") {
		const { data: profile, error: profErr } = await supabase
			.from("profiles")
			.select("year_level")
			.eq("id", trimmedUserId)
			.single();

		if (profErr) throw profErr;

		if (profile?.year_level === null || profile?.year_level === undefined) {
			updates.year_level = 5;
		}
	}

	const { error } = await supabase
		.from("profiles")
		.update(updates)
		.eq("id", trimmedUserId);

	if (error) throw error;

	await recordAdminAuditAction({
		targetUserId: trimmedUserId,
		targetType: "user",
		targetId: trimmedUserId,
		action: "user_account_type_update",
		moderatorNote: `Updated account type to ${accountType}.`,
		metadata: { account_type: accountType },
	});
}

export async function updateUserRole(
	userId: string,
	newRole: UserRole,
): Promise<void> {
	if (newRole === "house_mod") {
		const { data: profile, error: profErr } = await supabase
			.from("profiles")
			.select("guild")
			.eq("id", userId)
			.single();

		if (profErr) throw profErr;
		if (!profile?.guild) {
			throw new Error(
				"User must be aligned with a House before being assigned as House Mod.",
			);
		}
	}

	const { error } = await supabase
		.from("profiles")
		.update({
			role: newRole,
			updated_at: new Date().toISOString(),
		})
		.eq("id", userId);

	if (error) throw error;

	await recordAdminAuditAction({
		targetUserId: userId,
		targetType: "user",
		targetId: userId,
		action: "user_role_update",
		moderatorNote: `Updated user role to ${newRole}.`,
		metadata: { role: newRole },
	});
}

export async function restrictUserAccount(params: {
	targetUserId: string;
	duration: RestrictionDuration;
	reason: string;
	guild?: GuildId | null;
}): Promise<void> {
	const targetUserId = params.targetUserId?.trim();
	const trimmedReason = params.reason?.trim();
	if (!targetUserId) {
		throw new Error("Target user ID is required.");
	}
	if (!trimmedReason) {
		throw new Error("A reason is required to restrict a user.");
	}

	const caller = await getCallerProfile();

	const [
		{ data: targetRow, error: targetErr },
		{ data: targetPrivate, error: targetPrivateErr },
	] = await Promise.all([
		supabase
			.from("profiles")
			.select("id, username, role, guild")
			.eq("id", targetUserId)
			.maybeSingle(),
		supabase
			.from("private_profiles")
			.select("email")
			.eq("user_id", targetUserId)
			.maybeSingle(),
	]);

	if (targetErr) throw targetErr;
	if (targetPrivateErr) throw targetPrivateErr;
	if (!targetRow) {
		throw new Error("Target user not found.");
	}

	const target = {
		...(targetRow as {
			id: string;
			username?: string | null;
			role?: string | null;
			guild?: GuildId | null;
		}),
		email:
			(targetPrivate as { email?: string | null } | null)?.email ?? null,
	};

	if (!canRestrictTarget(caller, target)) {
		throw new Error("You do not have permission to restrict this user.");
	}

	const now = new Date();
	const meta = getRestrictionMeta(params.duration);
	const restrictedUntil = new Date(now.getTime() + meta.ms).toISOString();
	const actionType = meta.action;
	const fallbackAction = getLegacyFallbackRestrictAction(meta.value);

	const { error: updateErr } = await supabase
		.from("profiles")
		.update({
			restricted_until: restrictedUntil,
			updated_at: now.toISOString(),
		})
		.eq("id", targetUserId);

	if (updateErr) throw updateErr;

	let { data: actionRow, error: auditErr } = await supabase
		.from("moderation_actions")
		.insert({
			actor_id: caller.id,
			target_user_id: targetUserId,
			target_type: "user",
			target_id: targetUserId,
			guild: params.guild ?? target.guild ?? null,
			action: actionType,
			moderator_note: trimmedReason,
			public_explanation: trimmedReason,
			report_ids: [],
			metadata: { restriction_duration: params.duration },
		})
		.select("id")
		.single();

	if (
		auditErr &&
		fallbackAction !== actionType &&
		(auditErr as { code?: string } | null)?.code === "23514"
	) {
		const retry = await supabase
			.from("moderation_actions")
			.insert({
				actor_id: caller.id,
				target_user_id: targetUserId,
				target_type: "user",
				target_id: targetUserId,
				guild: params.guild ?? target.guild ?? null,
				action: fallbackAction,
				moderator_note: trimmedReason,
				public_explanation: trimmedReason,
				report_ids: [],
				metadata: { restriction_duration: params.duration },
			})
			.select("id")
			.single();
		actionRow = retry.data;
		auditErr = retry.error;
	}

	if (auditErr) throw auditErr;

	const actionId = (actionRow as { id: string }).id;
	try {
		await supabase.rpc("notify_moderation_outcome", {
			p_recipient_id: targetUserId,
			p_title: `Posting Restricted (${meta.label})`,
			p_body: `Your account has been restricted from posting and commenting for ${meta.durationText}: ${trimmedReason}`,
			p_post_id: null,
			p_comment_id: null,
			p_data: {
				kind: "moderation_subject_outcome",
				targetType: "user",
				action: actionType,
				actionId,
				canAppeal: true,
			},
		});
	} catch {
		// Best-effort notification delivery
	}
}

export async function liftUserRestriction(params: {
	targetUserId: string;
	note?: string;
	guild?: GuildId | null;
}): Promise<void> {
	const targetUserId = params.targetUserId?.trim();
	if (!targetUserId) {
		throw new Error("Target user ID is required.");
	}

	const caller = await getCallerProfile();

	const [
		{ data: targetRow, error: targetErr },
		{ data: targetPrivate, error: targetPrivateErr },
	] = await Promise.all([
		supabase
			.from("profiles")
			.select("id, username, role, guild")
			.eq("id", targetUserId)
			.maybeSingle(),
		supabase
			.from("private_profiles")
			.select("email")
			.eq("user_id", targetUserId)
			.maybeSingle(),
	]);

	if (targetErr) throw targetErr;
	if (targetPrivateErr) throw targetPrivateErr;
	if (!targetRow) {
		throw new Error("Target user not found.");
	}

	const target = {
		...(targetRow as {
			id: string;
			username?: string | null;
			role?: string | null;
			guild?: GuildId | null;
		}),
		email:
			(targetPrivate as { email?: string | null } | null)?.email ?? null,
	};

	if (!canRestrictTarget(caller, target)) {
		throw new Error(
			"You do not have permission to lift this user's restriction.",
		);
	}

	const nowIso = new Date().toISOString();
	const trimmedNote = params.note?.trim() || null;

	const { error: clearErr } = await supabase
		.from("profiles")
		.update({
			restricted_until: null,
			updated_at: nowIso,
		})
		.eq("id", targetUserId);

	if (clearErr) throw clearErr;

	const { error: auditErr } = await supabase
		.from("moderation_actions")
		.insert({
			actor_id: caller.id,
			target_user_id: targetUserId,
			target_type: "user",
			target_id: targetUserId,
			guild: params.guild ?? target.guild ?? null,
			action: "lift_restriction",
			moderator_note: trimmedNote,
			public_explanation: null,
			report_ids: [],
		});

	if (auditErr) throw auditErr;

	const notif = buildRestrictionLiftedNotification({
		moderatorNote: trimmedNote,
	});
	try {
		await supabase.rpc("notify_moderation_outcome", {
			p_recipient_id: targetUserId,
			p_title: notif.title,
			p_body: notif.body,
			p_post_id: null,
			p_comment_id: null,
			p_data: notif.data,
		});
	} catch {
		// Best-effort notification delivery
	}
}

export async function fetchAdminPosts(
	search = "",
	visibilityFilter: AdminPostVisibilityFilter = "all",
): Promise<Post[]> {
	const feedResult = await fetchFeedPosts(
		"all",
		"new",
		undefined,
		null,
		true,
		100,
	);
	let posts = feedResult.items;

	if (visibilityFilter !== "all") {
		posts = posts.filter((p) => p.visibility === visibilityFilter);
	}

	if (search.trim()) {
		const s = search.trim().toLowerCase();
		const cleanTag = s.replace(/^#+/, "");
		posts = posts.filter((p) => {
			const titleMatch = p.title?.toLowerCase().includes(s);
			const contentMatch = p.content?.toLowerCase().includes(s);
			const authorMatch =
				p.author?.username?.toLowerCase().includes(s) ||
				p.author?.display_name?.toLowerCase().includes(s) ||
				p.author?.email?.toLowerCase().includes(s);
			const guildMatch = p.guild?.toLowerCase().includes(s);
			const tagsMatch = normalizePostTags(p.tags).some((t) =>
				t.toLowerCase().replace(/^#+/, "").includes(cleanTag),
			);
			return (
				titleMatch ||
				contentMatch ||
				authorMatch ||
				guildMatch ||
				tagsMatch
			);
		});
	}

	return posts;
}

export async function fetchAdminPostsPage(params: {
	search?: string;
	visibilityFilter?: AdminPostVisibilityFilter;
	houseFilter?: GuildId | "all";
	postTypeFilter?: AdminPostTypeFilter;
	contentFilter?: AdminPostContentFilter;
	dateRangeFilter?: AdminPostDateRangeFilter;
	sortBy?: AdminPostSortBy;
	limit?: number;
	offset?: number;
	callerRole?: string | null;
	callerGuild?: GuildId | null;
}): Promise<Post[]> {
	const {
		search = "",
		visibilityFilter = "all",
		houseFilter = "all",
		postTypeFilter = "all",
		contentFilter = "all",
		dateRangeFilter = "all",
		sortBy = "newest",
		limit = 25,
		offset = 0,
		callerRole = null,
		callerGuild = null,
	} = params;

	if (callerRole === "house_mod" && !callerGuild) {
		return [];
	}

	const effectiveHouseFilter: GuildId | "all" =
		callerRole === "house_mod" ? (callerGuild as GuildId) : houseFilter;

	const trimmedSearch = search.trim();
	let searchOrFilter: string | null = null;
	if (trimmedSearch) {
		const baseFilter = buildPostSearchOrFilter(trimmedSearch);
		const safeSearch = sanitizePostgrestSearch(trimmedSearch);
		const matchedProfileIds = safeSearch
			? await findMatchingProfileIds(safeSearch, false)
			: [];
		searchOrFilter =
			matchedProfileIds.length > 0
				? `${baseFilter},author_id.in.(${matchedProfileIds.join(",")})`
				: baseFilter;
	}

	const dateRangeCutoffIso = (() => {
		if (dateRangeFilter === "all") return null;
		const days =
			dateRangeFilter === "24h" ? 1 : dateRangeFilter === "7d" ? 7 : 30;
		return new Date(Date.now() - days * DAY_MS).toISOString();
	})();

	const buildQuery = (projection: string) => {
		let query = supabase.from("posts").select(projection);

		if (visibilityFilter !== "all") {
			query = query.eq("visibility", visibilityFilter);
		}

		if (effectiveHouseFilter !== "all") {
			query = query.eq("guild", effectiveHouseFilter);
		}

		if (postTypeFilter === "event") {
			query = query.not("event_date", "is", null);
		} else if (postTypeFilter !== "all") {
			query = query.eq("post_type", postTypeFilter);
		}

		if (contentFilter === "image") {
			query = query.not("image_url", "is", null).neq("image_url", "");
		} else if (contentFilter === "code") {
			query = query
				.not("code_snippet", "is", null)
				.neq("code_snippet", "");
		} else if (contentFilter === "edited") {
			query = query.eq("is_edited", true);
		}

		if (dateRangeCutoffIso) {
			query = query.gte("created_at", dateRangeCutoffIso);
		}

		if (searchOrFilter) {
			query = query.or(searchOrFilter);
		}

		switch (sortBy) {
			case "oldest":
				query = query
					.order("created_at", { ascending: true })
					.order("id", { ascending: true });
				break;
			case "most_upvoted":
				query = query
					.order("upvotes_count", { ascending: false })
					.order("created_at", { ascending: false })
					.order("id", { ascending: false });
				break;
			case "most_discussed":
				query = query
					.order("comments_count", { ascending: false })
					.order("created_at", { ascending: false })
					.order("id", { ascending: false });
				break;
			default:
				query = query
					.order("created_at", { ascending: false })
					.order("id", { ascending: false });
				break;
		}

		return query.range(offset, offset + limit - 1);
	};

	let { data, error } = await buildQuery(ADMIN_POST_PROJECTION);

	if (
		error &&
		(error.code === "42703" || error.message?.includes("post_type"))
	) {
		const retry = await buildQuery(LEGACY_ADMIN_POST_PROJECTION);
		data = retry.data;
		error = retry.error;
	}

	if (error) throw error;
	if (!data || data.length === 0) return [];

	const mappedPosts: Post[] = (
		data as unknown as Array<
			Omit<Post, "author" | "tags"> & {
				tags?: string[] | string | null;
				author?: PostAuthor | PostAuthor[] | null;
			}
		>
	).map((item) => {
		const authorObj = unwrapSingle(item.author);
		return {
			...item,
			tags: normalizePostTags(item.tags),
			author: authorObj || {
				id: item.author_id,
				username: "User",
				display_name: "User",
			},
		} as Post;
	});

	return filterAndSortAdminPosts(mappedPosts, {
		houseFilter: effectiveHouseFilter,
		sortBy,
		userRole: callerRole,
		userGuild: callerGuild,
	});
}

export async function bulkDeleteAdminPosts(
	posts: Array<{ id: string; author_id: string; guild?: GuildId | null }>,
	moderatorNote?: string,
): Promise<{ deletedCount: number }> {
	const seen = new Set<string>();
	const uniquePosts: Array<{
		id: string;
		author_id: string;
		guild?: GuildId | null;
	}> = [];
	for (const post of posts) {
		if (!post?.id || seen.has(post.id)) continue;
		seen.add(post.id);
		uniquePosts.push(post);
	}

	if (uniquePosts.length === 0) {
		return { deletedCount: 0 };
	}

	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		throw new Error("Authentication required.");
	}

	const trimmedNote = moderatorNote?.trim() || null;
	const auditAction =
		uniquePosts.length > 1 ? "post_bulk_delete" : "post_delete";
	const auditRows = uniquePosts.map((post) => ({
		actor_id: user.id,
		target_user_id: post.author_id || null,
		target_type: "post" as const,
		target_id: post.id,
		guild: post.guild ?? null,
		action: auditAction,
		moderator_note: trimmedNote,
		public_explanation: null,
		report_ids: [] as string[],
	}));

	// Insert audit rows BEFORE deleting posts so audit trail is never missing
	const { error: auditError } = await supabase
		.from("moderation_actions")
		.insert(auditRows);

	if (auditError) {
		const err = auditError as { code?: string };
		if (err.code === "23514") {
			const fallbackRows = auditRows.map((r) => ({
				...r,
				action: "remove_content" as const,
			}));
			const { error: retryErr } = await supabase
				.from("moderation_actions")
				.insert(fallbackRows);
			if (retryErr) throw retryErr;
		} else {
			throw auditError;
		}
	}

	const postIds = uniquePosts.map((p) => p.id);
	const { data: deletedRows, error: deleteError } = await supabase
		.from("posts")
		.delete()
		.in("id", postIds)
		.select("id");

	if (deleteError) throw deleteError;

	return { deletedCount: deletedRows?.length ?? postIds.length };
}

export async function fetchAdminAppeals(
	params: {
		status?: ModerationAppealStatus | "all";
		actionFilter?: ModerationAuditActionType | "all";
		sortBy?: AdminAppealsSortBy;
		search?: string;
		limit?: number;
		offset?: number;
	} = {},
): Promise<AdminModerationAppeal[]> {
	const {
		status = "all",
		actionFilter = "all",
		sortBy = "newest",
		search = "",
		limit = 25,
		offset = 0,
	} = params;

	let actionIdFilter: string[] | null = null;
	if (actionFilter && actionFilter !== "all") {
		const { data: matchingActions, error: actionFilterErr } = await supabase
			.from("moderation_actions")
			.select("id")
			.eq("action", actionFilter)
			.limit(500);
		if (actionFilterErr) throw actionFilterErr;
		actionIdFilter = ((matchingActions || []) as Array<{ id: string }>).map(
			(row) => row.id,
		);
		if (actionIdFilter.length === 0) return [];
	}

	const ascending = sortBy === "oldest";
	let query = supabase
		.from("moderation_appeals")
		.select(
			"*, appellant:profiles!appellant_id(id, username, display_name, avatar_url, guild, role, restricted_until), reviewer:profiles!reviewed_by(id, username, display_name, avatar_url), action:moderation_actions!action_id(*, actor:profiles!actor_id(id, username, display_name, avatar_url), target_user:profiles!target_user_id(id, username, display_name, avatar_url))",
		)
		.order("created_at", { ascending })
		.order("id", { ascending });

	if (status && status !== "all") {
		query = query.eq("status", status);
	}

	if (actionIdFilter) {
		query = query.in("action_id", actionIdFilter);
	}

	const trimmedSearch = search.trim();
	if (trimmedSearch) {
		const safeSearch = sanitizePostgrestSearch(trimmedSearch);
		if (!safeSearch) return [];

		const [matchedProfileIds, matchedActionsRes] = await Promise.all([
			findMatchingProfileIds(safeSearch, false),
			supabase
				.from("moderation_actions")
				.select("id")
				.or(
					`action.ilike.%${safeSearch}%,moderator_note.ilike.%${safeSearch}%,public_explanation.ilike.%${safeSearch}%`,
				)
				.limit(200),
		]);

		const matchedActionIds = (
			(matchedActionsRes.data || []) as Array<{ id: string }>
		)
			.map((row) => row.id)
			.filter(Boolean);

		const orClauses = [
			`reason.ilike.%${safeSearch}%`,
			`review_note.ilike.%${safeSearch}%`,
		];
		if (matchedProfileIds.length > 0) {
			orClauses.push(`appellant_id.in.(${matchedProfileIds.join(",")})`);
		}
		if (matchedActionIds.length > 0) {
			orClauses.push(`action_id.in.(${matchedActionIds.join(",")})`);
		}
		query = query.or(orClauses.join(","));
	}

	query = query.range(offset, offset + limit - 1);

	const { data, error } = await query;
	if (error) throw error;
	if (!data || data.length === 0) return [];

	type RawAction = ModerationActionRecord & {
		actor?: ReportReporter | ReportReporter[] | null;
		target_user?: ReportReporter | ReportReporter[] | null;
	};
	type RawAppeal = Omit<
		AdminModerationAppeal,
		"appellant" | "reviewer" | "action"
	> & {
		appellant?:
			| AdminModerationAppeal["appellant"]
			| NonNullable<AdminModerationAppeal["appellant"]>[]
			| null;
		reviewer?: ReportReporter | ReportReporter[] | null;
		action?: RawAction | RawAction[] | null;
	};

	return (data as RawAppeal[]).map((row) => {
		const rawAction = unwrapSingle(row.action);
		const normalizedAction: ModerationActionRecord | null = rawAction
			? {
					...rawAction,
					actor: unwrapSingle(rawAction.actor),
					target_user: unwrapSingle(rawAction.target_user),
				}
			: null;

		return {
			...row,
			appellant: unwrapSingle(row.appellant),
			reviewer: unwrapSingle(row.reviewer),
			action: normalizedAction,
		};
	});
}

export async function fetchPendingAppealsCount(): Promise<number> {
	const { count, error } = await supabase
		.from("moderation_appeals")
		.select("*", { count: "exact", head: true })
		.eq("status", "pending");

	if (error) throw error;
	return count || 0;
}

export async function reviewModerationAppeal(params: {
	appealId: string;
	decision: "approved" | "rejected";
	reviewNote?: string;
}): Promise<{ restrictionLifted: boolean }> {
	const appealId = params.appealId?.trim();
	if (!appealId) {
		throw new Error("Appeal ID is required.");
	}

	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		throw new Error("Authentication required.");
	}

	const { data: appealData, error: fetchError } = await supabase
		.from("moderation_appeals")
		.select(
			"id, action_id, appellant_id, status, action:moderation_actions!action_id(id, action, target_user_id, guild)",
		)
		.eq("id", appealId)
		.single();

	if (fetchError || !appealData) {
		throw fetchError || new Error("Appeal not found.");
	}

	type LinkedAction = {
		id: string;
		action: ModerationAuditActionType;
		target_user_id: string | null;
		guild?: GuildId | null;
	};
	const appealRow = appealData as {
		id: string;
		action_id: string;
		appellant_id: string;
		status: ModerationAppealStatus;
		action?: LinkedAction | LinkedAction[] | null;
	};

	if (appealRow.status !== "pending") {
		throw new Error("This appeal has already been reviewed.");
	}

	const trimmedNote = params.reviewNote?.trim() || null;
	const nowIso = new Date().toISOString();

	const { data: updatedRows, error: updateError } = await supabase
		.from("moderation_appeals")
		.update({
			status: params.decision,
			reviewed_by: user.id,
			review_note: trimmedNote,
			reviewed_at: nowIso,
		})
		.eq("id", appealId)
		.eq("status", "pending")
		.select("id");

	if (updateError) throw updateError;
	if (!updatedRows || updatedRows.length === 0) {
		throw new Error("This appeal has already been reviewed.");
	}

	const linkedAction = unwrapSingle(appealRow.action);
	let restrictionLifted = false;

	if (
		params.decision === "approved" &&
		linkedAction &&
		isRestrictAction(linkedAction.action)
	) {
		const targetUserId =
			linkedAction.target_user_id || appealRow.appellant_id;

		const { data: appellantProfile, error: appellantProfileError } =
			await supabase
				.from("profiles")
				.select("restricted_until")
				.eq("id", targetUserId)
				.maybeSingle();

		if (appellantProfileError) throw appellantProfileError;

		const currentRestrictedUntil = (
			appellantProfile as { restricted_until?: string | null } | null
		)?.restricted_until;

		if (isProfileRestricted(currentRestrictedUntil)) {
			const { error: clearErr } = await supabase
				.from("profiles")
				.update({
					restricted_until: null,
					updated_at: nowIso,
				})
				.eq("id", targetUserId);

			if (clearErr) throw clearErr;

			const { error: auditErr } = await supabase
				.from("moderation_actions")
				.insert({
					actor_id: user.id,
					target_user_id: targetUserId,
					target_type: "user",
					target_id: targetUserId,
					guild: linkedAction.guild ?? null,
					action: "lift_restriction",
					moderator_note: trimmedNote
						? `Appeal approved: ${trimmedNote}`
						: "Restriction lifted via approved moderation appeal.",
					public_explanation: null,
					report_ids: [],
				});

			if (auditErr) throw auditErr;
			restrictionLifted = true;
		}
	}

	await recordAdminAuditAction({
		actorId: user.id,
		targetUserId: appealRow.appellant_id,
		targetType: "appeal",
		targetId: appealId,
		guild: linkedAction?.guild ?? null,
		action:
			params.decision === "approved" ? "appeal_approve" : "appeal_reject",
		moderatorNote: trimmedNote,
		metadata: {
			actionId: appealRow.action_id,
			restrictionLifted,
		},
	});

	const notif = buildAppealOutcomeNotification({
		decision: params.decision,
		reviewNote: trimmedNote,
		restrictionLifted,
	});

	try {
		await supabase.rpc("notify_moderation_outcome", {
			p_recipient_id: appealRow.appellant_id,
			p_title: notif.title,
			p_body: notif.body,
			p_post_id: null,
			p_comment_id: null,
			p_data: notif.data,
		});
	} catch {
		// Best-effort notification delivery
	}

	return { restrictionLifted };
}

export async function fetchAdminAuditLog(
	params: {
		action?: ModerationAuditActionType | "all";
		targetType?: ModerationAuditTargetType | "all";
		search?: string;
		limit?: number;
		offset?: number;
	} = {},
): Promise<ModerationActionRecord[]> {
	const {
		action = "all",
		targetType = "all",
		search = "",
		limit = 25,
		offset = 0,
	} = params;

	let query = supabase
		.from("moderation_actions")
		.select(
			"*, actor:profiles!actor_id(id, username, display_name, avatar_url), target_user:profiles!target_user_id(id, username, display_name, avatar_url)",
		)
		.order("created_at", { ascending: false });

	if (action && action !== "all") {
		query = query.eq("action", action);
	}

	if (targetType && targetType !== "all") {
		query = query.eq("target_type", targetType);
	}

	const trimmedSearch = search.trim();
	if (trimmedSearch) {
		const safeSearch = sanitizePostgrestSearch(trimmedSearch);
		if (!safeSearch) return [];

		const matchedProfileIds = await findMatchingProfileIds(
			safeSearch,
			false,
		);
		const orClauses = [
			`action.ilike.%${safeSearch}%`,
			`moderator_note.ilike.%${safeSearch}%`,
			`public_explanation.ilike.%${safeSearch}%`,
		];
		if (UUID_REGEX.test(trimmedSearch)) {
			orClauses.push(`target_id.eq.${trimmedSearch}`);
		}
		if (matchedProfileIds.length > 0) {
			const idList = matchedProfileIds.join(",");
			orClauses.push(`actor_id.in.(${idList})`);
			orClauses.push(`target_user_id.in.(${idList})`);
		}
		query = query.or(orClauses.join(","));
	}

	query = query.range(offset, offset + limit - 1);

	const { data, error } = await query;
	if (error) throw error;
	if (!data || data.length === 0) return [];

	return (
		data as Array<
			Omit<ModerationActionRecord, "actor" | "target_user"> & {
				actor?: ReportReporter | ReportReporter[] | null;
				target_user?: ReportReporter | ReportReporter[] | null;
			}
		>
	).map((row) => ({
		...row,
		actor: unwrapSingle(row.actor),
		target_user: unwrapSingle(row.target_user),
	}));
}

async function extractFunctionErrorMessage(
	error: unknown,
	fallback: string,
): Promise<string> {
	if (!error) return fallback;
	if (typeof error === "object" && error !== null) {
		const anyErr = error as {
			message?: string;
			context?: { json?: () => Promise<{ error?: string }> };
		};
		if (anyErr.context && typeof anyErr.context.json === "function") {
			try {
				const body = await anyErr.context.json();
				if (body?.error && typeof body.error === "string") {
					return body.error;
				}
			} catch {}
		}
		if (anyErr.message) {
			return anyErr.message;
		}
	}
	if (typeof error === "string") return error;
	return fallback;
}

export async function adminDeleteUser(
	targetUserId: string,
	options?: { onlyUnverified?: boolean },
): Promise<void> {
	if (!targetUserId) {
		throw new Error("Target user ID is required");
	}

	const { data, error } = await supabase.functions.invoke(
		"admin-user-actions",
		{
			body: {
				action: "delete_user",
				targetUserId,
				...(options?.onlyUnverified ? { onlyUnverified: true } : {}),
			},
		},
	);

	if (error) {
		const message = await extractFunctionErrorMessage(
			error,
			"Failed to delete user",
		);
		throw new Error(message);
	}

	if (!data?.success) {
		throw new Error(data?.error || "Failed to delete user");
	}

	await recordAdminAuditAction({
		targetUserId: null,
		targetType: "user",
		targetId: targetUserId,
		action: "user_delete",
		moderatorNote: options?.onlyUnverified
			? "Deleted unverified user account."
			: "Deleted user account.",
		metadata: {
			deletedUserId: targetUserId,
			onlyUnverified: Boolean(options?.onlyUnverified),
		},
	});
}

export async function adminBulkDeleteUsers(
	targetUserIds: string[],
	onlyUnverified = false,
): Promise<BulkDeleteUsersResult> {
	const uniqueIds = Array.from(
		new Set(
			targetUserIds
				.map((id) => (typeof id === "string" ? id.trim() : ""))
				.filter(Boolean),
		),
	);

	if (uniqueIds.length === 0) {
		return {
			success: true,
			deletedIds: [],
			skippedIds: [],
			failed: [],
			r2Warnings: [],
		};
	}

	const deletedIds: string[] = [];
	const skippedIds: string[] = [];
	const failed: Array<{ userId: string; error: string }> = [];
	const r2Warnings: string[] = [];

	for (const chunk of chunkArray(uniqueIds, BATCH_CHUNK_SIZE)) {
		const { data, error } = await supabase.functions.invoke(
			"admin-user-actions",
			{
				body: {
					action: "bulk_delete_users",
					targetUserIds: chunk,
					onlyUnverified,
				},
			},
		);

		if (error) {
			const message = await extractFunctionErrorMessage(
				error,
				"Failed to bulk delete users",
			);
			throw new Error(message);
		}

		if (!data?.success) {
			throw new Error(data?.error || "Failed to bulk delete users");
		}

		if (Array.isArray(data.deletedIds)) {
			deletedIds.push(...data.deletedIds);
		}
		if (Array.isArray(data.skippedIds)) {
			skippedIds.push(...data.skippedIds);
		}
		if (Array.isArray(data.failed)) {
			failed.push(...data.failed);
		}
		if (Array.isArray(data.r2Warnings)) {
			r2Warnings.push(...data.r2Warnings);
		}
	}

	if (deletedIds.length > 0) {
		await recordAdminAuditAction({
			targetUserId: null,
			targetType: "user",
			targetId: deletedIds[0],
			action: "user_bulk_delete",
			moderatorNote: `Bulk deleted ${deletedIds.length} user account(s).`,
			metadata: {
				count: deletedIds.length,
				deletedIds,
				onlyUnverified,
			},
		});
	}

	return {
		success: true,
		deletedIds,
		skippedIds,
		failed,
		r2Warnings,
	};
}

async function syncLegalNamesDirectly(
	targetUserId: string,
	updates: { first_name?: string | null; last_name?: string | null },
): Promise<boolean> {
	const { data: updatedRows, error: updateErr } = await supabase
		.from("private_profiles")
		.update(updates)
		.eq("user_id", targetUserId)
		.select("user_id");

	if (updateErr) {
		return false;
	}

	if (updatedRows && updatedRows.length > 0) {
		return true;
	}

	const { data: existingRow } = await supabase
		.from("private_profiles")
		.select("email")
		.eq("user_id", targetUserId)
		.maybeSingle();

	const email =
		typeof (existingRow as { email?: unknown } | null)?.email === "string"
			? (existingRow as { email: string }).email
			: "";

	const { error: insertErr } = await supabase.from("private_profiles").upsert(
		{
			user_id: targetUserId,
			email,
			...updates,
		},
		{ onConflict: "user_id" },
	);

	return !insertErr;
}

export async function adminUpdateUserAccount(
	payload: AdminUpdateUserPayload,
): Promise<void> {
	if (!payload.targetUserId) {
		throw new Error("Target user ID is required");
	}

	const hasAuthOrUsernameChanges =
		payload.username !== undefined ||
		payload.email !== undefined ||
		payload.password !== undefined;
	const hasLegalNameChanges =
		payload.firstName !== undefined || payload.lastName !== undefined;

	if (!hasAuthOrUsernameChanges && !hasLegalNameChanges) {
		return;
	}

	const legalNameUpdates: {
		first_name?: string | null;
		last_name?: string | null;
	} = {};
	if (payload.firstName !== undefined) {
		legalNameUpdates.first_name = payload.firstName?.trim() || null;
	}
	if (payload.lastName !== undefined) {
		legalNameUpdates.last_name = payload.lastName?.trim() || null;
	}

	// If only first/last name changed, update private_profiles directly first so
	// admins never hit an edge function requirement for email/username/password.
	if (hasLegalNameChanges && !hasAuthOrUsernameChanges) {
		const updated = await syncLegalNamesDirectly(
			payload.targetUserId,
			legalNameUpdates,
		);
		if (updated) {
			await recordAdminAuditAction({
				targetUserId: payload.targetUserId,
				targetType: "user",
				targetId: payload.targetUserId,
				action: "user_account_update",
				moderatorNote: "Updated user legal name.",
				metadata: { fields: ["firstName", "lastName"] },
			});
			return;
		}
	}

	const { data, error } = await supabase.functions.invoke(
		"admin-user-actions",
		{
			body: {
				action: "update_user",
				...payload,
			},
		},
	);

	if (error) {
		const message = await extractFunctionErrorMessage(
			error,
			"Failed to update user account",
		);
		throw new Error(message);
	}

	if (!data?.success) {
		throw new Error(data?.error || "Failed to update user account");
	}

	// Ensure legal name changes are persisted even if the deployed edge function
	// is an older version that only updated username/email/password.
	if (hasLegalNameChanges) {
		await syncLegalNamesDirectly(payload.targetUserId, legalNameUpdates);
	}

	const changedFields: string[] = [];
	if (payload.username !== undefined) changedFields.push("username");
	if (payload.email !== undefined) changedFields.push("email");
	if (payload.password !== undefined) changedFields.push("password");
	if (hasLegalNameChanges) changedFields.push("legalName");

	await recordAdminAuditAction({
		targetUserId: payload.targetUserId,
		targetType: "user",
		targetId: payload.targetUserId,
		action: "user_account_update",
		moderatorNote: `Updated user account (${changedFields.join(", ")}).`,
		metadata: { fields: changedFields },
	});
}

export async function fetchModerationAnalytics(): Promise<ModerationAnalytics> {
	const now = Date.now();
	const dayMs = 24 * 60 * 60 * 1000;
	const sevenDaysAgoIso = new Date(now - 7 * dayMs).toISOString();
	const fourteenDaysAgoIso = new Date(now - 14 * dayMs).toISOString();
	const thirtyDaysAgoIso = new Date(now - 30 * dayMs).toISOString();

	const [openRes, recentResolvedRes, appealsRes] = await Promise.all([
		supabase
			.from("reports")
			.select("id, reason, created_at")
			.eq("status", "open"),
		supabase
			.from("reports")
			.select("id, reason, status, created_at, resolved_at")
			.gte("created_at", thirtyDaysAgoIso),
		supabase.from("moderation_appeals").select("id, status"),
	]);

	if (openRes.error) throw openRes.error;
	if (recentResolvedRes.error) throw recentResolvedRes.error;
	if (appealsRes.error) throw appealsRes.error;

	const openRows = (openRes.data ?? []) as Array<{
		id: string;
		reason: string;
		created_at: string;
	}>;
	const recentRows = (recentResolvedRes.data ?? []) as Array<{
		id: string;
		reason: string;
		status: string;
		created_at: string;
		resolved_at: string | null;
	}>;
	const appealRows = (appealsRes.data ?? []) as Array<{
		id: string;
		status: string;
	}>;

	const openQueueAge = {
		under24h: 0,
		oneToThreeDays: 0,
		overThreeDays: 0,
	};

	const reportCategories = {
		spam: 0,
		harassment: 0,
		misinformation: 0,
		inappropriate: 0,
		other: 0,
	};

	for (const row of openRows) {
		const ageMs = Math.max(0, now - new Date(row.created_at).getTime());
		if (ageMs < dayMs) openQueueAge.under24h += 1;
		else if (ageMs <= 3 * dayMs) openQueueAge.oneToThreeDays += 1;
		else openQueueAge.overThreeDays += 1;
	}

	let reportsLast7d = 0;
	let reportsPrev7d = 0;
	const resolutionHours: number[] = [];

	for (const row of recentRows) {
		if (row.reason in reportCategories) {
			reportCategories[row.reason as keyof typeof reportCategories] += 1;
		} else {
			reportCategories.other += 1;
		}

		if (row.created_at >= sevenDaysAgoIso) {
			reportsLast7d += 1;
		} else if (row.created_at >= fourteenDaysAgoIso) {
			reportsPrev7d += 1;
		}

		if (
			(row.status === "resolved" || row.status === "dismissed") &&
			row.resolved_at
		) {
			const diffHours =
				(new Date(row.resolved_at).getTime() -
					new Date(row.created_at).getTime()) /
				(60 * 60 * 1000);
			if (Number.isFinite(diffHours) && diffHours >= 0) {
				resolutionHours.push(diffHours);
			}
		}
	}

	resolutionHours.sort((a, b) => a - b);
	const avgResolutionHours =
		resolutionHours.length > 0
			? Math.round(
					(resolutionHours.reduce((a, b) => a + b, 0) /
						resolutionHours.length) *
						10,
				) / 10
			: null;
	const medianResolutionHours =
		resolutionHours.length > 0
			? (() => {
					const mid = Math.floor(resolutionHours.length / 2);
					const val =
						resolutionHours.length % 2 !== 0
							? resolutionHours[mid]
							: (resolutionHours[mid - 1] +
									resolutionHours[mid]) /
								2;
					return Math.round(val * 10) / 10;
				})()
			: null;

	const appealOutcomes = {
		pending: 0,
		approved: 0,
		rejected: 0,
		overturnRatePercent: null as number | null,
	};

	for (const a of appealRows) {
		if (a.status === "pending") appealOutcomes.pending += 1;
		else if (a.status === "approved") appealOutcomes.approved += 1;
		else if (a.status === "rejected") appealOutcomes.rejected += 1;
	}

	const reviewedAppeals = appealOutcomes.approved + appealOutcomes.rejected;
	if (reviewedAppeals > 0) {
		appealOutcomes.overturnRatePercent = Math.round(
			(appealOutcomes.approved / reviewedAppeals) * 100,
		);
	}

	return {
		avgResolutionHours,
		medianResolutionHours,
		resolved30dCount: resolutionHours.length,
		reportsLast7d,
		reportsPrev7d,
		openQueueAge,
		reportCategories,
		appealOutcomes,
	};
}
