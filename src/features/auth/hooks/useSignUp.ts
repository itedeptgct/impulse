import { useMutation } from "@tanstack/react-query";

import { signUp } from "../api";

export function useSignUp() {
	return useMutation({
		mutationFn: ({
			username,
			displayName,
			firstName,
			lastName,
			email,
			password,
		}: {
			username: string;
			displayName?: string;
			firstName?: string;
			lastName?: string;
			email: string;
			password: string;
		}) =>
			signUp(username, email, password, displayName, firstName, lastName),
	});
}
