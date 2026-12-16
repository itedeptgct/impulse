import { Skeleton } from "panelui-native";
import { View } from "react-native";

export function FeedSkeleton({
	count = 3,
	fullBleed = false,
}: {
	count?: number;
	fullBleed?: boolean;
}) {
	if (fullBleed) {
		return (
			<View className="gap-0 py-0">
				{Array.from({ length: count }, (_, idx) => (
					<View
						key={idx}
						className="border-b-2 border-border bg-surface">
						<View className="flex-row items-center justify-between px-4 pt-3.5 pb-2">
							<View className="flex-row items-center gap-2.5">
								<Skeleton
									label={
										idx === 0 ? "Loading feed" : undefined
									}
									className="size-9 border-2 border-border bg-secondary"
								/>
								<View className="gap-1">
									<Skeleton className="h-3 w-24 bg-secondary" />
									<Skeleton className="h-2.5 w-16 bg-secondary" />
								</View>
							</View>
							<Skeleton className="size-9 border border-border bg-secondary" />
						</View>

						<View className="px-4 pt-1 pb-3.5">
							<Skeleton className="mb-2 h-6 w-4/5 bg-secondary" />
							<Skeleton className="mb-3 h-6 w-3/5 bg-secondary" />

							<Skeleton className="mb-1.5 h-3.5 w-full bg-secondary" />
							<Skeleton className="mb-1.5 h-3.5 w-11/12 bg-secondary" />
							<Skeleton className="mb-3 h-3.5 w-3/4 bg-secondary" />

							<View className="flex-row gap-1.5">
								<Skeleton className="h-5 w-16 border border-border bg-secondary" />
								<Skeleton className="h-5 w-20 border border-border bg-secondary" />
							</View>
						</View>

						<View className="flex-row items-center justify-between border-t border-border bg-card px-4 py-2">
							<Skeleton className="h-9 w-28 border border-border bg-secondary" />
							<View className="flex-row items-center gap-2">
								<Skeleton className="h-9 w-14 border border-border bg-secondary" />
								<Skeleton className="size-9 border border-border bg-secondary" />
								<Skeleton className="size-9 border border-border bg-secondary" />
							</View>
						</View>
					</View>
				))}
			</View>
		);
	}

	return (
		<View className="gap-6 py-2">
			{Array.from({ length: count }, (_, idx) => (
				<View key={idx} className="shadow-neo">
					<View className="flex-row items-center justify-between border-2 border-b-0 border-border bg-neo-surface-active px-3 py-2">
						<View className="flex-row items-center gap-2">
							<Skeleton
								label={idx === 0 ? "Loading feed" : undefined}
								className="size-6 border border-border bg-secondary"
							/>
							<Skeleton className="h-3.5 w-28 bg-secondary" />
						</View>
						<Skeleton className="h-3 w-12 bg-secondary" />
					</View>

					<View className="border-2 border-border bg-surface p-4">
						<Skeleton className="mb-2 h-6 w-4/5 bg-secondary" />
						<Skeleton className="mb-3.5 h-6 w-3/5 bg-secondary" />

						<Skeleton className="mb-1.5 h-3.5 w-full bg-secondary" />
						<Skeleton className="mb-1.5 h-3.5 w-11/12 bg-secondary" />
						<Skeleton className="mb-3.5 h-3.5 w-3/4 bg-secondary" />

						<View className="mb-3 flex-row gap-1.5">
							<Skeleton className="h-5 w-16 border border-border bg-secondary" />
							<Skeleton className="h-5 w-20 border border-border bg-secondary" />
						</View>

						<View className="mt-1 flex-row items-center justify-between border-t border-border/20 pt-3">
							<Skeleton className="h-9 w-28 border-2 border-border bg-secondary" />
							<View className="flex-row items-center gap-2">
								<Skeleton className="h-9 w-16 border-2 border-border bg-secondary" />
								<Skeleton className="size-9 border-2 border-border bg-secondary" />
							</View>
						</View>
					</View>
				</View>
			))}
		</View>
	);
}
