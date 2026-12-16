import { useAuthStore } from "@auth/store";
import * as Haptics from "expo-haptics";
import { UserCheck, UserPlus } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text } from "react-native";

import { toast } from "@/lib/toast";
import { useThemeColors } from "@/theme";

import { useSocialStore } from "../store";

export interface FollowButtonProps {
	targetUserId: string;
	targetLabel?: string;
}

const triggerHaptic = () => {
	if (Platform.OS !== "web") {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
	}
};

export function FollowButton({
	targetUserId,
	targetLabel = "user",
}: FollowButtonProps) {
	const user = useAuthStore((state) => state.user);
	const colors = useThemeColors();
	const isFollowing = useSocialStore((state) =>
		state.followingIds.includes(targetUserId),
	);
	const isBlocked = useSocialStore(
		(state) =>
			state.blockedIds.includes(targetUserId) ||
			state.blockedByIds.includes(targetUserId),
	);
	const follow = useSocialStore((state) => state.follow);
	const unfollow = useSocialStore((state) => state.unfollow);
	const [isUpdating, setIsUpdating] = useState(false);

	if (!user?.id || !targetUserId || user.id === targetUserId || isBlocked) {
		return null;
	}

	const handlePress = async () => {
		if (isUpdating) return;
		triggerHaptic();
		setIsUpdating(true);
		try {
			if (isFollowing) {
				await unfollow(user.id, targetUserId);
			} else {
				await follow(user.id, targetUserId);
			}
		} catch (err: unknown) {
			const e = err as Error;
			toast.error(e?.message || "Failed to update follow status.");
		} finally {
			setIsUpdating(false);
		}
	};

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={
				isFollowing
					? `Unfollow ${targetLabel}`
					: `Follow ${targetLabel}`
			}
			accessibilityState={{ selected: isFollowing, busy: isUpdating }}
			disabled={isUpdating}
			hitSlop={6}
			onPress={() => {
				void handlePress();
			}}
			className={`h-9 shrink-0 cursor-pointer flex-row items-center justify-center gap-1 border border-border px-2.5 active:opacity-85 ${
				isFollowing
					? "bg-card hover:bg-secondary"
					: "bg-neo-green hover:opacity-90"
			}`}>
			{isUpdating ? (
				<ActivityIndicator
					size="small"
					color={isFollowing ? colors.foreground : colors.inkOnAccent}
				/>
			) : isFollowing ? (
				<>
					<UserCheck
						size={12}
						color={colors.foreground}
						strokeWidth={2.5}
					/>
					<Text className="font-bold text-3xs tracking-wider text-foreground uppercase">
						FOLLOWING
					</Text>
				</>
			) : (
				<>
					<UserPlus
						size={12}
						color={colors.inkOnAccent}
						strokeWidth={2.5}
					/>
					<Text className="font-bold text-3xs tracking-wider text-neo-ink uppercase">
						FOLLOW
					</Text>
				</>
			)}
		</Pressable>
	);
}
