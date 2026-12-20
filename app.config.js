const fs = require("node:fs");
const path = require("node:path");

const BASE_VERSION = "1.2.3";
const RUNTIME_VERSION = process.env.IMPULSE_RUNTIME_VERSION?.trim() || "1.2";
const IS_DEV = process.env.APP_VARIANT === "development";
const APP_VERSION = process.env.IMPULSE_APP_VERSION?.trim() || BASE_VERSION;
const ANDROID_PACKAGE = IS_DEV
	? "com.janleigh.impulse.dev"
	: "com.janleigh.impulse";
const APP_LINK_DOMAIN =
	process.env.EXPO_PUBLIC_APP_LINK_DOMAIN?.trim() ||
	(IS_DEV ? "preview.impulse.rocks" : "impulse.rocks");

function resolveGoogleServicesFile(packageName) {
	const googleServicesPath =
		process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json";
	const resolvedPath = path.resolve(__dirname, googleServicesPath);

	if (!fs.existsSync(resolvedPath)) {
		return IS_DEV ? undefined : googleServicesPath;
	}

	try {
		const raw = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
		const clients = Array.isArray(raw?.client) ? raw.client : [];
		const hasMatchingClient = clients.some(
			(client) =>
				client?.client_info?.android_client_info?.package_name ===
				packageName,
		);

		if (hasMatchingClient) {
			return googleServicesPath;
		}
	} catch {
		return IS_DEV ? undefined : googleServicesPath;
	}

	return IS_DEV ? undefined : googleServicesPath;
}

module.exports = {
	expo: {
		name: IS_DEV ? "Impulse (Dev)" : "Impulse",
		slug: "impulse",
		scheme: IS_DEV ? "impulse-dev" : "impulse",
		version: APP_VERSION,
		orientation: "portrait",
		icon: "./assets/icon.png",
		userInterfaceStyle: "automatic",
		android: {
			googleServicesFile: resolveGoogleServicesFile(ANDROID_PACKAGE),
			predictiveBackGestureEnabled: false,
			package: ANDROID_PACKAGE,
			permissions: [
				"android.permission.RECORD_AUDIO",
				"android.permission.POST_NOTIFICATIONS",
				"android.permission.REQUEST_INSTALL_PACKAGES",
			],
			intentFilters: [
				{
					action: "VIEW",
					autoVerify: true,
					data: [
						{
							scheme: "https",
							host: APP_LINK_DOMAIN,
							pathPrefix: "/post",
						},
					],
					category: ["BROWSABLE", "DEFAULT"],
				},
			],
		},
		web: {
			bundler: "metro",
			output: "single",
			favicon: "./assets/icon.png",
		},
		plugins: [
			[
				"expo-dev-client",
				{
					addGeneratedScheme: IS_DEV,
				},
			],
			"expo-router",
			"expo-status-bar",
			"expo-image",
			"expo-video",
			[
				"expo-image-picker",
				{
					photosPermission:
						"Allow Impulse to access your photos and videos so you can attach media to posts and messages.",
					cameraPermission:
						"Allow Impulse to use your camera so you can take photos for posts and messages.",
				},
			],
			[
				"expo-font",
				{
					fonts: [
						"./assets/fonts/Ndot57-Regular.otf",
						"./assets/fonts/Ndot57Caps-Regular.otf",
					],
				},
			],
			"expo-web-browser",
			[
				"expo-splash-screen",
				{
					backgroundColor: "#FAF9F5",
					image: "./assets/icon.png",
					imageWidth: 220,
					resizeMode: "contain",
					dark: {
						backgroundColor: "#0A0A0A",
						image: "./assets/icon.png",
					},
				},
			],
			[
				"expo-build-properties",
				{
					android: {
						buildArchs: ["arm64-v8a", "armeabi-v7a"],
					},
				},
			],
			"expo-sharing",
			[
				"expo-media-library",
				{
					photosPermission: "Allow Impulse to access your photos.",
					savePhotosPermission:
						"Allow Impulse to save photos and videos to your library.",
					isAccessMediaLocationEnabled: false,
					granularPermissions: ["photo", "video"],
				},
			],
			[
				"expo-notifications",
				{
					icon: "./assets/notification-icon.png",
					color: "#FF2A00",
					defaultChannel: "default",
				},
			],
			"@react-native-community/datetimepicker",
		],
		extra: {
			appVariant: IS_DEV ? "development" : "production",
			router: {},
			eas: {
				projectId: "9a4799d7-c269-4a7c-93b8-09fec77e0b50",
			},
		},
		owner: "janleigh",
		runtimeVersion: RUNTIME_VERSION,
		updates: {
			enabled: true,
			checkAutomatically: "ON_LOAD",
			fallbackToCacheTimeout: 0,
			url: "https://u.expo.dev/9a4799d7-c269-4a7c-93b8-09fec77e0b50",
		},
	},
};
