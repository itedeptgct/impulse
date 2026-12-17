import { Image as ExpoImage } from "expo-image";
import {
	createVideoPlayer,
	useVideoPlayer,
	type VideoThumbnail as ExpoVideoThumbnail,
	VideoView,
} from "expo-video";
import { Film, Play } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { Platform, type StyleProp, View, type ViewStyle } from "react-native";

const MAX_THUMBNAIL_CACHE = 80;
const MAX_CONCURRENT_THUMBNAIL_JOBS = 2;

const thumbnailCache = new Map<string, ExpoVideoThumbnail | null>();
const thumbnailInFlight = new Map<string, Promise<ExpoVideoThumbnail | null>>();
const pendingQueue: Array<() => void> = [];
let activeJobs = 0;

function enqueueThumbnailJob<T>(fn: () => Promise<T>): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const run = () => {
			activeJobs += 1;
			fn()
				.then(resolve, reject)
				.finally(() => {
					activeJobs -= 1;
					const next = pendingQueue.shift();
					if (next) next();
				});
		};

		if (activeJobs < MAX_CONCURRENT_THUMBNAIL_JOBS) {
			run();
		} else {
			pendingQueue.push(run);
		}
	});
}

function setThumbnailCache(
	uri: string,
	thumb: ExpoVideoThumbnail | null,
): void {
	if (
		!thumbnailCache.has(uri) &&
		thumbnailCache.size >= MAX_THUMBNAIL_CACHE
	) {
		const oldestKey = thumbnailCache.keys().next().value;
		if (oldestKey !== undefined) {
			const oldest = thumbnailCache.get(oldestKey);
			thumbnailCache.delete(oldestKey);
			try {
				oldest?.release?.();
			} catch {}
		}
	}
	thumbnailCache.set(uri, thumb);
}

function getOrCreateNativeThumbnail(
	uri: string,
): Promise<ExpoVideoThumbnail | null> {
	if (thumbnailCache.has(uri)) {
		return Promise.resolve(thumbnailCache.get(uri) ?? null);
	}
	const existing = thumbnailInFlight.get(uri);
	if (existing) {
		return existing;
	}

	const promise = enqueueThumbnailJob(async () => {
		let player: ReturnType<typeof createVideoPlayer> | null = null;
		try {
			player = createVideoPlayer(uri);
			let thumbs: ExpoVideoThumbnail[] = [];
			try {
				thumbs = await player.generateThumbnailsAsync([0.5], {
					maxWidth: 640,
					maxHeight: 640,
				});
			} catch {
				thumbs = [];
			}
			if (!thumbs || thumbs.length === 0) {
				thumbs = await player.generateThumbnailsAsync([0], {
					maxWidth: 640,
					maxHeight: 640,
				});
			}
			const first = thumbs?.[0] ?? null;
			for (let i = 1; i < (thumbs?.length ?? 0); i++) {
				try {
					thumbs[i]?.release?.();
				} catch {}
			}
			if (first) {
				setThumbnailCache(uri, first);
			}
			return first;
		} catch {
			return null;
		} finally {
			try {
				player?.release?.();
			} catch {}
			thumbnailInFlight.delete(uri);
		}
	});

	thumbnailInFlight.set(uri, promise);
	return promise;
}

export interface VideoPlayerProps {
	uri: string;
	autoPlay?: boolean;
	loop?: boolean;
	muted?: boolean;
	nativeControls?: boolean;
	allowsFullscreen?: boolean;
	contentFit?: "contain" | "cover";
	style?: StyleProp<ViewStyle>;
	className?: string;
}

function NativeVideoPlayer({
	uri,
	autoPlay = false,
	loop = false,
	muted = false,
	nativeControls = true,
	allowsFullscreen = true,
	contentFit = "contain",
}: Omit<VideoPlayerProps, "style" | "className">) {
	const player = useVideoPlayer(uri, (instance) => {
		instance.loop = loop;
		instance.muted = muted;
		if (autoPlay) {
			instance.play();
		}
	});

	return (
		<VideoView
			player={player}
			style={{ width: "100%", height: "100%" }}
			contentFit={contentFit}
			nativeControls={nativeControls}
			fullscreenOptions={{ enable: allowsFullscreen }}
		/>
	);
}

export function VideoPlayer({
	uri,
	autoPlay = false,
	loop = false,
	muted = false,
	nativeControls = true,
	allowsFullscreen = true,
	contentFit = "contain",
	style,
	className,
}: VideoPlayerProps) {
	if (Platform.OS === "web") {
		return (
			<View
				style={style}
				className={`overflow-hidden bg-black ${className ?? ""}`}>
				{React.createElement("video", {
					src: uri,
					controls: nativeControls,
					autoPlay,
					loop,
					muted,
					playsInline: true,
					preload: "metadata",
					style: {
						width: "100%",
						height: "100%",
						objectFit: contentFit,
						backgroundColor: "#000000",
						display: "block",
					},
				})}
			</View>
		);
	}

	return (
		<View
			style={style}
			className={`overflow-hidden bg-black ${className ?? ""}`}>
			<NativeVideoPlayer
				uri={uri}
				autoPlay={autoPlay}
				loop={loop}
				muted={muted}
				nativeControls={nativeControls}
				allowsFullscreen={allowsFullscreen}
				contentFit={contentFit}
			/>
		</View>
	);
}

function NativeVideoThumbnail({
	uri,
	compact,
}: {
	uri: string;
	compact: boolean;
}) {
	const [entry, setEntry] = useState<{
		uri: string;
		thumb: ExpoVideoThumbnail | null;
	}>(() => ({
		uri,
		thumb: thumbnailCache.get(uri) ?? null,
	}));

	useEffect(() => {
		let cancelled = false;
		void getOrCreateNativeThumbnail(uri).then((thumb) => {
			if (!cancelled) {
				setEntry({ uri, thumb });
			}
		});
		return () => {
			cancelled = true;
		};
	}, [uri]);

	const activeThumb =
		entry.uri === uri ? entry.thumb : (thumbnailCache.get(uri) ?? null);

	if (activeThumb) {
		return (
			<ExpoImage
				source={activeThumb}
				style={{ width: "100%", height: "100%" }}
				contentFit="cover"
			/>
		);
	}

	return (
		<View className="size-full items-center justify-center bg-[#0d0d0d]">
			<Film
				size={compact ? 26 : 42}
				color="rgba(255,255,255,0.14)"
				strokeWidth={1.6}
			/>
		</View>
	);
}

export interface VideoThumbnailProps {
	uri: string;
	compact?: boolean;
	className?: string;
	style?: StyleProp<ViewStyle>;
}

export function VideoThumbnail({
	uri,
	compact = false,
	className,
	style,
}: VideoThumbnailProps) {
	return (
		<View
			style={style}
			className={`relative size-full overflow-hidden bg-black ${className ?? ""}`}>
			{Platform.OS === "web" ? (
				React.createElement("video", {
					src: uri,
					muted: true,
					playsInline: true,
					preload: "metadata",
					style: {
						width: "100%",
						height: "100%",
						objectFit: "cover",
						pointerEvents: "none",
						display: "block",
					},
				})
			) : (
				<NativeVideoThumbnail uri={uri} compact={compact} />
			)}

			<View className="pointer-events-none absolute inset-0 items-center justify-center">
				<View
					className={`items-center justify-center border-2 border-white bg-black/75 shadow-neo-xs ${
						compact ? "size-7" : "size-12"
					}`}>
					<Play
						size={compact ? 12 : 20}
						color="#ffffff"
						fill="#ffffff"
						strokeWidth={2}
					/>
				</View>
			</View>
		</View>
	);
}
