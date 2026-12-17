import { useVideoPlayer, VideoView } from "expo-video";
import { Film, Play } from "lucide-react-native";
import React from "react";
import {
	Platform,
	type StyleProp,
	Text,
	View,
	type ViewStyle,
} from "react-native";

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
				<View className="size-full items-center justify-center bg-[#0d0d0d]">
					<Film
						size={compact ? 26 : 42}
						color="rgba(255,255,255,0.14)"
						strokeWidth={1.6}
					/>
				</View>
			)}

			{!compact ? (
				<View className="pointer-events-none absolute top-2 left-2 border border-border bg-neo-yellow px-1.5 py-0.5 shadow-neo-xs">
					<Text className="font-bold text-3xs leading-none tracking-wider text-neo-ink uppercase">
						VIDEO
					</Text>
				</View>
			) : null}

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
