import { searchMentionUsers } from "@auth/api";
import type { Profile } from "@auth/types";
import { AtSign } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";

import { useThemeColors } from "@/theme";

import { extractActiveMention, insertMention } from "../utils/mentions";

interface MentionAutocompleteProps {
	text: string;
	cursorIndex?: number;
	onSelectText: (nextText: string) => void;
	candidates?: Profile[];
	className?: string;
}

export function MentionAutocomplete({
	text,
	cursorIndex,
	onSelectText,
	candidates,
	className = "",
}: MentionAutocompleteProps) {
	const colors = useThemeColors();
	const [suggestions, setSuggestions] = useState<Profile[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const seqRef = useRef(0);

	const activeMention = extractActiveMention(text, cursorIndex);
	const isActive = activeMention !== null;
	const mentionQuery = activeMention?.query ?? "";
	const useLocalCandidates = candidates !== undefined;

	const localSuggestions = useMemo(() => {
		if (!useLocalCandidates || !isActive) return null;
		const trimmed = mentionQuery.trim().toLowerCase();
		const withUsername = candidates.filter((u) => Boolean(u.username));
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
	}, [candidates, isActive, mentionQuery, useLocalCandidates]);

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
			void searchMentionUsers(mentionQuery, 8)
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
	}, [isActive, mentionQuery, useLocalCandidates]);

	const displayedSuggestions = localSuggestions ?? suggestions;
	const showLoading = !useLocalCandidates && isLoading;

	if (!isActive || (!showLoading && displayedSuggestions.length === 0)) {
		return null;
	}

	return (
		<View
			className={`border-2 border-border bg-card px-2 py-1.5 shadow-neo-xs ${className}`}>
			{showLoading && displayedSuggestions.length === 0 ? (
				<View className="flex-row items-center gap-2 py-0.5">
					<ActivityIndicator size="small" color={colors.foreground} />
					<Text className="font-mono text-2xs text-muted-foreground uppercase">
						SEARCHING USERS...
					</Text>
				</View>
			) : (
				<ScrollView
					horizontal
					showsHorizontalScrollIndicator={false}
					keyboardShouldPersistTaps="always"
					contentContainerStyle={{ gap: 6 }}>
					{displayedSuggestions.map((u) => {
						const handle = u.username ?? "";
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
								className="flex-row items-center gap-1 border border-border bg-surface px-2 py-1 active:bg-neo-green">
								<AtSign
									size={10}
									color={colors.foreground}
									strokeWidth={2.5}
								/>
								<Text className="font-bold text-2xs text-foreground">
									{handle}
								</Text>
								{u.display_name &&
								u.display_name.toLowerCase() !==
									handle.toLowerCase() ? (
									<Text className="font-mono text-2xs text-muted-foreground">
										· {u.display_name}
									</Text>
								) : null}
							</Pressable>
						);
					})}
				</ScrollView>
			)}
		</View>
	);
}
