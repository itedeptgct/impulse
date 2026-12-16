import { searchMentionUsers } from "@auth/api";
import { useAuthStore } from "@auth/store";
import type { Profile } from "@auth/types";
import { Image as ExpoImage } from "expo-image";
import { Cpu, Palette, Radio, Users } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";

import type { GuildId } from "@/features/guilds/types";
import { useThemeColors } from "@/theme";

import {
	extractActiveMention,
	filterSpecialMentions,
	getAllowedSpecialMentions,
	insertMention,
	type SpecialMentionHandle,
	type SpecialMentionOption,
	type SpecialMentionScope,
} from "../utils/mentions";

interface MentionAutocompleteProps {
	text: string;
	cursorIndex?: number;
	onSelectText: (nextText: string) => void;
	candidates?: Profile[];
	guild?: GuildId | null;
	scope?: SpecialMentionScope;
	className?: string;
}

const SPECIAL_MENTION_ICON_STYLE: Record<
	SpecialMentionHandle,
	{
		boxClass: string;
		badgeClass: string;
		badgeTextClass: string;
		Icon: typeof Users;
		usePrimaryForeground?: boolean;
	}
> = {
	everyone: {
		boxClass: "bg-neo-yellow",
		badgeClass: "bg-neo-yellow",
		badgeTextClass: "text-neo-ink",
		Icon: Users,
	},
	octagram: {
		boxClass: "bg-primary",
		badgeClass: "bg-primary",
		badgeTextClass: "text-primary-foreground",
		Icon: Cpu,
		usePrimaryForeground: true,
	},
	chameleon: {
		boxClass: "bg-neo-green",
		badgeClass: "bg-neo-green",
		badgeTextClass: "text-neo-ink",
		Icon: Palette,
	},
	bluejays: {
		boxClass: "bg-neo-cyan",
		badgeClass: "bg-neo-cyan",
		badgeTextClass: "text-neo-ink",
		Icon: Radio,
	},
};

export function MentionAutocomplete({
	text,
	cursorIndex,
	onSelectText,
	candidates,
	guild,
	scope = "post",
	className = "",
}: MentionAutocompleteProps) {
	const colors = useThemeColors();
	const profile = useAuthStore((state) => state.profile);
	const [suggestions, setSuggestions] = useState<Profile[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const seqRef = useRef(0);

	const activeMention = extractActiveMention(text, cursorIndex);
	const isActive = activeMention !== null;
	const mentionQuery = activeMention?.query ?? "";
	const useLocalCandidates = candidates !== undefined;

	const specialSuggestions = useMemo<SpecialMentionOption[]>(() => {
		if (!isActive) return [];
		const allowed = getAllowedSpecialMentions({
			scope,
			userRole: profile?.role,
			userGuild: profile?.guild,
			targetGuild: guild,
			chatParticipants: candidates,
		});
		return filterSpecialMentions(allowed, mentionQuery);
	}, [
		candidates,
		guild,
		isActive,
		mentionQuery,
		profile?.guild,
		profile?.role,
		scope,
	]);

	const localSuggestions = useMemo(() => {
		if (!useLocalCandidates || !isActive) return null;
		const trimmed = mentionQuery.trim().toLowerCase();
		const withUsername = candidates.filter(
			(u) => Boolean(u.username) && (!guild || u.guild === guild),
		);
		const filtered = trimmed
			? withUsername.filter((u) => {
					const username = (u.username || "").toLowerCase();
					const displayName = (u.display_name || "").toLowerCase();
					return (
						username.includes(trimmed) ||
						displayName.includes(trimmed)
					);
				})
			: withUsername;

		return [...filtered]
			.sort((a, b) => {
				const aUser = (a.username || "").toLowerCase();
				const bUser = (b.username || "").toLowerCase();
				if (trimmed) {
					const aStarts = aUser.startsWith(trimmed) ? 0 : 1;
					const bStarts = bUser.startsWith(trimmed) ? 0 : 1;
					if (aStarts !== bStarts) return aStarts - bStarts;
					const aContains = aUser.includes(trimmed) ? 0 : 1;
					const bContains = bUser.includes(trimmed) ? 0 : 1;
					if (aContains !== bContains) return aContains - bContains;
				}
				return aUser.localeCompare(bUser);
			})
			.slice(0, 12);
	}, [candidates, guild, isActive, mentionQuery, useLocalCandidates]);

	useEffect(() => {
		if (timerRef.current) {
			clearTimeout(timerRef.current);
			timerRef.current = null;
		}
		if (useLocalCandidates || !isActive) {
			seqRef.current += 1;
			queueMicrotask(() => {
				setSuggestions([]);
				setIsLoading(false);
			});
			return;
		}

		const seq = ++seqRef.current;
		const delay = mentionQuery.length === 0 ? 0 : 120;
		queueMicrotask(() => {
			if (seq === seqRef.current) {
				setIsLoading(true);
			}
		});

		timerRef.current = setTimeout(() => {
			void searchMentionUsers(mentionQuery, 8, guild)
				.then((users) => {
					if (seq !== seqRef.current) return;
					setSuggestions(users);
					setIsLoading(false);
				})
				.catch(() => {
					if (seq === seqRef.current) {
						setSuggestions([]);
						setIsLoading(false);
					}
				});
		}, delay);

		return () => {
			if (timerRef.current) {
				clearTimeout(timerRef.current);
				timerRef.current = null;
			}
		};
	}, [guild, isActive, mentionQuery, useLocalCandidates]);

	const displayedSuggestions = localSuggestions ?? suggestions;
	const showLoading = !useLocalCandidates && isLoading;

	if (
		!isActive ||
		(!showLoading &&
			displayedSuggestions.length === 0 &&
			specialSuggestions.length === 0)
	) {
		return null;
	}

	return (
		<View
			className={`overflow-hidden border-2 border-border bg-surface shadow-neo-sm ${className}`}>
			{showLoading &&
			displayedSuggestions.length === 0 &&
			specialSuggestions.length === 0 ? (
				<View className="flex-row items-center gap-2.5 px-3 py-3">
					<ActivityIndicator size="small" color={colors.foreground} />
					<Text className="font-mono text-2xs text-muted-foreground uppercase">
						SEARCHING USERS...
					</Text>
				</View>
			) : (
				<ScrollView
					style={{ maxHeight: 220 }}
					nestedScrollEnabled
					showsVerticalScrollIndicator
					keyboardShouldPersistTaps="always">
					{specialSuggestions.map((item, idx) => {
						const visual = SPECIAL_MENTION_ICON_STYLE[item.handle];
						const Icon = visual.Icon;
						const iconColor = visual.usePrimaryForeground
							? colors.primaryForeground
							: colors.inkOnAccent;
						return (
							<Pressable
								key={`special-${item.handle}`}
								accessibilityRole="button"
								accessibilityLabel={`Mention ${item.label}`}
								onPress={() => {
									onSelectText(
										insertMention(
											text,
											item.handle,
											cursorIndex,
										),
									);
									setSuggestions([]);
								}}
								className={`flex-row items-center gap-3 bg-surface px-3 py-2.5 hover:bg-secondary active:bg-neo-green ${
									idx > 0 ? "border-t border-border/20" : ""
								}`}>
								<View
									className={`size-8 shrink-0 items-center justify-center border-2 border-border ${visual.boxClass}`}>
									<Icon
										size={15}
										color={iconColor}
										strokeWidth={2.5}
									/>
								</View>

								<View className="min-w-0 flex-1">
									<Text
										numberOfLines={1}
										className="font-bold text-xs tracking-wider text-foreground">
										{item.label}
									</Text>
									<Text
										numberOfLines={1}
										className="mt-0.5 font-mono text-2xs text-muted-foreground">
										{item.description}
									</Text>
								</View>

								<View
									className={`shrink-0 border border-border px-1.5 py-0.5 ${visual.badgeClass}`}>
									<Text
										className={`font-bold text-3xs tracking-wider uppercase ${visual.badgeTextClass}`}>
										{item.badge}
									</Text>
								</View>
							</Pressable>
						);
					})}

					{displayedSuggestions.map((u, idx) => {
						const handle = u.username ?? "";
						const initials = (u.display_name || handle || "U")
							.slice(0, 2)
							.toUpperCase();
						const showDisplayName = Boolean(
							u.display_name &&
							u.display_name.toLowerCase() !==
								handle.toLowerCase(),
						);
						return (
							<Pressable
								key={u.id}
								accessibilityRole="button"
								accessibilityLabel={`Mention @${handle}`}
								onPress={() => {
									onSelectText(
										insertMention(
											text,
											handle,
											cursorIndex,
										),
									);
									setSuggestions([]);
								}}
								className={`flex-row items-center gap-3 bg-surface px-3 py-2.5 hover:bg-secondary active:bg-neo-green ${
									idx > 0 || specialSuggestions.length > 0
										? "border-t border-border/20"
										: ""
								}`}>
								<View className="size-8 shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-secondary">
									{u.avatar_url?.startsWith("http") ? (
										<ExpoImage
											source={{ uri: u.avatar_url }}
											style={{
												width: "100%",
												height: "100%",
											}}
											contentFit="cover"
										/>
									) : (
										<Text className="font-bold text-2xs text-foreground">
											{initials}
										</Text>
									)}
								</View>

								<View className="min-w-0 flex-1">
									<Text
										numberOfLines={1}
										className="font-bold text-xs tracking-wider text-foreground">
										@{handle}
									</Text>
									{showDisplayName && (
										<Text
											numberOfLines={1}
											className="mt-0.5 font-mono text-2xs text-muted-foreground">
											{u.display_name}
										</Text>
									)}
								</View>
							</Pressable>
						);
					})}

					{showLoading &&
					specialSuggestions.length > 0 &&
					displayedSuggestions.length === 0 ? (
						<View className="flex-row items-center gap-2 border-t border-border/20 px-3 py-2.5">
							<ActivityIndicator
								size="small"
								color={colors.foreground}
							/>
							<Text className="font-mono text-2xs text-muted-foreground uppercase">
								SEARCHING USERS...
							</Text>
						</View>
					) : null}
				</ScrollView>
			)}
		</View>
	);
}
