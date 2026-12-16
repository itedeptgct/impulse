import { useLocalSearchParams } from "expo-router";

import { ChatThreadView } from "@/features/messages/components/ChatThreadView";
import { MessagesWorkspace } from "@/features/messages/components/MessagesWorkspace";
import { useResponsiveLayout } from "@/lib/responsive";

export default function ChatThreadScreen() {
	const { id, jumpTo } = useLocalSearchParams<{
		id: string;
		jumpTo?: string | string[];
	}>();
	const conversationId = Array.isArray(id) ? id[0] : id;
	const jumpToMessageId = Array.isArray(jumpTo) ? jumpTo[0] : jumpTo;
	const { isDesktopWeb } = useResponsiveLayout();

	if (isDesktopWeb) {
		return (
			<MessagesWorkspace
				initialConversationId={conversationId}
				initialJumpTo={jumpToMessageId}
			/>
		);
	}

	return (
		<ChatThreadView
			conversationId={conversationId}
			jumpToMessageId={jumpToMessageId}
		/>
	);
}
