import { router } from "expo-router";
import { ArrowUpRight, Lock } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import type { Post } from "@/features/posts/types";

interface SharedPostEmbedCardProps {
	post?: Post | null;
	sharedPostId: string;
}

export function SharedPostEmbedCard({
	post,
	sharedPostId,
}: SharedPostEmbedCardProps) {
	const handleOpenPost = () => {
		router.push(`/post/${sharedPostId}` as never);
	};

	if (!post) {
		return (
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Open shared post"
				onPress={handleOpenPost}
				className="mt-2 border-2 border-border bg-card p-3 active:bg-secondary">
				<View className="flex-row items-center gap-1.5">
					<Lock size={12} color="#000000" strokeWidth={2.4} />
					<Text className="font-bold text-2xs tracking-wider text-muted-foreground uppercase">
						SHARED POST
					</Text>
				</View>
				<Text className="mt-1 font-mono text-xs text-foreground">
					Tap to open post.
				</Text>
			</Pressable>
		);
	}

	const authorHandle = post.author?.username
		? `@${post.author.username}`
		: "User";
	const tagLabel =
		post.post_type === "dispatch" ? "SHARED DISPATCH" : "SHARED POST";

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`Open shared post: ${post.title}`}
			onPress={handleOpenPost}
			className="mt-2 border-2 border-border bg-card p-3 active:bg-secondary">
			<View className="flex-row items-center justify-between gap-2">
				<Text className="font-bold text-2xs tracking-wider text-destructive uppercase">
					{tagLabel}
					{post.guild ? ` · ${post.guild.toUpperCase()}` : ""}
				</Text>
				<ArrowUpRight size={14} color="#000000" strokeWidth={2.5} />
			</View>
			<Text
				numberOfLines={2}
				className="mt-1 font-display text-sm tracking-tight text-foreground uppercase">
				{post.title}
			</Text>
			{post.content ? (
				<Text
					numberOfLines={2}
					className="mt-1 font-mono text-2xs leading-relaxed text-muted-foreground">
					{post.content}
				</Text>
			) : null}
			<View className="mt-2.5 flex-row items-center justify-between border-t border-border/20 pt-2">
				<Text className="font-mono text-2xs text-muted-foreground">
					{authorHandle}
				</Text>
				<Text className="font-bold text-2xs tracking-wider text-foreground uppercase">
					OPEN →
				</Text>
			</View>
		</Pressable>
	);
}
