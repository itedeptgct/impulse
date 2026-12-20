import { Platform } from "react-native";

import { formatReleaseAssetSize } from "./github-release";
import { UpdateNoticeBar, type UpdateNoticeVariant } from "./UpdateNoticeBar";
import {
	useGitHubReleaseUpdate,
	type UseGitHubReleaseUpdateResult,
} from "./useGitHubReleaseUpdate";

export interface GitHubReleaseBannerProps {
	releaseState?: UseGitHubReleaseUpdateResult;
	variant?: UpdateNoticeVariant;
	bottomInset?: number;
	className?: string;
}

export function GitHubReleaseBanner({
	releaseState,
	variant = "dock",
	bottomInset = 0,
	className,
}: GitHubReleaseBannerProps) {
	const fallbackState = useGitHubReleaseUpdate(!releaseState);
	const {
		update,
		isVisible,
		downloadStatus,
		downloadProgress,
		isInstalling,
		dismiss,
		openDownload,
	} = releaseState ?? fallbackState;

	if (Platform.OS === "web" || !isVisible || !update) {
		return null;
	}

	const isNightly = update.channel === "nightly";
	const fallbackMeta =
		formatReleaseAssetSize(update.assetSizeBytes) ?? update.versionLabel;

	const isDownloading = downloadStatus === "downloading";
	const isReady = downloadStatus === "ready";
	const isError = downloadStatus === "error";

	const tone = isReady
		? isNightly
			? "yellow"
			: "green"
		: isNightly
			? "yellow"
			: "cyan";

	const label = isDownloading
		? "Downloading..."
		: isReady
			? isInstalling
				? "Opening..."
				: isNightly
					? "Install Nightly"
					: "Install Update"
			: isError
				? "Retry Update"
				: isNightly
					? "Update Nightly"
					: "Update Impulse";

	const meta = isDownloading
		? downloadProgress !== null
			? `${downloadProgress}%`
			: fallbackMeta
		: isReady
			? isInstalling
				? "WAIT"
				: "READY"
			: fallbackMeta;

	const accessibilityLabel = isReady
		? "Install downloaded Impulse update"
		: isDownloading
			? "Downloading Impulse APK update"
			: "Download new GitHub release";

	return (
		<UpdateNoticeBar
			variant={variant}
			tone={tone}
			icon="download"
			label={label}
			meta={meta}
			progress={isDownloading ? downloadProgress : null}
			isLoading={isDownloading || isInstalling}
			dismissDisabled={isInstalling}
			bottomInset={bottomInset}
			onPress={() => {
				void openDownload();
			}}
			onDismiss={() => {
				void dismiss();
			}}
			accessibilityLabel={accessibilityLabel}
			dismissAccessibilityLabel="Dismiss release update notice"
			className={className}
		/>
	);
}
