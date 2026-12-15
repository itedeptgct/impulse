import type { AccountType } from "@/features/auth/types";
import type { GuildId } from "@/features/guilds/types";

export type VoteType = 1 | -1 | 0;
export type PostVisibility = "public" | "house";
export type PostType = "post" | "dispatch";

export interface PostAuthor {
	id: string;
	username: string;
	display_name?: string | null;
	avatar_url?: string | null;
	email?: string;
	role?: string;
	account_type?: AccountType | null;
	guild?: GuildId | null;
	is_verified?: boolean | null;
	show_active_status?: boolean;
}

export interface PollOption {
	id: string;
	poll_id: string;
	label: string;
	position: number;
	created_by?: string | null;
	is_custom: boolean;
	votes_count: number;
	created_at?: string;
}

export interface PostPoll {
	id: string;
	post_id: string;
	allow_custom_choices: boolean;
	expires_at?: string | null;
	created_at: string;
	options: PollOption[];
	user_vote_option_id?: string | null;
	total_votes: number;
}

export interface CreatePollInput {
	options: string[];
	allow_custom_choices: boolean;
	expires_at?: string | null;
}

export interface Post {
	id: string;
	author_id: string;
	author: PostAuthor;
	title: string;
	content: string;
	visibility: PostVisibility;
	code_snippet?: string | null;
	code_language?: string | null;
	image_url?: string | null;
	image_urls?: string[];
	guild?: GuildId | null;
	tags: string[];
	upvotes_count: number;
	downvotes_count: number;
	comments_count: number;
	user_vote?: VoteType;
	is_edited?: boolean;
	post_type?: PostType;
	event_date?: string | null;
	event_location?: string | null;
	poll?: PostPoll | null;
	created_at: string;
	updated_at?: string;
}

export interface Comment {
	id: string;
	post_id: string;
	author_id: string;
	author: PostAuthor;
	content: string;
	image_url?: string | null;
	image_urls?: string[];
	parent_id?: string | null;
	reply_to_username?: string | null;
	upvotes_count?: number;
	downvotes_count?: number;
	user_vote?: VoteType;
	created_at: string;
	is_deleted?: boolean;
	updated_at?: string | null;
}

export type FeedSort = "hot" | "new" | "top";
export type FeedGuildFilter = "all" | "following" | GuildId;

export interface PaginatedPosts {
	items: Post[];
	hasMore: boolean;
	nextOffset: number | null;
}

export interface CreatePostInput {
	title: string;
	content: string;
	visibility?: PostVisibility;
	guild?: GuildId | null;
	code_snippet?: string | null;
	code_language?: string | null;
	image_url?: string | null;
	image_urls?: string[];
	tags?: string[];
	post_type?: PostType;
	event_date?: string | null;
	event_location?: string | null;
	send_push?: boolean;
	poll?: CreatePollInput | null;
}

export type UpdatePostInput = Partial<CreatePostInput>;
