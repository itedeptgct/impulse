import { UpdateNoticeBar, type UpdateNoticeVariant } from "./UpdateNoticeBar";
import { useOtaUpdate, type UseOtaUpdateResult } from "./useOtaUpdate";

export interface OtaUpdateBannerProps {
	otaState?: UseOtaUpdateResult;
	variant?: UpdateNoticeVariant;
	bottomInset?: number;
	className?: string;
}

export function OtaUpdateBanner({
	otaState,
	variant = "dock",
	bottomInset = 0,
	className,
}: OtaUpdateBannerProps) {
	const fallbackState = useOtaUpdate();
	const { isUpdateReady, isApplying, applyUpdate, dismiss } =
		otaState ?? fallbackState;

	if (!isUpdateReady) {
		return null;
	}

	return (
		<UpdateNoticeBar
			variant={variant}
			tone={isApplying ? "yellow" : "green"}
			icon="restart"
			label={isApplying ? "Restarting..." : "Update Impulse"}
			meta={isApplying ? "WAIT" : "OTA"}
			isLoading={isApplying}
			dismissDisabled={isApplying}
			bottomInset={bottomInset}
			onPress={() => {
				void applyUpdate();
			}}
			onDismiss={dismiss}
			accessibilityLabel="Restart to apply update"
			dismissAccessibilityLabel="Dismiss update banner"
			className={className}
		/>
	);
}
