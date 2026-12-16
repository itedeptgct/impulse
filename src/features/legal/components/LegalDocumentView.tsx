import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ArrowUpRight, Mail } from "lucide-react-native";
import { useRef, useState } from "react";
import {
	Linking,
	Platform,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MobileTopBar } from "@/components/ui";
import {
	type LegalDocument,
	PRIVACY_POLICY,
	TERMS_OF_SERVICE,
} from "@/features/legal/constants";
import { ThemedStatusBar, useThemeColors } from "@/theme";

interface LegalDocumentViewProps {
	document: LegalDocument;
	activeTab: "terms" | "privacy";
}

function stripSectionPrefix(title: string): string {
	return title.replace(/^\d+\s*\/\/\s*/, "");
}

function ClauseBlock({ clause }: { clause: string }) {
	const lines = clause.split("\n").map((line) => line.trim());
	const isBulletList =
		lines.length > 1 && lines.every((line) => line.startsWith("- "));

	if (isBulletList) {
		return (
			<View className="gap-2 pl-1">
				{lines.map((line, index) => (
					<View key={index} className="flex-row items-start gap-2.5">
						<View className="mt-2 size-1.5 shrink-0 bg-primary" />
						<Text className="flex-1 font-mono text-sm leading-6 text-foreground">
							{line.replace(/^-\s*/, "")}
						</Text>
					</View>
				))}
			</View>
		);
	}

	return (
		<Text className="font-mono text-sm leading-6 text-foreground">
			{clause}
		</Text>
	);
}

export function LegalDocumentView({
	document,
	activeTab,
}: LegalDocumentViewProps) {
	const insets = useSafeAreaInsets();
	const themeColors = useThemeColors();
	const scrollRef = useRef<ScrollView>(null);
	const sectionsTopRef = useRef(0);
	const sectionOffsetsRef = useRef<Record<string, number>>({});
	const [selectedTab, setSelectedTab] = useState<"terms" | "privacy">(
		activeTab,
	);
	const [prevActiveTab, setPrevActiveTab] = useState(activeTab);

	if (activeTab !== prevActiveTab) {
		setPrevActiveTab(activeTab);
		setSelectedTab(activeTab);
	}

	const activeDocument =
		selectedTab === activeTab
			? document
			: selectedTab === "terms"
				? TERMS_OF_SERVICE
				: PRIVACY_POLICY;

	const handleBack = () => {
		if (router.canGoBack()) {
			router.back();
		} else {
			router.replace("/(tabs)");
		}
	};

	const handleSwitchTab = (nextTab: "terms" | "privacy") => {
		if (nextTab === selectedTab) return;
		if (Platform.OS !== "web") {
			Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
				() => {},
			);
		}
		sectionOffsetsRef.current = {};
		scrollRef.current?.scrollTo({ y: 0, animated: false });
		if (Platform.OS === "web") {
			router.replace(
				nextTab === "terms" ? "/legal/terms" : "/legal/privacy",
			);
			return;
		}
		setSelectedTab(nextTab);
	};

	const handleJumpToSection = (sectionId: string) => {
		const y = sectionOffsetsRef.current[sectionId];
		if (typeof y === "number") {
			scrollRef.current?.scrollTo({
				y: Math.max(0, sectionsTopRef.current + y - 12),
				animated: true,
			});
		}
	};

	const isTerms = selectedTab === "terms";

	return (
		<View className="flex-1 bg-background">
			<ThemedStatusBar />
			<MobileTopBar
				sector="LEGAL"
				dotColor={isTerms ? "#FF2A00" : "#00FF66"}
				showBackButton={true}
				onBackPress={handleBack}
			/>

			<View className="border-b-2 border-border bg-card px-4 py-2.5">
				<View className="flex-row border-2 border-border bg-surface">
					<Pressable
						accessibilityRole="tab"
						accessibilityState={{ selected: isTerms }}
						onPress={() => handleSwitchTab("terms")}
						className={`min-h-10 flex-1 items-center justify-center border-r-2 border-border py-2 ${
							isTerms ? "bg-primary" : "bg-surface"
						}`}>
						<Text
							className={`font-bold text-xs tracking-wider uppercase ${
								isTerms
									? "text-primary-foreground"
									: "text-foreground"
							}`}>
							TERMS OF SERVICE
						</Text>
					</Pressable>

					<Pressable
						accessibilityRole="tab"
						accessibilityState={{ selected: !isTerms }}
						onPress={() => handleSwitchTab("privacy")}
						className={`min-h-10 flex-1 items-center justify-center py-2 ${
							!isTerms ? "bg-primary" : "bg-surface"
						}`}>
						<Text
							className={`font-bold text-xs tracking-wider uppercase ${
								!isTerms
									? "text-primary-foreground"
									: "text-foreground"
							}`}>
							PRIVACY POLICY
						</Text>
					</Pressable>
				</View>
			</View>

			<ScrollView
				ref={scrollRef}
				className="flex-1"
				contentContainerStyle={{
					paddingTop: 20,
					paddingBottom: insets.bottom + 32,
					paddingHorizontal: 20,
					maxWidth: 672,
					width: "100%",
					alignSelf: "center",
				}}
				showsVerticalScrollIndicator={false}>
				<View className="pb-6">
					<Text className="font-display text-4xl leading-none tracking-tight text-foreground uppercase">
						{activeDocument.title}
					</Text>

					<View className="mt-3 flex-row flex-wrap items-center gap-2">
						<View className="border-2 border-border bg-surface px-2.5 py-1">
							<Text className="font-bold text-xs tracking-wider text-foreground uppercase">
								{activeDocument.version}
							</Text>
						</View>
						<Text className="font-mono text-xs text-muted-foreground uppercase">
							UPDATED {activeDocument.lastUpdated}
						</Text>
					</View>

					<Text className="mt-3 font-mono text-sm leading-relaxed text-muted-foreground">
						{activeDocument.subtitle}
					</Text>
				</View>

				<View className="mb-7 border-2 border-border bg-card p-3.5 shadow-neo-xs">
					<Text className="mb-2.5 font-bold text-xs tracking-wider text-muted-foreground uppercase">
						SECTIONS
					</Text>
					<View className="gap-1.5">
						{activeDocument.sections.map((section) => (
							<Pressable
								key={section.id}
								accessibilityRole="button"
								onPress={() => handleJumpToSection(section.id)}
								className="min-h-9 flex-row items-center gap-2.5 py-1 active:opacity-70">
								<Text className="font-bold text-xs text-destructive tabular-nums">
									{section.id}
								</Text>
								<Text
									numberOfLines={1}
									className="flex-1 font-mono text-sm text-foreground">
									{stripSectionPrefix(section.title)}
								</Text>
							</Pressable>
						))}
					</View>
				</View>

				<View
					onLayout={(e) => {
						sectionsTopRef.current = e.nativeEvent.layout.y;
					}}>
					{activeDocument.sections.map((section) => (
						<View
							key={section.id}
							onLayout={(e) => {
								sectionOffsetsRef.current[section.id] =
									e.nativeEvent.layout.y;
							}}
							className="border-t-2 border-border pt-5 pb-7">
							<View className="mb-3.5 flex-row items-center gap-2.5">
								<View className="border-2 border-border bg-primary px-2 py-0.5">
									<Text className="font-bold text-xs text-primary-foreground tabular-nums">
										{section.id}
									</Text>
								</View>
								<Text className="flex-1 font-display text-lg leading-tight tracking-tight text-foreground uppercase">
									{stripSectionPrefix(section.title)}
								</Text>
							</View>

							<View className="gap-3">
								{section.clauses.map((clause, idx) => (
									<ClauseBlock key={idx} clause={clause} />
								))}
							</View>
						</View>
					))}
				</View>

				<View className="border-t-2 border-border pt-6">
					<Text className="mb-3 font-bold text-xs tracking-wider text-muted-foreground uppercase">
						QUESTIONS OR REQUESTS
					</Text>
					<Pressable
						accessibilityRole="link"
						accessibilityLabel="Email support@impulse.rocks"
						onPress={() =>
							void Linking.openURL("mailto:support@impulse.rocks")
						}
						className="min-h-12 flex-row items-center justify-between border-2 border-border bg-surface px-4 py-3 shadow-neo-xs active:bg-secondary">
						<View className="flex-row items-center gap-2.5">
							<Mail
								size={16}
								color={themeColors.foreground}
								strokeWidth={2.3}
							/>
							<Text className="font-mono text-sm text-foreground">
								support@impulse.rocks
							</Text>
						</View>
						<ArrowUpRight
							size={16}
							color={themeColors.foreground}
							strokeWidth={2.4}
						/>
					</Pressable>

					{!isTerms ? (
						<Pressable
							accessibilityRole="link"
							accessibilityLabel="Open Philippine National Privacy Commission website"
							onPress={() =>
								void Linking.openURL("https://privacy.gov.ph/")
							}
							className="mt-2.5 min-h-11 flex-row items-center justify-between border-2 border-border bg-card px-4 py-2.5 active:bg-secondary">
							<Text className="font-mono text-sm text-muted-foreground">
								National Privacy Commission (privacy.gov.ph)
							</Text>
							<ArrowUpRight
								size={15}
								color={themeColors.mutedForeground}
								strokeWidth={2.3}
							/>
						</Pressable>
					) : null}
				</View>
			</ScrollView>
		</View>
	);
}
