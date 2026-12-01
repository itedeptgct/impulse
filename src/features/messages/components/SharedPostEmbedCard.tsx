import { Image as ExpoImage, type ImageLoadEventData } from "expo-image";
import { router } from "expo-router";
import { ArrowUpRight, Lock } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { normalizePostMedia } from "@/features/posts/api";
import type { Post } from "@/features/posts/types";
import {
	getFeedMediaUrl,
	getOriginalMediaUrl,
} from "@/features/posts/utils/media-variants";
import { useResponsiveLayout } from "@/lib/responsive";

interface SharedPostEmbedCardProps {
	post?: Post | null;
	sharedPostId: string;
}

export function SharedPostEmbedCard({
	post,
	sharedPostId,
}: SharedPostEmbedCardProps) {
	const { isWideViewport } = useResponsiveLayout();
	const [previewWidth, setPreviewWidth] = useState(0);
	const [aspectRatio, setAspectRatio] = useState<number | null>(null);
	const [useOriginal, setUseOriginal] = useState(false);

	const handleOpenPost = () => {
		router.push(`/post/${sharedPostId}` as never);
	};

	if (!post) {
		return (
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Open shared post"
				onPress={handleOpenPost}
				className="mt-2 cursor-pointer border-2 border-border bg-card p-3 hover:bg-secondary active:bg-secondary">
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
	const mediaUrls = normalizePostMedia(post);
	const leadMedia = mediaUrls[0];
	const displayUri = leadMedia
		? useOriginal
			? getOriginalMediaUrl(leadMedia)
			: getFeedMediaUrl(leadMedia)
		: null;

	const minPreviewHeight = 120;
	const maxPreviewHeight = isWideViewport ? 220 : 168;
	const fallbackPreviewHeight = isWideViewport ? 168 : 136;
	const resolvedPreviewHeight =
		aspectRatio && previewWidth > 0
			? Math.max(
					minPreviewHeight,
					Math.min(
						maxPreviewHeight,
						Math.round(previewWidth / aspectRatio),
					),
				)
			: fallbackPreviewHeight;

	const handleImageLoad = (event: ImageLoadEventData) => {
		const naturalW = event?.source?.width;
		const naturalH = event?.source?.height;
		if (!naturalW || !naturalH || naturalW <= 0 || naturalH <= 0) return;
		const ratio = naturalW / naturalH;
		setAspectRatio((prev) => (prev === ratio ? prev : ratio));
	};

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`Open shared post: ${post.title}`}
			onPress={handleOpenPost}
			className="mt-2 cursor-pointer border-2 border-border bg-card p-3 hover:bg-secondary/60 active:bg-secondary">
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
			{displayUri && leadMedia ? (
				<View
					onLayout={(e) => {
						const w = Math.round(e.nativeEvent.layout.width);
						if (w > 0 && w !== previewWidth) {
							setPreviewWidth(w);
						}
					}}
					style={{ height: resolvedPreviewHeight }}
					className="relative mt-2.5 w-full overflow-hidden border-2 border-border bg-primary">
					<ExpoImage
						source={{ uri: displayUri }}
						recyclingKey={displayUri}
						style={{ width: "100%", height: "100%" }}
						contentFit="cover"
						contentPosition="center"
						onLoad={handleImageLoad}
						onError={() => {
							if (
								!useOriginal &&
								getFeedMediaUrl(leadMedia) !==
									getOriginalMediaUrl(leadMedia)
							) {
								setUseOriginal(true);
							}
						}}
					/>
					{mediaUrls.length > 1 ? (
						<View className="pointer-events-none absolute right-1.5 bottom-1.5 border border-white/40 bg-primary/90 px-1.5 py-0.5">
							<Text className="font-mono text-3xs tracking-widest text-primary-foreground uppercase tabular-nums">
								1 / {mediaUrls.length}
							</Text>
						</View>
					) : null}
				</View>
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
