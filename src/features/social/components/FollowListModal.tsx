import { UserRoleBadge } from "@auth/components/UserRoleBadge";
import { useAuthStore } from "@auth/store";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import { UserCheck, UserPlus, Users } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { MobileSheet } from "@/components/ui";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

import { fetchFollowers, fetchFollowing } from "../api";
import { useSocialStore } from "../store";
import type { FollowListTab, SocialUserSummary } from "../types";
import { getExcludedUserIds } from "../utils";

export interface FollowListModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	userId: string;
	username: string;
	initialTab: FollowListTab;
	followersCount: number;
	followingCount: number;
	onFollowCountsChanged?: () => void;
}

export function FollowListModal({
	open,
	onOpenChange,
	userId,
	username,
	initialTab,
	followersCount,
	followingCount,
	onFollowCountsChanged,
}: FollowListModalProps) {
	const colors = useThemeColors();
	const currentUser = useAuthStore((s) => s.user);
	const currentUserId = currentUser?.id;
	const followingIds = useSocialStore((s) => s.followingIds);
	const blockedIds = useSocialStore((s) => s.blockedIds);
	const blockedByIds = useSocialStore((s) => s.blockedByIds);
	const follow = useSocialStore((s) => s.follow);
	const unfollow = useSocialStore((s) => s.unfollow);

	const [activeTab, setActiveTab] = useState<FollowListTab>(initialTab);
	const [followers, setFollowers] = useState<SocialUserSummary[]>([]);
	const [following, setFollowing] = useState<SocialUserSummary[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	const [pendingUserId, setPendingUserId] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;
		let cancelled = false;
		queueMicrotask(() => {
			if (!cancelled) {
				setActiveTab(initialTab);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [open, initialTab]);

	const loadList = useCallback(async () => {
		if (!userId) return;
		setIsLoading(true);
		try {
			const [followersRows, followingRows] = await Promise.all([
				fetchFollowers(userId, 100, 0),
				fetchFollowing(userId, 100, 0),
			]);
			setFollowers(followersRows);
			setFollowing(followingRows);
		} catch {
			toast.error("Failed to load connections.");
		} finally {
			setIsLoading(false);
		}
	}, [userId]);

	useEffect(() => {
		if (!open || !userId) return;
		let cancelled = false;
		queueMicrotask(() => {
			if (!cancelled) {
				void loadList();
			}
		});
		return () => {
			cancelled = true;
		};
	}, [open, userId, loadList]);

	const excludedIds = useMemo(
		() => getExcludedUserIds(blockedIds, blockedByIds),
		[blockedIds, blockedByIds],
	);

	const followingSet = useMemo(() => new Set(followingIds), [followingIds]);

	const visibleItems = useMemo(() => {
		const raw = activeTab === "followers" ? followers : following;
		return raw.filter((item) => !excludedIds.has(item.id));
	}, [activeTab, followers, following, excludedIds]);

	const handleToggleFollow = async (target: SocialUserSummary) => {
		if (!currentUserId || pendingUserId === target.id) return;
		setPendingUserId(target.id);
		const currentlyFollowing = followingSet.has(target.id);
		try {
			if (currentlyFollowing) {
				await unfollow(currentUserId, target.id);
			} else {
				await follow(currentUserId, target.id);
			}
			onFollowCountsChanged?.();
		} catch {
			toast.error(
				currentlyFollowing
					? "Failed to unfollow user."
					: "Failed to follow user.",
			);
		} finally {
			setPendingUserId(null);
		}
	};

	const handleNavigateToProfile = (targetUsername: string) => {
		if (!targetUsername) return;
		onOpenChange(false);
		if (currentUserId) {
			router.push(`/u/${targetUsername}` as any);
		}
	};

	return (
		<MobileSheet
			open={open}
			onOpenChange={onOpenChange}
			size="half"
			title={`@${username.toUpperCase()} // NETWORK`}>
			<View className="border-b-2 border-border bg-surface px-4 py-2.5">
				<View className="flex-row border-2 border-border bg-card">
					<Pressable
						accessibilityRole="tab"
						accessibilityState={{
							selected: activeTab === "followers",
						}}
						onPress={() => setActiveTab("followers")}
						className={`min-h-10 flex-1 cursor-pointer flex-row items-center justify-center gap-1.5 border-r-2 border-border px-3 py-2 ${
							activeTab === "followers"
								? "bg-primary"
								: "bg-transparent hover:bg-secondary"
						}`}>
						<Text
							className={`font-bold text-xs tracking-wider uppercase ${
								activeTab === "followers"
									? "text-primary-foreground"
									: "text-foreground"
							}`}>
							FOLLOWERS ({followersCount})
						</Text>
					</Pressable>

					<Pressable
						accessibilityRole="tab"
						accessibilityState={{
							selected: activeTab === "following",
						}}
						onPress={() => setActiveTab("following")}
						className={`min-h-10 flex-1 cursor-pointer flex-row items-center justify-center gap-1.5 px-3 py-2 ${
							activeTab === "following"
								? "bg-primary"
								: "bg-transparent hover:bg-secondary"
						}`}>
						<Text
							className={`font-bold text-xs tracking-wider uppercase ${
								activeTab === "following"
									? "text-primary-foreground"
									: "text-foreground"
							}`}>
							FOLLOWING ({followingCount})
						</Text>
					</Pressable>
				</View>
			</View>

			<MobileSheet.Body contentContainerStyle={{ paddingBottom: 24 }}>
				{isLoading ? (
					<View className="items-center justify-center py-12">
						<ActivityIndicator
							color={colors.foreground}
							size="small"
						/>
						<Text className="mt-2 font-mono text-xs text-muted-foreground uppercase">
							LOADING CONNECTIONS...
						</Text>
					</View>
				) : visibleItems.length === 0 ? (
					<View className="items-center justify-center px-6 py-12">
						<Users
							size={26}
							color={colors.mutedForeground}
							strokeWidth={2}
						/>
						<Text className="mt-3 font-ndot-caps text-base text-foreground uppercase">
							{activeTab === "followers"
								? "NO FOLLOWERS YET"
								: "NOT FOLLOWING ANYONE"}
						</Text>
						<Text className="mt-1 text-center font-mono text-xs text-muted-foreground">
							{activeTab === "followers"
								? "When users follow this account, they will appear here."
								: "Accounts followed by this user will appear here."}
						</Text>
					</View>
				) : (
					<View className="divide-y border-b border-border/30">
						{visibleItems.map((person) => {
							const label =
								person.display_name ||
								person.username ||
								"Member";
							const initials = label.slice(0, 2).toUpperCase();
							const isSelf = person.id === currentUserId;
							const isFollowingPerson = followingSet.has(
								person.id,
							);
							const isUpdating = pendingUserId === person.id;

							return (
								<View
									key={person.id}
									className="flex-row items-center justify-between gap-3 border-b border-border/30 px-4 py-3">
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={`View ${label}'s profile`}
										onPress={() =>
											handleNavigateToProfile(
												person.username,
											)
										}
										className="min-w-0 flex-1 cursor-pointer flex-row items-center gap-3 active:opacity-80">
										{person.avatar_url?.startsWith(
											"http",
										) ? (
											<ExpoImage
												source={{
													uri: person.avatar_url,
												}}
												style={{
													width: 40,
													height: 40,
													borderWidth: 2,
													borderColor: colors.border,
												}}
												contentFit="cover"
											/>
										) : (
											<View className="size-10 items-center justify-center border-2 border-border bg-card">
												<Text className="font-display text-sm text-foreground uppercase">
													{initials}
												</Text>
											</View>
										)}

										<View className="min-w-0 flex-1">
											<View className="flex-row items-center gap-1.5">
												<Text
													numberOfLines={1}
													className="shrink font-bold text-sm text-foreground">
													{label}
												</Text>
												<UserRoleBadge
													role={person.role}
													accountType={
														person.account_type
													}
													guild={
														person.role ===
														"house_mod"
															? person.guild
															: undefined
													}
													size="sm"
												/>
											</View>
											<Text
												numberOfLines={1}
												className="font-mono text-xs text-muted-foreground">
												@{person.username}
											</Text>
										</View>
									</Pressable>

									{currentUserId && !isSelf ? (
										<Pressable
											accessibilityRole="button"
											accessibilityLabel={
												isFollowingPerson
													? `Unfollow ${label}`
													: `Follow ${label}`
											}
											disabled={isUpdating}
											onPress={() =>
												void handleToggleFollow(person)
											}
											className={`min-h-8 shrink-0 cursor-pointer flex-row items-center gap-1 border-2 border-border px-2.5 py-1 active:opacity-85 ${
												isFollowingPerson
													? "bg-card"
													: "bg-neo-green"
											}`}>
											{isUpdating ? (
												<ActivityIndicator
													size="small"
													color={
														isFollowingPerson
															? colors.foreground
															: colors.inkOnAccent
													}
												/>
											) : isFollowingPerson ? (
												<>
													<UserCheck
														size={12}
														color={
															colors.foreground
														}
														strokeWidth={2.4}
													/>
													<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
														FOLLOWING
													</Text>
												</>
											) : (
												<>
													<UserPlus
														size={12}
														color={
															colors.inkOnAccent
														}
														strokeWidth={2.4}
													/>
													<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
														FOLLOW
													</Text>
												</>
											)}
										</Pressable>
									) : null}
								</View>
							);
						})}
					</View>
				)}
			</MobileSheet.Body>
		</MobileSheet>
	);
}
