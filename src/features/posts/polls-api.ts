import { supabase } from "@lib/supabase";

import type { CreatePollInput, PollOption, PostPoll } from "./types";

export const MAX_POLL_OPTIONS = 10;
export const MAX_TOTAL_POLL_OPTIONS = 20;
export const MAX_POLL_OPTION_LENGTH = 80;

function isMissingPollTableError(error: {
	code?: string;
	message?: string;
}): boolean {
	return (
		error.code === "42P01" ||
		error.code === "PGRST205" ||
		Boolean(error.message?.includes("post_polls")) ||
		Boolean(error.message?.includes("post_poll_options")) ||
		Boolean(error.message?.includes("post_poll_votes"))
	);
}

export function normalizePollOptionsInput(options: string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const raw of options) {
		const trimmed = raw.trim().slice(0, MAX_POLL_OPTION_LENGTH);
		if (!trimmed) continue;
		const key = trimmed.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(trimmed);
		if (result.length >= MAX_POLL_OPTIONS) break;
	}
	return result;
}

function hydratePollRow(row: any, userVoteOptionId?: string | null): PostPoll {
	const rawOptions: any[] = Array.isArray(row.post_poll_options)
		? row.post_poll_options
		: Array.isArray(row.options)
			? row.options
			: [];

	const options: PollOption[] = rawOptions
		.map((opt) => ({
			id: String(opt.id),
			poll_id: String(opt.poll_id || row.id),
			label: String(opt.label || ""),
			position: typeof opt.position === "number" ? opt.position : 0,
			created_by: opt.created_by ?? null,
			is_custom: Boolean(opt.is_custom),
			votes_count:
				typeof opt.votes_count === "number" ? opt.votes_count : 0,
			created_at: opt.created_at,
		}))
		.sort((a, b) => {
			if (a.position !== b.position) return a.position - b.position;
			const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
			const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
			return timeA - timeB;
		});

	const totalVotes = options.reduce((sum, opt) => sum + opt.votes_count, 0);

	return {
		id: String(row.id),
		post_id: String(row.post_id),
		allow_custom_choices: Boolean(row.allow_custom_choices),
		expires_at: row.expires_at ?? null,
		created_at: String(row.created_at || new Date().toISOString()),
		options,
		user_vote_option_id: userVoteOptionId ?? null,
		total_votes: totalVotes,
	};
}

export async function fetchPollsForPosts(
	postIds: string[],
	userId?: string,
): Promise<Record<string, PostPoll>> {
	const uniquePostIds = Array.from(new Set(postIds.filter(Boolean)));
	if (uniquePostIds.length === 0) return {};

	try {
		const { data, error } = await supabase
			.from("post_polls")
			.select(
				"id, post_id, allow_custom_choices, expires_at, created_at, post_poll_options(id, poll_id, label, position, created_by, is_custom, votes_count, created_at)",
			)
			.in("post_id", uniquePostIds);

		if (error) {
			if (isMissingPollTableError(error)) return {};
			return {};
		}

		if (!data || data.length === 0) return {};

		const pollIds = data.map((p: any) => p.id).filter(Boolean);
		const userVotesByPollId: Record<string, string> = {};

		if (userId && pollIds.length > 0) {
			const { data: voteRows, error: voteErr } = await supabase
				.from("post_poll_votes")
				.select("poll_id, option_id")
				.eq("user_id", userId)
				.in("poll_id", pollIds);

			if (!voteErr && Array.isArray(voteRows)) {
				for (const row of voteRows) {
					if (row.poll_id && row.option_id) {
						userVotesByPollId[row.poll_id] = row.option_id;
					}
				}
			}
		}

		const byPostId: Record<string, PostPoll> = {};
		for (const row of data as any[]) {
			if (!row?.post_id) continue;
			byPostId[row.post_id] = hydratePollRow(
				row,
				userVotesByPollId[row.id] ?? null,
			);
		}
		return byPostId;
	} catch {
		return {};
	}
}

export async function fetchPollById(
	pollId: string,
	userId?: string,
): Promise<PostPoll | null> {
	const { data, error } = await supabase
		.from("post_polls")
		.select(
			"id, post_id, allow_custom_choices, expires_at, created_at, post_poll_options(id, poll_id, label, position, created_by, is_custom, votes_count, created_at)",
		)
		.eq("id", pollId)
		.maybeSingle();

	if (error) throw error;
	if (!data) return null;

	let userVoteOptionId: string | null = null;
	if (userId) {
		const { data: voteRow } = await supabase
			.from("post_poll_votes")
			.select("option_id")
			.eq("poll_id", pollId)
			.eq("user_id", userId)
			.maybeSingle();
		userVoteOptionId = voteRow?.option_id ?? null;
	}

	return hydratePollRow(data, userVoteOptionId);
}

export async function createPollForPost(
	postId: string,
	authorId: string,
	input: CreatePollInput,
): Promise<PostPoll> {
	const normalizedOptions = normalizePollOptionsInput(input.options);
	if (normalizedOptions.length < 2) {
		throw new Error("A poll requires at least 2 unique choices.");
	}

	const { data: pollRow, error: pollError } = await supabase
		.from("post_polls")
		.insert({
			post_id: postId,
			allow_custom_choices: Boolean(input.allow_custom_choices),
			expires_at: input.expires_at ?? null,
		})
		.select("id, post_id, allow_custom_choices, expires_at, created_at")
		.single();

	if (pollError) throw pollError;

	const optionRows = normalizedOptions.map((label, index) => ({
		poll_id: pollRow.id,
		label,
		position: index,
		created_by: authorId,
		is_custom: false,
	}));

	const { data: insertedOptions, error: optionsError } = await supabase
		.from("post_poll_options")
		.insert(optionRows)
		.select(
			"id, poll_id, label, position, created_by, is_custom, votes_count, created_at",
		);

	if (optionsError) throw optionsError;

	return hydratePollRow(
		{ ...pollRow, post_poll_options: insertedOptions ?? [] },
		null,
	);
}

export async function voteOnPoll(
	pollId: string,
	optionId: string,
	userId: string,
): Promise<PostPoll> {
	const { data: existingVote, error: selectError } = await supabase
		.from("post_poll_votes")
		.select("option_id")
		.eq("poll_id", pollId)
		.eq("user_id", userId)
		.maybeSingle();

	if (selectError) throw selectError;

	if (existingVote?.option_id === optionId) {
		const { error: deleteError } = await supabase
			.from("post_poll_votes")
			.delete()
			.eq("poll_id", pollId)
			.eq("user_id", userId);
		if (deleteError) throw deleteError;
	} else {
		const { error: upsertError } = await supabase
			.from("post_poll_votes")
			.upsert(
				{
					poll_id: pollId,
					option_id: optionId,
					user_id: userId,
				},
				{ onConflict: "poll_id,user_id" },
			);
		if (upsertError) throw upsertError;
	}

	const refreshed = await fetchPollById(pollId, userId);
	if (!refreshed) {
		throw new Error("Poll no longer exists.");
	}
	return refreshed;
}

export async function addCustomPollOption(
	pollId: string,
	label: string,
	userId: string,
): Promise<PostPoll> {
	const trimmed = label.trim().slice(0, MAX_POLL_OPTION_LENGTH);
	if (!trimmed) {
		throw new Error("Choice cannot be empty.");
	}

	const currentPoll = await fetchPollById(pollId, userId);
	if (!currentPoll) {
		throw new Error("Poll not found.");
	}
	if (!currentPoll.allow_custom_choices) {
		throw new Error("Custom choices are disabled for this poll.");
	}
	if (currentPoll.options.length >= MAX_TOTAL_POLL_OPTIONS) {
		throw new Error(
			`Poll has reached the maximum of ${MAX_TOTAL_POLL_OPTIONS} choices.`,
		);
	}
	if (
		currentPoll.options.some(
			(opt) => opt.label.trim().toLowerCase() === trimmed.toLowerCase(),
		)
	) {
		throw new Error("That choice already exists in this poll.");
	}

	const nextPosition =
		currentPoll.options.reduce(
			(maxPos, opt) => Math.max(maxPos, opt.position),
			-1,
		) + 1;

	const { data: insertedOption, error: insertError } = await supabase
		.from("post_poll_options")
		.insert({
			poll_id: pollId,
			label: trimmed,
			position: nextPosition,
			created_by: userId,
			is_custom: true,
		})
		.select("id")
		.single();

	if (insertError) {
		if (insertError.code === "23505") {
			throw new Error("That choice already exists in this poll.");
		}
		throw insertError;
	}

	if (!currentPoll.user_vote_option_id && insertedOption?.id) {
		await supabase.from("post_poll_votes").upsert(
			{
				poll_id: pollId,
				option_id: insertedOption.id,
				user_id: userId,
			},
			{ onConflict: "poll_id,user_id" },
		);
	}

	const refreshed = await fetchPollById(pollId, userId);
	if (!refreshed) {
		throw new Error("Poll no longer exists.");
	}
	return refreshed;
}
