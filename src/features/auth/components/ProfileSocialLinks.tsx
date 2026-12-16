import * as WebBrowser from "expo-web-browser";
import { ArrowUpRight } from "lucide-react-native";
import { Linking, Platform, Pressable, Text, View } from "react-native";

import { useThemeColors } from "@/theme";

import type { ProfileSocialLinks as ProfileSocialLinksType } from "../types";
import { getActiveSocialLinks, isSafeExternalUrl } from "../utils/social-links";
import { SocialBrandIcon } from "./SocialBrandIcon";

export interface ProfileSocialLinksProps {
	socialLinks?: ProfileSocialLinksType | null;
	isWideViewport?: boolean;
}

export function ProfileSocialLinks({
	socialLinks,
	isWideViewport = false,
}: ProfileSocialLinksProps) {
	const colors = useThemeColors();
	const items = getActiveSocialLinks(socialLinks);

	if (items.length === 0) {
		return null;
	}

	const handleOpenLink = (url: string) => {
		if (!isSafeExternalUrl(url)) return;
		if (Platform.OS === "web") {
			void Linking.openURL(url).catch(() => {});
			return;
		}
		void WebBrowser.openBrowserAsync(url).catch(() => {
			void Linking.openURL(url).catch(() => {});
		});
	};

	return (
		<View className="mt-3 flex-row flex-wrap gap-1.5">
			{items.map((item) => (
				<Pressable
					key={item.platform}
					accessibilityRole="link"
					accessibilityLabel={`Open ${item.label}: ${item.display}`}
					onPress={() => handleOpenLink(item.url)}
					className={`max-w-full cursor-pointer flex-row items-center gap-1.5 border border-border px-2.5 py-1.5 hover:bg-secondary active:bg-secondary ${
						isWideViewport ? "bg-surface" : "bg-card"
					}`}>
					<SocialBrandIcon
						platform={item.platform}
						size={13}
						color={colors.foreground}
					/>
					<Text
						numberOfLines={1}
						className="shrink font-mono text-2xs text-foreground">
						{item.display}
					</Text>
					<ArrowUpRight
						size={11}
						color={colors.mutedForeground}
						strokeWidth={2.3}
					/>
				</Pressable>
			))}
		</View>
	);
}
