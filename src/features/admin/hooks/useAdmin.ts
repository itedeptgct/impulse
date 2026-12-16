import type { AccountType, UserRole } from "@auth/types";
import {
	keepPreviousData,
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";

import type { GuildId } from "@/features/guilds/types";
import type {
	ModerationAppealStatus,
	ModerationAuditActionType,
	ModerationAuditTargetType,
} from "@/features/moderation/types";
import type { RestrictionDuration } from "@/features/moderation/utils/restrictions";
import { deletePost } from "@/features/posts/api";

import {
	adminBulkDeleteUsers,
	adminDeleteUser,
	adminUpdateUserAccount,
	approveVerification,
	bulkApproveVerifications,
	bulkDeleteAdminPosts,
	bulkRejectVerifications,
	fetchAdminAppeals,
	fetchAdminAuditLog,
	fetchAdminPosts,
	fetchAdminPostsPage,
	fetchAdminStats,
	fetchAdminUsers,
	fetchAdminVerifications,
	fetchModerationAnalytics,
	fetchPendingAppealsCount,
	fetchPlatformSettings,
	liftUserRestriction,
	rejectVerification,
	requestUserReverification,
	restrictUserAccount,
	reviewModerationAppeal,
	updateUserAccountType,
	updateUserGuild,
	updateUserRole,
	updateVerificationIntakeMode,
} from "../api";
import type {
	AdminAppealsSortBy,
	AdminPostContentFilter,
	AdminPostDateRangeFilter,
	AdminPostSortBy,
	AdminPostTypeFilter,
	AdminPostVisibilityFilter,
	AdminUpdateUserPayload,
	AdminUserAccountTypeFilter,
	AdminUserGuildFilter,
	AdminUserSortBy,
	AdminUserStatusFilter,
	AdminUserVerificationFilter,
	VerificationAccountTypeFilter,
	VerificationFilter,
	VerificationHouseFilter,
	VerificationIntakeMode,
	VerificationSortBy,
} from "../types";

const ADMIN_PAGE_SIZE = 24;
const ADMIN_USERS_PAGE_SIZE = 24;

export function useModerationAnalytics(enabled = true) {
	return useQuery({
		queryKey: ["admin", "analytics"],
		queryFn: fetchModerationAnalytics,
		enabled,
		refetchInterval: 60_000,
		refetchIntervalInBackground: false,
	});
}

export function useAdminStats(enabled = true) {
	return useQuery({
		queryKey: ["admin", "stats"],
		queryFn: fetchAdminStats,
		enabled,
		refetchInterval: 60_000,
		refetchIntervalInBackground: false,
	});
}

export function usePlatformSettings(enabled = true) {
	return useQuery({
		queryKey: ["admin", "platform-settings"],
		queryFn: fetchPlatformSettings,
		enabled,
	});
}

export function useUpdateVerificationIntakeMode() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			mode,
			autoRejectReason,
		}: {
			mode: VerificationIntakeMode;
			autoRejectReason?: string;
		}) => updateVerificationIntakeMode(mode, autoRejectReason),
		onSuccess: (updated) => {
			queryClient.setQueryData(["admin", "platform-settings"], updated);
			void queryClient.invalidateQueries({
				queryKey: ["admin", "platform-settings"],
			});
		},
	});
}

export function useAdminVerifications(
	filter: VerificationFilter = "all",
	search = "",
	limit = 50,
	offset = 0,
	accountTypeFilter: VerificationAccountTypeFilter = "all",
	houseFilter: VerificationHouseFilter = "all",
	sortBy: VerificationSortBy = "newest",
) {
	return useQuery({
		queryKey: [
			"admin",
			"verifications",
			filter,
			search,
			limit,
			offset,
			accountTypeFilter,
			houseFilter,
			sortBy,
		],
		queryFn: () =>
			fetchAdminVerifications(
				filter,
				search,
				limit,
				offset,
				accountTypeFilter,
				houseFilter,
				sortBy,
			),
		refetchInterval: 60_000,
		refetchIntervalInBackground: false,
	});
}

export function useInfiniteAdminVerifications(
	filter: VerificationFilter = "all",
	search = "",
	accountTypeFilter: VerificationAccountTypeFilter = "all",
	houseFilter: VerificationHouseFilter = "all",
	sortBy: VerificationSortBy = "newest",
	pageSize = ADMIN_PAGE_SIZE,
) {
	return useInfiniteQuery({
		queryKey: [
			"admin",
			"verifications",
			"infinite",
			filter,
			search,
			accountTypeFilter,
			houseFilter,
			sortBy,
			pageSize,
		],
		initialPageParam: 0,
		queryFn: ({ pageParam }) =>
			fetchAdminVerifications(
				filter,
				search,
				pageSize,
				pageParam,
				accountTypeFilter,
				houseFilter,
				sortBy,
			),
		getNextPageParam: (lastPage, allPages) =>
			lastPage.length < pageSize ? undefined : allPages.length * pageSize,
		placeholderData: keepPreviousData,
		refetchInterval: 60_000,
		refetchIntervalInBackground: false,
	});
}

export function useAdminUsers(
	search = "",
	roleFilter = "all",
	limit = 50,
	offset = 0,
	statusFilter: AdminUserStatusFilter = "all",
	verificationFilter: AdminUserVerificationFilter = "all",
	guildFilter: AdminUserGuildFilter = "all",
	accountTypeFilter: AdminUserAccountTypeFilter = "all",
	sortBy: AdminUserSortBy = "newest",
) {
	return useQuery({
		queryKey: [
			"admin",
			"users",
			search,
			roleFilter,
			limit,
			offset,
			statusFilter,
			verificationFilter,
			guildFilter,
			accountTypeFilter,
			sortBy,
		],
		queryFn: () =>
			fetchAdminUsers({
				search,
				roleFilter,
				limit,
				offset,
				statusFilter,
				verificationFilter,
				guildFilter,
				accountTypeFilter,
				sortBy,
			}),
	});
}

export function useInfiniteAdminUsers(
	params: {
		search?: string;
		roleFilter?: string;
		statusFilter?: AdminUserStatusFilter;
		verificationFilter?: AdminUserVerificationFilter;
		guildFilter?: AdminUserGuildFilter;
		accountTypeFilter?: AdminUserAccountTypeFilter;
		sortBy?: AdminUserSortBy;
		pageSize?: number;
	} = {},
) {
	const {
		search = "",
		roleFilter = "all",
		statusFilter = "all",
		verificationFilter = "all",
		guildFilter = "all",
		accountTypeFilter = "all",
		sortBy = "newest",
		pageSize = ADMIN_USERS_PAGE_SIZE,
	} = params;

	return useInfiniteQuery({
		queryKey: [
			"admin",
			"users",
			"infinite",
			search,
			roleFilter ?? "all",
			statusFilter,
			verificationFilter,
			guildFilter,
			accountTypeFilter,
			sortBy,
			pageSize,
		],
		initialPageParam: 0,
		queryFn: ({ pageParam }) =>
			fetchAdminUsers({
				search,
				roleFilter,
				limit: pageSize,
				offset: pageParam,
				statusFilter,
				verificationFilter,
				guildFilter,
				accountTypeFilter,
				sortBy,
			}),
		getNextPageParam: (lastPage, allPages) => {
			const loadedCount = allPages.reduce(
				(sum, page) => sum + page.items.length,
				0,
			);
			if (
				lastPage.items.length === 0 ||
				loadedCount >= lastPage.totalCount
			) {
				return undefined;
			}
			return loadedCount;
		},
		placeholderData: keepPreviousData,
	});
}

export function useApproveVerification() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			verificationId,
			adminId,
		}: {
			verificationId: string;
			adminId: string;
		}) => approveVerification(verificationId, adminId),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "verifications"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
		},
	});
}

export function useRejectVerification() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			verificationId,
			adminId,
			reason,
		}: {
			verificationId: string;
			adminId: string;
			reason: string;
		}) => rejectVerification(verificationId, adminId, reason),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "verifications"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
		},
	});
}

export function useBulkApproveVerifications() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			verificationIds,
			adminId,
		}: {
			verificationIds: string[];
			adminId: string;
		}) => bulkApproveVerifications(verificationIds, adminId),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "verifications"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
		},
	});
}

export function useBulkRejectVerifications() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (params: {
			verificationIds: string[];
			userIds: string[];
			adminId: string;
			reason: string;
			deleteAccounts?: boolean;
		}) => bulkRejectVerifications(params),
		onSettled: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "verifications"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
		},
	});
}

export function useUpdateUserRole() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ userId, role }: { userId: string; role: UserRole }) =>
			updateUserRole(userId, role),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
		},
	});
}

export function useUpdateUserGuild() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			userId,
			guild,
		}: {
			userId: string;
			guild: GuildId | null;
		}) => updateUserGuild(userId, guild),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "verifications"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "posts"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["posts"],
			});
		},
	});
}

export function useUpdateUserAccountType() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			userId,
			accountType,
		}: {
			userId: string;
			accountType: AccountType;
		}) => updateUserAccountType(userId, accountType),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "posts"],
			});
		},
	});
}

export function useRestrictUser() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (params: {
			targetUserId: string;
			duration: RestrictionDuration;
			reason: string;
			guild?: GuildId | null;
		}) => restrictUserAccount(params),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["notifications"],
			});
		},
	});
}

export function useLiftUserRestriction() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (params: {
			targetUserId: string;
			note?: string;
			guild?: GuildId | null;
		}) => liftUserRestriction(params),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["notifications"],
			});
		},
	});
}

export function useAdminPosts(
	search = "",
	visibilityFilter: AdminPostVisibilityFilter = "all",
) {
	return useQuery({
		queryKey: ["admin", "posts", search, visibilityFilter],
		queryFn: () => fetchAdminPosts(search, visibilityFilter),
	});
}

export function useInfiniteAdminPosts(
	params: {
		search?: string;
		visibilityFilter?: AdminPostVisibilityFilter;
		houseFilter?: GuildId | "all";
		postTypeFilter?: AdminPostTypeFilter;
		contentFilter?: AdminPostContentFilter;
		dateRangeFilter?: AdminPostDateRangeFilter;
		sortBy?: AdminPostSortBy;
		callerRole?: string | null;
		callerGuild?: GuildId | null;
		pageSize?: number;
	} = {},
) {
	const {
		search = "",
		visibilityFilter = "all",
		houseFilter = "all",
		postTypeFilter = "all",
		contentFilter = "all",
		dateRangeFilter = "all",
		sortBy = "newest",
		callerRole = null,
		callerGuild = null,
		pageSize = ADMIN_PAGE_SIZE,
	} = params;

	return useInfiniteQuery({
		queryKey: [
			"admin",
			"posts",
			"infinite",
			search,
			visibilityFilter,
			houseFilter,
			postTypeFilter,
			contentFilter,
			dateRangeFilter,
			sortBy,
			callerRole,
			callerGuild,
			pageSize,
		],
		initialPageParam: 0,
		queryFn: ({ pageParam }) =>
			fetchAdminPostsPage({
				search,
				visibilityFilter,
				houseFilter,
				postTypeFilter,
				contentFilter,
				dateRangeFilter,
				sortBy,
				limit: pageSize,
				offset: pageParam,
				callerRole,
				callerGuild,
			}),
		getNextPageParam: (lastPage, allPages) =>
			lastPage.length < pageSize ? undefined : allPages.length * pageSize,
		placeholderData: keepPreviousData,
	});
}

export function useDeleteAdminPost() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (postId: string) => deletePost(postId),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "posts"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["posts"],
			});
		},
	});
}

export function useBulkDeleteAdminPosts() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			posts,
			moderatorNote,
		}: {
			posts: Array<{
				id: string;
				author_id: string;
				guild?: GuildId | null;
			}>;
			moderatorNote?: string;
		}) => bulkDeleteAdminPosts(posts, moderatorNote),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "posts"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["posts"],
			});
		},
	});
}

export function useInfiniteAdminAppeals(
	params: {
		status?: ModerationAppealStatus | "all";
		actionFilter?: ModerationAuditActionType | "all";
		sortBy?: AdminAppealsSortBy;
		search?: string;
		pageSize?: number;
	} = {},
) {
	const {
		status = "all",
		actionFilter = "all",
		sortBy = "newest",
		search = "",
		pageSize = ADMIN_PAGE_SIZE,
	} = params;

	return useInfiniteQuery({
		queryKey: [
			"admin",
			"appeals",
			"infinite",
			status,
			actionFilter,
			sortBy,
			search,
			pageSize,
		],
		initialPageParam: 0,
		queryFn: ({ pageParam }) =>
			fetchAdminAppeals({
				status,
				actionFilter,
				sortBy,
				search,
				limit: pageSize,
				offset: pageParam,
			}),
		getNextPageParam: (lastPage, allPages) =>
			lastPage.length < pageSize ? undefined : allPages.length * pageSize,
		placeholderData: keepPreviousData,
		refetchInterval: 60_000,
		refetchIntervalInBackground: false,
	});
}

export function usePendingAppealsCount(enabled = true) {
	return useQuery({
		queryKey: ["admin", "appeals", "pending-count"],
		queryFn: fetchPendingAppealsCount,
		enabled,
		refetchInterval: 60_000,
		refetchIntervalInBackground: false,
	});
}

export function useReviewModerationAppeal() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (params: {
			appealId: string;
			decision: "approved" | "rejected";
			reviewNote?: string;
		}) => reviewModerationAppeal(params),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "appeals"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["moderation", "appeals"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["notifications"],
			});
		},
	});
}

export function useInfiniteAdminAuditLog(
	params: {
		action?: ModerationAuditActionType | "all";
		targetType?: ModerationAuditTargetType | "all";
		search?: string;
		pageSize?: number;
	} = {},
) {
	const {
		action = "all",
		targetType = "all",
		search = "",
		pageSize = ADMIN_PAGE_SIZE,
	} = params;

	return useInfiniteQuery({
		queryKey: [
			"admin",
			"audit",
			"infinite",
			action,
			targetType,
			search,
			pageSize,
		],
		initialPageParam: 0,
		queryFn: ({ pageParam }) =>
			fetchAdminAuditLog({
				action,
				targetType,
				search,
				limit: pageSize,
				offset: pageParam,
			}),
		getNextPageParam: (lastPage, allPages) =>
			lastPage.length < pageSize ? undefined : allPages.length * pageSize,
		placeholderData: keepPreviousData,
	});
}

export function useAdminDeleteUser() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (
			input: string | { targetUserId: string; onlyUnverified?: boolean },
		) => {
			if (typeof input === "string") {
				return adminDeleteUser(input);
			}
			return adminDeleteUser(input.targetUserId, {
				onlyUnverified: input.onlyUnverified,
			});
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "verifications"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
		},
	});
}

export function useAdminBulkDeleteUsers() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			targetUserIds,
			onlyUnverified = false,
		}: {
			targetUserIds: string[];
			onlyUnverified?: boolean;
		}) => adminBulkDeleteUsers(targetUserIds, onlyUnverified),
		onSettled: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "verifications"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "posts"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
		},
	});
}

export function useAdminUpdateUserAccount() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (payload: AdminUpdateUserPayload) =>
			adminUpdateUserAccount(payload),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "verifications"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
		},
	});
}

export function useRequestUserReverification() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			targetUserId,
			reason,
		}: {
			targetUserId: string;
			reason?: string;
		}) => requestUserReverification(targetUserId, reason),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "verifications"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "users"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "stats"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "safety-timeline"],
			});
		},
	});
}
