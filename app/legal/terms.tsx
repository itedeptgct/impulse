import { LegalDocumentView } from "@/features/legal/components/LegalDocumentView";
import { TERMS_OF_SERVICE } from "@/features/legal/constants";

export default function TermsScreen() {
	return <LegalDocumentView document={TERMS_OF_SERVICE} activeTab="terms" />;
}
