import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";

import type { AccountType } from "@/features/auth/types";
import type { GuildId } from "@/features/guilds/types";

import { ProfileSurfaceEffect } from "./ProfileSurfaceEffect";

export interface ProfileBannerCoverProps {
	bannerUrl?: string | null;
	guild?: GuildId | null;
	accountType?: AccountType | null;
	height?: number;
	onPressBanner?: () => void;
	children?: ReactNode;
}

export function ProfileBannerCover({
	bannerUrl,
	guild,
	accountType,
	height = 128,
	onPressBanner,
	children,
}: ProfileBannerCoverProps) {
	const [prevBannerUrl, setPrevBannerUrl] = useState(bannerUrl);
	const [hasImageError, setHasImageError] = useState(false);

	if (bannerUrl !== prevBannerUrl) {
		setPrevBannerUrl(bannerUrl);
		setHasImageError(false);
	}

	const hasCustomBanner = Boolean(
		bannerUrl && bannerUrl.startsWith("http") && !hasImageError,
	);

	const bannerContent = (
		<>
			<ExpoImage
				source={{ uri: bannerUrl! }}
				style={{ width: "100%", height }}
				contentFit="cover"
				onError={() => setHasImageError(true)}
			/>
			<LinearGradient
				colors={[
					"rgba(0,0,0,0.48)",
					"rgba(0,0,0,0.08)",
					"rgba(0,0,0,0.52)",
				]}
				locations={[0, 0.45, 1]}
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
				}}
				pointerEvents="none"
			/>
		</>
	);

	return (
		<View
			style={{ height }}
			className="relative w-full overflow-hidden bg-[#0A0A0A]">
			{hasCustomBanner ? (
				onPressBanner ? (
					<Pressable
						accessibilityRole="imagebutton"
						accessibilityLabel="View profile banner"
						onPress={onPressBanner}
						className="h-full w-full cursor-pointer active:opacity-90">
						{bannerContent}
					</Pressable>
				) : (
					<View className="h-full w-full">{bannerContent}</View>
				)
			) : (
				<ProfileSurfaceEffect
					guild={guild}
					accountType={accountType}
					height={height}
				/>
			)}
			{children}
		</View>
	);
}
