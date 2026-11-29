import { MessageSquarePlus, SearchX, Users } from "lucide-react-native";
import { Text, View } from "react-native";

import { NeoButton } from "@/components/ui";

interface InboxEmptyStateProps {
	onNewMessage: () => void;
	hasSearchQuery?: boolean;
	activeFilter?: "all" | "unread" | "groups";
	onClearFilter?: () => void;
}

export function InboxEmptyState({
	onNewMessage,
	hasSearchQuery = false,
	activeFilter = "all",
	onClearFilter,
}: InboxEmptyStateProps) {
	const isFiltered = hasSearchQuery || activeFilter !== "all";

	const Icon = hasSearchQuery
		? SearchX
		: activeFilter === "groups"
			? Users
			: MessageSquarePlus;

	const title = hasSearchQuery
		? "NO MATCHING CHATS"
		: activeFilter === "unread"
			? "ALL CAUGHT UP"
			: activeFilter === "groups"
				? "NO GROUP CHATS YET"
				: "START A CONVERSATION";

	const description = hasSearchQuery
		? "Try searching another name, @handle, or message keyword."
		: activeFilter === "unread"
			? "You have no unread conversations right now."
			: activeFilter === "groups"
				? "Create a group chat to coordinate with classmates or project teams."
				: "Message any verified student directly or start a group chat.";

	return (
		<View className="flex-1 items-center justify-center px-6 py-14">
			<View className="w-full max-w-md items-center border-2 border-border bg-card p-6 shadow-neo">
				<View className="size-14 items-center justify-center border-2 border-border bg-surface shadow-neo-xs">
					<Icon size={26} color="#000000" strokeWidth={2.2} />
				</View>

				<Text className="mt-4 text-center font-display text-2xl tracking-tight text-foreground uppercase">
					{title}
				</Text>
				<Text className="mt-2 text-center font-mono text-xs leading-relaxed text-muted-foreground">
					{description}
				</Text>

				{isFiltered && onClearFilter ? (
					<NeoButton
						variant="outline"
						size="md"
						className="mt-5 h-12 w-full bg-surface"
						onPress={onClearFilter}>
						SHOW ALL CONVERSATIONS
					</NeoButton>
				) : (
					<NeoButton
						variant="primary"
						size="md"
						className="mt-5 h-12 w-full"
						onPress={onNewMessage}>
						NEW MESSAGE
					</NeoButton>
				)}
			</View>
		</View>
	);
}
