import { useAuthStore } from "@auth/store";
import { Image as ExpoImage } from "expo-image";
import { Ban, ShieldCheck } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { MobileSheet } from "@/components/ui";
import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

import { fetchBlockedUsers } from "../api";
import { useSocialStore } from "../store";
import type { SocialUserSummary } from "../types";

export interface BlockedUsersModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function BlockedUsersModal({
	open,
	onOpenChange,
}: BlockedUsersModalProps) {
	const colors = useThemeColors();
	const userId = useAuthStore((s) => s.user?.id);
	const unblock = useSocialStore((s) => s.unblock);

	const [blockedUsers, setBlockedUsers] = useState<SocialUserSummary[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	const [pendingUnblockId, setPendingUnblockId] = useState<string | null>(
		null,
	);

	const loadBlocked = useCallback(async () => {
		if (!userId) return;
		setIsLoading(true);
		try {
			const rows = await fetchBlockedUsers(userId);
			setBlockedUsers(rows);
		} catch {
			toast.error("Failed to load blocked accounts.");
		} finally {
			setIsLoading(false);
		}
	}, [userId]);

	useEffect(() => {
		if (!open || !userId) return;
		let cancelled = false;
		queueMicrotask(() => {
			if (!cancelled) {
				void loadBlocked();
			}
		});
		return () => {
			cancelled = true;
		};
	}, [open, userId, loadBlocked]);

	const handleUnblock = async (target: SocialUserSummary) => {
		if (!userId || pendingUnblockId === target.id) return;
		setPendingUnblockId(target.id);
		try {
			await unblock(userId, target.id);
			setBlockedUsers((prev) => prev.filter((u) => u.id !== target.id));
			toast.success(
				`Unblocked @${target.username || "user"}.`,
				"UNBLOCKED",
			);
		} catch {
			toast.error("Failed to unblock user. Please try again.");
		} finally {
			setPendingUnblockId(null);
		}
	};

	return (
		<MobileSheet
			open={open}
			onOpenChange={onOpenChange}
			size="half"
			title="BLOCKED ACCOUNTS // PRIVACY">
			<MobileSheet.Body contentContainerStyle={{ paddingBottom: 24 }}>
				{isLoading ? (
					<View className="items-center justify-center py-12">
						<ActivityIndicator
							color={colors.foreground}
							size="small"
						/>
						<Text className="mt-2 font-mono text-xs text-muted-foreground uppercase">
							LOADING BLOCKED LIST...
						</Text>
					</View>
				) : blockedUsers.length === 0 ? (
					<View className="items-center justify-center px-6 py-12">
						<ShieldCheck
							size={26}
							color={colors.mutedForeground}
							strokeWidth={2}
						/>
						<Text className="mt-3 font-ndot-caps text-base text-foreground uppercase">
							NO BLOCKED ACCOUNTS
						</Text>
						<Text className="mt-1 text-center font-mono text-xs text-muted-foreground">
							Blocked users cannot send you direct messages,
							follow you, or appear in your feed.
						</Text>
					</View>
				) : (
					<View>
						{blockedUsers.map((person) => {
							const label =
								person.display_name ||
								person.username ||
								"Member";
							const initials = label.slice(0, 2).toUpperCase();
							const isUnblocking = pendingUnblockId === person.id;

							return (
								<View
									key={person.id}
									className="flex-row items-center justify-between gap-3 border-b border-border/30 px-4 py-3">
									<View className="min-w-0 flex-1 flex-row items-center gap-3">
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
											<Text
												numberOfLines={1}
												className="font-bold text-sm text-foreground">
												{label}
											</Text>
											<Text
												numberOfLines={1}
												className="font-mono text-xs text-muted-foreground">
												@{person.username}
											</Text>
										</View>
									</View>

									<Pressable
										accessibilityRole="button"
										accessibilityLabel={`Unblock ${label}`}
										disabled={isUnblocking}
										onPress={() =>
											void handleUnblock(person)
										}
										className="min-h-8 shrink-0 cursor-pointer flex-row items-center gap-1 border-2 border-border bg-card px-2.5 py-1 hover:bg-secondary active:opacity-85">
										{isUnblocking ? (
											<ActivityIndicator
												size="small"
												color={colors.foreground}
											/>
										) : (
											<>
												<Ban
													size={12}
													color={colors.foreground}
													strokeWidth={2.3}
												/>
												<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
													UNBLOCK
												</Text>
											</>
										)}
									</Pressable>
								</View>
							);
						})}
					</View>
				)}
			</MobileSheet.Body>
		</MobileSheet>
	);
}
