import { z } from "zod";

import { isReservedUsername } from "@/features/posts/utils/mentions";

export const signInSchema = z.object({
	email: z
		.string()
		.trim()
		.min(1, "Please enter your email address.")
		.email("Please enter a valid email address."),
	password: z.string().min(1, "Please enter your password."),
});

export type SignInInput = z.infer<typeof signInSchema>;

export const accountTypeSchema = z.enum(["student", "instructor"]);

export type AccountTypeInput = z.infer<typeof accountTypeSchema>;

export const legalNameSchema = z
	.string()
	.trim()
	.min(2, "Name must be at least 2 characters.")
	.max(50, "Name must be 50 characters or less.");

export const signUpIdentitySchema = z.object({
	accountType: accountTypeSchema,
	firstName: legalNameSchema,
	lastName: legalNameSchema,
	displayName: z
		.string()
		.trim()
		.min(2, "Display name must be at least 2 characters."),
	username: z
		.string()
		.trim()
		.min(2, "Username must be at least 2 characters.")
		.max(20, "Username must be 20 characters or less.")
		.regex(
			/^[a-zA-Z0-9_]+$/,
			"Username can only contain letters, numbers, and underscores.",
		)
		.refine(
			(val) => !isReservedUsername(val),
			"This username is reserved for a special mention.",
		),
});

export type SignUpIdentityInput = z.infer<typeof signUpIdentitySchema>;

export const signUpCredentialsSchema = z
	.object({
		email: z
			.string()
			.trim()
			.min(1, "Please enter your email address.")
			.email("Please enter a valid email address."),
		password: z
			.string()
			.trim()
			.min(8, "Password must be at least 8 characters long.")
			.regex(/[a-zA-Z]/, "Password must contain at least one letter.")
			.regex(/[0-9]/, "Password must contain at least one number.")
			.regex(
				/[^a-zA-Z0-9]/,
				"Password must contain at least one special character.",
			),
		confirmPassword: z
			.string()
			.trim()
			.min(1, "Please confirm your password."),
	})
	.refine((data) => data.password === data.confirmPassword, {
		message: "Passwords do not match.",
		path: ["confirmPassword"],
	});

export type SignUpCredentialsInput = z.infer<typeof signUpCredentialsSchema>;

export const resubmitVerificationSchema = z.object({
	requestedAccountType: accountTypeSchema,
	firstName: legalNameSchema,
	lastName: legalNameSchema,
});

export type ResubmitVerificationInput = z.infer<
	typeof resubmitVerificationSchema
>;

export const idDocumentSchema = z.object({
	uri: z.string().min(1, "Document image URI is required."),
	width: z.number().optional(),
	height: z.number().optional(),
	fileName: z.string().nullable().optional(),
	fileSize: z.number().optional(),
});

export type IdDocumentInput = z.infer<typeof idDocumentSchema>;

export const forgotPasswordSchema = z.object({
	email: z
		.string()
		.trim()
		.min(1, "Please enter your email address.")
		.email("Please enter a valid email address."),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
	.object({
		password: z
			.string()
			.trim()
			.min(8, "Password must be at least 8 characters long.")
			.regex(/[a-zA-Z]/, "Password must contain at least one letter.")
			.regex(/[0-9]/, "Password must contain at least one number.")
			.regex(
				/[^a-zA-Z0-9]/,
				"Password must contain at least one special character.",
			),
		confirmPassword: z
			.string()
			.trim()
			.min(1, "Please confirm your password."),
	})
	.refine((data) => data.password === data.confirmPassword, {
		message: "Passwords do not match.",
		path: ["confirmPassword"],
	});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const usernameSchema = z
	.string()
	.trim()
	.min(1, "Username is required.")
	.max(20, "Username must be 20 characters or less.")
	.regex(
		/^[a-zA-Z0-9_]+$/,
		"Username can only contain letters, numbers, and underscores.",
	)
	.refine(
		(val) => !isReservedUsername(val),
		"This username is reserved for a special mention.",
	);

export const changeUsernameSchema = z.object({
	username: usernameSchema,
});

export type ChangeUsernameInput = z.infer<typeof changeUsernameSchema>;

export const changeEmailSchema = z.object({
	currentPassword: z.string().min(1, "Current password is required."),
	newEmail: z
		.string()
		.trim()
		.min(1, "Please enter your email address.")
		.email("Please enter a valid email address."),
});

export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;

export const changePasswordSchema = z
	.object({
		currentPassword: z.string().min(1, "Current password is required."),
		newPassword: z
			.string()
			.trim()
			.min(8, "Password must be at least 8 characters long.")
			.regex(/[a-zA-Z]/, "Password must contain at least one letter.")
			.regex(/[0-9]/, "Password must contain at least one number.")
			.regex(
				/[^a-zA-Z0-9]/,
				"Password must contain at least one special character.",
			),
		confirmPassword: z
			.string()
			.trim()
			.min(1, "Please confirm your password."),
	})
	.refine((data) => data.newPassword === data.confirmPassword, {
		message: "Passwords do not match.",
		path: ["confirmPassword"],
	});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
