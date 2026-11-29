import { useMutation } from "@tanstack/react-query";

import { updateRecoveredPassword } from "../api";

export function useUpdatePassword() {
	return useMutation({
		mutationFn: (newPassword: string) =>
			updateRecoveredPassword(newPassword),
	});
}
