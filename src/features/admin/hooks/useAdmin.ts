import type { AccountType, UserRole } from "@auth/types";
import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";

import type { GuildId } from "@/features/guilds/types";
import type {
	ModerationAppealStatus,
	ModerationAuditActionType,
	ReportTargetType,
} from "@/features/moderation/types";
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
	fetchPendingAppealsCount,
	fetchPlatformSettings,
	liftUserRestriction,
	rejectVerification,
	restrictUserAccount,
	reviewModerationAppeal,
	updateUserAccountType,
	updateUserRole,
	updateVerificationIntakeMode,
} from "../api";
import type {
	AdminPostSortBy,
	AdminPostVisibilityFilter,
	AdminUpdateUserPayload,
	AdminUserStatusFilter,
	VerificationAccountTypeFilter,
	VerificationFilter,
	VerificationIntakeMode,
} from "../types";

const ADMIN_PAGE_SIZE = 25;

export function useAdminStats() {
	return useQuery({
		queryKey: ["admin", "stats"],
		queryFn: fetchAdminStats,
		refetchInterval: 15000,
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
		],
		queryFn: () =>
			fetchAdminVerifications(
				filter,
				search,
				limit,
				offset,
				accountTypeFilter,
			),
		refetchInterval: 10000,
	});
}

export function useInfiniteAdminVerifications(
	filter: VerificationFilter = "all",
	search = "",
	accountTypeFilter: VerificationAccountTypeFilter = "all",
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
			),
		getNextPageParam: (lastPage, allPages) =>
			lastPage.length < pageSize ? undefined : allPages.length * pageSize,
		refetchInterval: 10000,
	});
}

export function useAdminUsers(
	search = "",
	roleFilter?: string,
	limit = 50,
	offset = 0,
	statusFilter: AdminUserStatusFilter = "all",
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
		],
		queryFn: () =>
			fetchAdminUsers(search, roleFilter, limit, offset, statusFilter),
	});
}

export function useInfiniteAdminUsers(
	search = "",
	roleFilter?: string,
	statusFilter: AdminUserStatusFilter = "all",
	pageSize = ADMIN_PAGE_SIZE,
) {
	return useInfiniteQuery({
		queryKey: [
			"admin",
			"users",
			"infinite",
			search,
			roleFilter ?? "all",
			statusFilter,
			pageSize,
		],
		initialPageParam: 0,
		queryFn: ({ pageParam }) =>
			fetchAdminUsers(
				search,
				roleFilter,
				pageSize,
				pageParam,
				statusFilter,
			),
		getNextPageParam: (lastPage, allPages) =>
			lastPage.length < pageSize ? undefined : allPages.length * pageSize,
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
			duration: "24h" | "7d";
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
				sortBy,
				limit: pageSize,
				offset: pageParam,
				callerRole,
				callerGuild,
			}),
		getNextPageParam: (lastPage, allPages) =>
			lastPage.length < pageSize ? undefined : allPages.length * pageSize,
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
		search?: string;
		pageSize?: number;
	} = {},
) {
	const { status = "all", search = "", pageSize = ADMIN_PAGE_SIZE } = params;

	return useInfiniteQuery({
		queryKey: ["admin", "appeals", "infinite", status, search, pageSize],
		initialPageParam: 0,
		queryFn: ({ pageParam }) =>
			fetchAdminAppeals({
				status,
				search,
				limit: pageSize,
				offset: pageParam,
			}),
		getNextPageParam: (lastPage, allPages) =>
			lastPage.length < pageSize ? undefined : allPages.length * pageSize,
		refetchInterval: 15000,
	});
}

export function usePendingAppealsCount(enabled = true) {
	return useQuery({
		queryKey: ["admin", "appeals", "pending-count"],
		queryFn: fetchPendingAppealsCount,
		enabled,
		refetchInterval: 15000,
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
		targetType?: ReportTargetType | "user" | "all";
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
		},
	});
}
