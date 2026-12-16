import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { GuildId } from "@/features/guilds/types";

import {
	addModerationCaseNote,
	bulkUpdateModerationCases,
	createModerationCase,
	fetchModerationCaseDetail,
	fetchModerationCases,
	fetchUserSafetySignals,
	fetchUserSafetyTimeline,
	type ModerationCasePriority,
	type ModerationCaseStatus,
	type ModerationCaseTargetType,
	updateModerationCase,
} from "../cases-api";

export function useModerationCases(
	params: {
		status?: ModerationCaseStatus | "active" | "all";
		priority?: ModerationCasePriority | "all";
		assignee?: "all" | "unassigned" | "mine";
		currentUserId?: string;
		search?: string;
	} = {},
) {
	return useQuery({
		queryKey: ["admin", "cases", params],
		queryFn: () => fetchModerationCases(params),
	});
}

export function useModerationCaseDetail(caseId: string | null) {
	return useQuery({
		queryKey: ["admin", "cases", "detail", caseId],
		queryFn: () => fetchModerationCaseDetail(caseId!),
		enabled: Boolean(caseId),
	});
}

export function useCreateModerationCase() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: {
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
		}) => createModerationCase(input),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "cases"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
		},
	});
}

export function useUpdateModerationCase() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (params: {
			caseId: string;
			status?: ModerationCaseStatus;
			priority?: ModerationCasePriority;
			assignedTo?: string | null;
			guild?: GuildId | null;
			subjectUserId?: string | null;
		}) => updateModerationCase(params),
		onSuccess: (_data, variables) => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "cases"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "cases", "detail", variables.caseId],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
		},
	});
}

export function useBulkUpdateModerationCases() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (params: {
			caseIds: string[];
			status?: ModerationCaseStatus;
			priority?: ModerationCasePriority;
			assignedTo?: string | null;
		}) => bulkUpdateModerationCases(params),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "cases"],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
		},
	});
}

export function useAddModerationCaseNote() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			caseId,
			body,
			guild,
			subjectUserId,
		}: {
			caseId: string;
			body: string;
			guild?: GuildId | null;
			subjectUserId?: string | null;
		}) => addModerationCaseNote(caseId, body, guild, subjectUserId),
		onSuccess: (_data, variables) => {
			void queryClient.invalidateQueries({
				queryKey: ["admin", "cases", "detail", variables.caseId],
			});
			void queryClient.invalidateQueries({
				queryKey: ["admin", "audit"],
			});
		},
	});
}

export function useUserSafetyTimeline(userId: string | null) {
	return useQuery({
		queryKey: ["admin", "safety-timeline", userId],
		queryFn: () => fetchUserSafetyTimeline(userId!),
		enabled: Boolean(userId),
	});
}

export function useUserSafetySignals(userId: string | null) {
	return useQuery({
		queryKey: ["admin", "safety-signals", userId],
		queryFn: () => fetchUserSafetySignals(userId!),
		enabled: Boolean(userId),
	});
}
