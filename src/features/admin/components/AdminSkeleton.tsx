import { Skeleton } from "panelui-native";
import { View } from "react-native";

export function AdminSkeleton() {
	return (
		<View className="flex-1 bg-background">
			<View className="border-b-2 border-border bg-card px-4 py-3">
				<View className="flex-row items-center justify-between">
					<View className="flex-row items-center gap-3">
						<Skeleton
							label="Loading admin panel"
							className="h-6 w-36 border-2 border-border bg-secondary"
						/>
						<Skeleton className="h-5 w-16 border-2 border-border bg-secondary" />
					</View>
					<View className="flex-row items-center gap-2">
						<Skeleton className="h-9 w-24 border-2 border-border bg-secondary" />
						<Skeleton className="size-9 border-2 border-border bg-secondary" />
					</View>
				</View>
			</View>

			<View className="flex-1 px-4 py-6">
				<View className="mb-6">
					<Skeleton className="h-7 w-60 border-2 border-border bg-secondary" />
					<Skeleton className="mt-2 h-4 w-80 border-2 border-border bg-secondary" />
				</View>

				<View className="mb-6 gap-3">
					{[
						[1, 2],
						[3, 4],
					].map((row, rowIdx) => (
						<View key={rowIdx} className="flex-row gap-3">
							{row.map((i) => (
								<View
									key={i}
									className="flex-1 border-2 border-border bg-card p-3.5 shadow-neo-sm">
									<Skeleton className="h-3.5 w-20 bg-secondary" />
									<Skeleton className="mt-3 h-7 w-14 bg-secondary" />
									<Skeleton className="mt-2 h-3 w-24 bg-secondary" />
								</View>
							))}
						</View>
					))}
				</View>

				<View className="mb-6 gap-3">
					<Skeleton className="h-10 w-full border-2 border-border bg-card" />
					<View className="flex-row items-center gap-2">
						<Skeleton className="h-8 w-24 border-2 border-border bg-secondary" />
						<Skeleton className="h-8 w-24 border-2 border-border bg-secondary" />
						<Skeleton className="h-8 w-24 border-2 border-border bg-secondary" />
					</View>
				</View>

				<View className="gap-3">
					{[1, 2, 3].map((i) => (
						<View
							key={i}
							className="border-2 border-border bg-card p-4 shadow-neo-sm">
							<View className="flex-row items-center gap-3">
								<Skeleton className="size-11 border-2 border-border bg-secondary" />
								<View className="flex-1 gap-2">
									<Skeleton className="h-4 w-36 bg-secondary" />
									<Skeleton className="h-3 w-48 bg-secondary" />
								</View>
							</View>
						</View>
					))}
				</View>
			</View>
		</View>
	);
}
