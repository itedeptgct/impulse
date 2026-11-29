import { LegalDocumentView } from "@/features/legal/components/LegalDocumentView";
import { PRIVACY_POLICY } from "@/features/legal/constants";

export default function PrivacyScreen() {
	return <LegalDocumentView document={PRIVACY_POLICY} activeTab="privacy" />;
}
