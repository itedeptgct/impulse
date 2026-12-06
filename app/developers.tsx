import Constants from "expo-constants";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowUpRight } from "lucide-react-native";
import { useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MobileTopBar } from "@/components/ui";

interface DeveloperLink {
	label: string;
	url: string;
}

interface DeveloperProfile {
	id: string;
	name: string;
	initials: string;
	role: string;
	handle: string;
	bio: string;
	avatarUrl: string;
	links: DeveloperLink[];
}

const DEVELOPERS: DeveloperProfile[] = [
	{
		id: "janleigh",
		name: "Jan Leigh Muñoz",
		initials: "JL",
		role: "Lead Developer / UI Designer",
		handle: "@janleigh",
		bio: "hey its me its verity",
		avatarUrl: "https://github.com/janleigh.png",
		links: [
			{
				label: "janleigh.is-a.dev",
				url: "https://janleigh.is-a.dev",
			},
			{
				label: "github.com/janleigh",
				url: "https://github.com/janleigh",
			},
			{
				label: "instagram.com/jnlghmz",
				url: "https://www.instagram.com/jnlghmz/",
			},
		],
	},
	{
		id: "sualog",
		name: "Lord Adam Sualog",
		initials: "LA",
		role: "Developer",
		handle: "@KiraZue",
		bio: "sige sige",
		// cuh need to shorten this
		avatarUrl:
			"https://scontent-bos5-1.cdninstagram.com/v/t51.82787-19/780024066_18056184545621756_3769766169190401311_n.jpg?stp=dst-jpg_s150x150_tt6&_nc_cat=105&_nc_map=urlgen_bucketless&ig_cache_key=GAI5fi78NtcRASZAAB8F4Zhb5lA0bmNDAQAB1501500j-ccb7-5&ccb=7-5&_nc_sid=669407&efg=eyJ2ZW5jb2RlX3RhZyI6InByb2ZpbGVfcGljLnd3dy4xMDgwLkMzIn0%3D&_nc_ohc=pheqsh9TTxgQ7kNvwFI46nn&_nc_oc=AdqyjKQWCyem6b6ymr8UWv-oLi9VCLb9rk3VoG0qQBIxGydu_chDlt76J4hvHD9-e8A&_nc_zt=24&_nc_ht=scontent-bos5-1.cdninstagram.com&_nc_gid=RLdHo6wVh6suIQF6FRLZPw&_nc_ss=7bb8c&_nc_ct=RQosPBUCFQIAAAA&oh=00_AQUQgWZaSxu7iZafaeyGwted9BL9QwOPBXgFAFmOzkdNug&oe=6B12B26B",
		links: [
			{
				label: "github.com/KiraZue",
				url: "https://github.com/KiraZue/",
			},
			{
				label: "instagram.com/admxonn",
				url: "https://www.instagram.com/admxonn/",
			},
		],
	},
	{
		id: "kyle",
		name: "Kyle Matthew Nicor",
		initials: "KM",
		role: "Developer / Documentation",
		handle: "@kayx2-gt",
		bio: "lorem ipsum",
		avatarUrl: "https://github.com/kayx2-gt.png",
		links: [
			{
				label: "github.com/kayx2-gt",
				url: "https://github.com/kayx2-gt",
			},
		],
	},
];

export default function DevelopersScreen() {
	const insets = useSafeAreaInsets();
	const appVersion = Constants.expoConfig?.version ?? "1.0.0";
	const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>(
		{},
	);

	const handleBack = () => {
		if (router.canGoBack()) {
			router.back();
		} else {
			router.replace("/(tabs)");
		}
	};

	const handleOpenUrl = (url: string) => {
		void Linking.openURL(url);
	};

	return (
		<View className="flex-1 bg-background">
			<StatusBar style="dark" />
			<MobileTopBar
				sector="CREDITS"
				dotColor="#00FF66"
				showBackButton={true}
				onBackPress={handleBack}
			/>

			<ScrollView
				className="flex-1"
				contentContainerStyle={{
					flexGrow: 1,
					paddingTop: 20,
					paddingBottom: Math.max(insets.bottom, 20) + 24,
					paddingHorizontal: 20,
					maxWidth: 672,
					width: "100%",
					alignSelf: "center",
				}}
				showsVerticalScrollIndicator={false}>
				<View className="pb-6">
					<Text className="font-display text-4xl leading-none tracking-tight text-foreground uppercase">
						DEVELOPERS
					</Text>
					<Text className="mt-2 font-mono text-xs text-muted-foreground">
						Built and maintained for the ITE Department, by the ITE
						Department.
					</Text>
				</View>

				<View className="gap-4">
					{DEVELOPERS.map((dev) => (
						<View
							key={dev.id}
							className="border-2 border-border bg-surface shadow-neo-sm">
							<View className="p-4">
								<View className="flex-row items-center gap-3.5">
									<View className="size-13 shrink-0 items-center justify-center overflow-hidden border-2 border-border bg-neo-green">
										{!failedAvatars[dev.id] ? (
											<ExpoImage
												source={{
													uri: dev.avatarUrl,
												}}
												style={{
													width: "100%",
													height: "100%",
												}}
												contentFit="cover"
												onError={() =>
													setFailedAvatars(
														(prev) => ({
															...prev,
															[dev.id]: true,
														}),
													)
												}
											/>
										) : (
											<Text className="font-display text-lg text-foreground uppercase">
												{dev.initials}
											</Text>
										)}
									</View>

									<View className="min-w-0 flex-1">
										<Text className="font-display text-xl leading-tight tracking-tight text-foreground uppercase">
											{dev.name}
										</Text>
										<Text className="mt-0.5 font-mono text-xs text-muted-foreground">
											{dev.role} · {dev.handle}
										</Text>
									</View>
								</View>

								{dev.bio ? (
									<Text className="mt-3.5 font-mono text-xs leading-relaxed text-foreground">
										{dev.bio}
									</Text>
								) : null}
							</View>

							<View className="border-t-2 border-border bg-card">
								{dev.links.map((link, index) => (
									<Pressable
										key={link.url}
										accessibilityRole="link"
										accessibilityLabel={`Open ${dev.name}'s ${link.label}`}
										onPress={() => handleOpenUrl(link.url)}
										className={`min-h-12 flex-row items-center justify-between px-4 py-3 active:bg-secondary ${
											index > 0
												? "border-t border-border/20"
												: ""
										}`}>
										<Text className="font-bold text-xs tracking-wider text-foreground">
											{link.label}
										</Text>
										<ArrowUpRight
											size={16}
											color="#000000"
											strokeWidth={2.4}
										/>
									</Pressable>
								))}
							</View>
						</View>
					))}
				</View>

				<View className="mt-auto flex-row items-center justify-between border-t border-border/20 pt-6">
					<Text className="font-mono text-2xs text-muted-foreground uppercase">
						IMPULSE v{appVersion}
					</Text>
					<View className="flex-row items-center gap-4">
						<Pressable
							accessibilityRole="button"
							onPress={() => router.push("/legal/terms")}
							hitSlop={8}
							className="py-1 active:opacity-70">
							<Text className="font-mono text-2xs text-muted-foreground uppercase underline">
								TERMS
							</Text>
						</Pressable>
						<Pressable
							accessibilityRole="button"
							onPress={() => router.push("/legal/privacy")}
							hitSlop={8}
							className="py-1 active:opacity-70">
							<Text className="font-mono text-2xs text-muted-foreground uppercase underline">
								PRIVACY
							</Text>
						</Pressable>
					</View>
				</View>
			</ScrollView>
		</View>
	);
}
