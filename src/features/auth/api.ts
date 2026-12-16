import { deleteOwnR2Objects, uploadToR2 } from "@lib/r2-storage";
import { supabase } from "@lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { GuildId } from "@/features/guilds/types";
import { unregisterPushTokenAsync } from "@/features/notifications/push";
import { isReservedUsername } from "@/features/posts/utils/mentions";

import { useAuthStore } from "./store";
import type { AccountType, IdVerification, Profile } from "./types";
import {
	parseAuthCallbackUrl,
	resolveAuthCallbackUrl,
} from "./utils/callback-url";
import {
	getContentTypeFromExtension,
	readUriAsBinary,
} from "./utils/upload-utils";

export { getContentTypeFromExtension, readUriAsBinary };

export async function signIn(email: string, password: string) {
	const { data, error } = await supabase.auth.signInWithPassword({
		email: email,
		password: password,
	});
	if (error) throw error;
	return data;
}

export async function signUp(
	username: string,
	email: string,
	password: string,
	displayName?: string,
	firstName?: string,
	lastName?: string,
) {
	const normalizedUsername = username.toLowerCase().trim();
	const trimmedDisplayName = (displayName || username).trim();
	const trimmedFirstName = firstName?.trim();
	const trimmedLastName = lastName?.trim();

	const { data, error } = await supabase.auth.signUp({
		email: email,
		password: password,
		options: {
			data: {
				username: normalizedUsername,
				display_name: trimmedDisplayName,
				...(trimmedFirstName ? { first_name: trimmedFirstName } : {}),
				...(trimmedLastName ? { last_name: trimmedLastName } : {}),
			},
		},
	});

	if (error) throw error;
	return data;
}

export async function signOut() {
	useAuthStore.getState().markManualSignOut();
	try {
		const currentUserId = useAuthStore.getState().user?.id;
		const userId =
			currentUserId ?? (await supabase.auth.getUser()).data.user?.id;
		if (userId) {
			await unregisterPushTokenAsync(userId);
		}
	} catch (e) {
		console.warn("Failed to unregister push token during sign out:", e);
	}
	const { error } = await supabase.auth.signOut({ scope: "local" });
	if (error) throw error;
}

export function getAuthCallbackUrl(): string {
	let platformOS = "native";
	let executionEnvironment: string | null = null;
	let configScheme: string | string[] | null = null;
	let fallbackUrl: string | null = null;

	try {
		const { Platform } = require("react-native");
		platformOS = Platform?.OS ?? "native";
	} catch {}

	try {
		const Constants = require("expo-constants").default;
		executionEnvironment = Constants?.executionEnvironment ?? null;
		configScheme = Constants?.expoConfig?.scheme ?? null;
	} catch {}

	try {
		const Linking = require("expo-linking");
		fallbackUrl = Linking.createURL("auth/callback");
	} catch {}

	return resolveAuthCallbackUrl({
		platformOS,
		executionEnvironment,
		configScheme,
		fallbackUrl,
	});
}

export async function resetPasswordForEmail(email: string) {
	const redirectTo = getAuthCallbackUrl();
	const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
		redirectTo,
	});
	if (error) throw error;
	return data;
}

export async function handleAuthCallbackUrl(url: string) {
	const parsed = parseAuthCallbackUrl(url);

	if (parsed.error) {
		throw new Error(parsed.error);
	}

	if (parsed.code) {
		const { data, error } = await supabase.auth.exchangeCodeForSession(
			parsed.code,
		);
		if (error) throw error;
		return {
			...data,
			type: parsed.type,
			message: parsed.message,
			isRecovery: parsed.isRecovery,
			isEmailChange: parsed.isEmailChange,
		};
	}

	if (parsed.tokenHash && parsed.otpType) {
		const { data, error } = await supabase.auth.verifyOtp({
			token_hash: parsed.tokenHash,
			type: parsed.otpType,
		});
		if (error) throw error;
		return {
			...data,
			type: parsed.type,
			message: parsed.message,
			isRecovery: parsed.isRecovery,
			isEmailChange: parsed.isEmailChange,
		};
	}

	if (parsed.accessToken && parsed.refreshToken) {
		const { data, error } = await supabase.auth.setSession({
			access_token: parsed.accessToken,
			refresh_token: parsed.refreshToken,
		});
		if (error) throw error;
		return {
			...data,
			type: parsed.type,
			message: parsed.message,
			isRecovery: parsed.isRecovery,
			isEmailChange: parsed.isEmailChange,
		};
	}

	const { data: sessionData, error: sessionError } =
		await supabase.auth.getSession();
	if (sessionError) throw sessionError;

	if (parsed.message) {
		return {
			...sessionData,
			type: parsed.type,
			message: parsed.message,
			isRecovery: parsed.isRecovery,
			isEmailChange: parsed.isEmailChange,
		};
	}

	if (!sessionData.session) {
		throw new Error(
			"This link is invalid or has expired. Please request a new one.",
		);
	}
	return {
		...sessionData,
		type: parsed.type,
		message: parsed.message,
		isRecovery: parsed.isRecovery,
		isEmailChange: parsed.isEmailChange,
	};
}

export async function syncPrivateProfileEmail(
	userId: string,
	email: string,
): Promise<void> {
	const normalized = email.trim().toLowerCase();
	if (!userId || !normalized) return;
	try {
		await supabase
			.from("private_profiles")
			.upsert({ user_id: userId, email: normalized });
	} catch (err) {
		console.warn("Failed to sync private profile email:", err);
	}
}

export async function updatePrivateProfileNames(
	userId: string,
	firstName: string,
	lastName: string,
): Promise<void> {
	const trimmedFirstName = firstName.trim();
	const trimmedLastName = lastName.trim();

	const { data, error } = await supabase
		.from("private_profiles")
		.update({
			first_name: trimmedFirstName,
			last_name: trimmedLastName,
		})
		.eq("user_id", userId)
		.select("user_id")
		.maybeSingle();

	if (error) throw error;
	if (data) return;

	const { data: authData } = await supabase.auth.getUser();
	const email =
		authData?.user?.id === userId
			? authData.user.email?.trim().toLowerCase()
			: undefined;

	if (!email) {
		throw new Error(
			"Unable to update legal name because private profile record is missing.",
		);
	}

	const { error: upsertError } = await supabase
		.from("private_profiles")
		.upsert(
			{
				user_id: userId,
				email,
				first_name: trimmedFirstName,
				last_name: trimmedLastName,
			},
			{ onConflict: "user_id" },
		);

	if (upsertError) throw upsertError;
}

export async function updateRecoveredPassword(
	newPassword: string,
): Promise<void> {
	const trimmed = newPassword.trim();
	if (!trimmed || trimmed.length < 8) {
		throw new Error("New password must be at least 8 characters long.");
	}

	const { error } = await supabase.auth.updateUser({
		password: trimmed,
	});

	if (error) {
		throw error;
	}
}

export async function uploadIdDocument(
	userId: string,
	uri: string,
	originalName?: string | null,
): Promise<string> {
	const extFromName = originalName?.split(".").pop()?.toLowerCase();
	const extFromUri = uri.split("?")[0].split(".").pop()?.toLowerCase();
	const extension =
		(extFromName && extFromName.length <= 5 ? extFromName : null) ||
		(extFromUri && extFromUri.length <= 5 ? extFromUri : null) ||
		"jpg";
	const filePath = `${userId}/${Date.now()}.${extension}`;
	const contentType = getContentTypeFromExtension(extension);

	const { data: binaryData } = await readUriAsBinary(uri, contentType);

	const { path } = await uploadToR2(
		"id-documents",
		filePath,
		binaryData,
		contentType,
	);
	return path;
}

export async function uploadAvatar(
	userId: string,
	uri: string,
	originalName?: string | null,
): Promise<string> {
	const extFromName = originalName?.split(".").pop()?.toLowerCase();
	const extFromUri = uri.split("?")[0].split(".").pop()?.toLowerCase();
	const extension =
		(extFromName && extFromName.length <= 5 ? extFromName : null) ||
		(extFromUri && extFromUri.length <= 5 ? extFromUri : null) ||
		"jpg";
	const filePath = `${userId}/${Date.now()}.${extension}`;
	const contentType = getContentTypeFromExtension(extension);

	const { data: binaryData } = await readUriAsBinary(uri, contentType);

	const { publicUrl } = await uploadToR2(
		"avatars",
		filePath,
		binaryData,
		contentType,
	);
	if (!publicUrl) {
		throw new Error("Avatar upload did not return a public URL");
	}
	return publicUrl;
}

export async function uploadBanner(
	userId: string,
	uri: string,
	originalName?: string | null,
): Promise<string> {
	const extFromName = originalName?.split(".").pop()?.toLowerCase();
	const extFromUri = uri.split("?")[0].split(".").pop()?.toLowerCase();
	const extension =
		(extFromName && extFromName.length <= 5 ? extFromName : null) ||
		(extFromUri && extFromUri.length <= 5 ? extFromUri : null) ||
		"jpg";
	const filePath = `${userId}/banner-${Date.now()}.${extension}`;
	const contentType = getContentTypeFromExtension(extension);

	const { data: binaryData } = await readUriAsBinary(uri, contentType);

	const { publicUrl } = await uploadToR2(
		"avatars",
		filePath,
		binaryData,
		contentType,
	);
	if (!publicUrl) {
		throw new Error("Banner upload did not return a public URL");
	}
	return publicUrl;
}

async function notifyAutoVerificationDecisionByEmail(
	verification: IdVerification,
): Promise<void> {
	if (
		verification.status !== "approved" &&
		verification.status !== "rejected"
	) {
		return;
	}

	try {
		const { error } = await supabase.functions.invoke(
			"send-verification-email",
			{
				body: {
					verificationId: verification.id,
					status: verification.status,
					rejectionReason: verification.rejection_reason ?? undefined,
				},
			},
		);

		if (error) {
			console.warn(
				`Failed to send auto-verification ${verification.status} email:`,
				error,
			);
		}
	} catch (err) {
		console.warn(
			`Failed to send auto-verification ${verification.status} email:`,
			err,
		);
	}
}

export async function createIdVerification(
	userId: string,
	documentUrl: string,
	requestedAccountType: AccountType = "student",
) {
	const { data, error } = await supabase
		.from("id_verifications")
		.insert({
			user_id: userId,
			document_url: documentUrl,
			requested_account_type: requestedAccountType,
			status: "pending",
		})
		.select()
		.single();

	if (error) throw error;
	const verification = data as IdVerification;

	if (
		verification.status === "approved" ||
		verification.status === "rejected"
	) {
		await notifyAutoVerificationDecisionByEmail(verification);
	}

	return verification;
}

export async function fetchUserProfile(
	userId: string,
): Promise<Profile | null> {
	let profile: Profile | null = null;
	try {
		const { data, error } = await supabase
			.from("profiles")
			.select("*")
			.eq("id", userId)
			.maybeSingle();

		if (error) throw error;
		profile = data as Profile | null;
		if (profile && typeof profile.karma !== "number") {
			profile.karma = 0;
		}
	} catch {}

	let privateEmail = "";
	let hasPrivateProfile = false;
	let privateFirstName: string | null = null;
	let privateLastName: string | null = null;
	try {
		const { data: privData } = await supabase
			.from("private_profiles")
			.select("email, first_name, last_name")
			.eq("user_id", userId)
			.maybeSingle();

		if (privData) {
			hasPrivateProfile = true;
			if (privData.email) {
				privateEmail = privData.email;
			}
			privateFirstName = privData.first_name ?? null;
			privateLastName = privData.last_name ?? null;
		}
	} catch {}

	if (!privateEmail) {
		try {
			const { data: authData } = await supabase.auth.getUser();
			if (authData?.user?.id === userId && authData.user.email) {
				privateEmail = authData.user.email;
			}
		} catch {}
	}

	let cachedProfile: Profile | null = null;
	try {
		const rawCached = await AsyncStorage.getItem(
			`impulse_profile_${userId}`,
		);
		if (rawCached) {
			cachedProfile = JSON.parse(rawCached);
		}
	} catch {}

	if (cachedProfile && !profile) {
		profile = cachedProfile;
	} else if (profile && cachedProfile) {
		profile = {
			...cachedProfile,
			...profile,
		};
	}

	let localGuild: string | null = null;
	try {
		localGuild = await AsyncStorage.getItem(`impulse_user_guild_${userId}`);
	} catch {}

	if (!localGuild) {
		try {
			const { data: sessionData } = await supabase.auth.getSession();
			localGuild =
				(sessionData?.session?.user?.user_metadata?.guild as string) ||
				null;
		} catch {}
	}

	if (profile) {
		if (typeof profile.karma !== "number") {
			profile.karma = cachedProfile?.karma ?? 0;
		}
		if (privateEmail) {
			profile.email = privateEmail;
		} else if (!profile.email) {
			profile.email = "";
		}
		if (hasPrivateProfile) {
			profile.first_name = privateFirstName;
			profile.last_name = privateLastName;
		} else {
			profile.first_name = profile.first_name ?? null;
			profile.last_name = profile.last_name ?? null;
		}
		if (!profile.guild && localGuild) {
			profile.guild = localGuild as any;
		}
		return profile;
	}

	if (localGuild) {
		return {
			id: userId,
			username: "member",
			display_name: "Member",
			email: privateEmail || "",
			first_name: privateFirstName,
			last_name: privateLastName,
			role: "user",
			guild: localGuild as any,
			karma: 0,
			created_at: new Date().toISOString(),
			updated_at: new Date().toISOString(),
		};
	}

	return null;
}

export async function fetchUserVerification(
	userId: string,
): Promise<IdVerification | null> {
	const { data, error } = await supabase
		.from("id_verifications")
		.select("*")
		.eq("user_id", userId)
		.order("created_at", { ascending: false })
		.limit(1)
		.maybeSingle();

	if (error) throw error;
	return data as IdVerification | null;
}

export async function updateUserProfile(
	userId: string,
	updates: Partial<Profile>,
): Promise<Profile> {
	const current = (await fetchUserProfile(userId)) || {
		id: userId,
		username: updates.username || "member",
		display_name: updates.display_name || "Member",
		email: updates.email || "",
		role: "user" as const,
		created_at: new Date().toISOString(),
		updated_at: new Date().toISOString(),
	};

	const updated: Profile = {
		...current,
		...updates,
		display_name:
			updates.display_name ||
			current.display_name ||
			current.username ||
			"Member",
		updated_at: new Date().toISOString(),
	};

	const { email: emailUpdate, ...profileUpdates } = updates;

	const { error: profileError } = await supabase
		.from("profiles")
		.update({
			...profileUpdates,
			updated_at: updated.updated_at,
		})
		.eq("id", userId);
	if (profileError) throw profileError;

	if (emailUpdate) {
		try {
			await supabase
				.from("private_profiles")
				.upsert({ user_id: userId, email: emailUpdate });
		} catch (err) {
			console.warn("Failed to update private profile email:", err);
		}
	}

	const { error: authError } = await supabase.auth.updateUser({
		data: {
			...profileUpdates,
		},
	});
	if (authError) throw authError;

	try {
		await AsyncStorage.setItem(
			`impulse_profile_${userId}`,
			JSON.stringify(updated),
		);
		if (updated.username) {
			await AsyncStorage.setItem(
				`impulse_profile_by_username_${updated.username.toLowerCase()}`,
				JSON.stringify(updated),
			);
		}
	} catch {}

	try {
		const { useAuthStore } = require("./store");
		if (useAuthStore?.getState) {
			useAuthStore.getState().setProfile(updated);
		}
	} catch {}

	return updated;
}

export async function deleteOwnAccount(): Promise<void> {
	try {
		const currentUserId = useAuthStore.getState().user?.id;
		if (currentUserId) {
			await unregisterPushTokenAsync(currentUserId);
		}
	} catch (e) {
		console.warn(
			"Failed to unregister push token during account deletion:",
			e,
		);
	}

	try {
		await deleteOwnR2Objects();
	} catch (e) {
		console.warn("Failed to delete R2 objects:", e);
	}

	const { error } = await supabase.rpc("delete_own_account");
	if (error) throw error;

	useAuthStore.getState().markManualSignOut();

	try {
		const allKeys = await AsyncStorage.getAllKeys();
		const impulseKeys = allKeys.filter((key) => key.startsWith("impulse_"));
		if (impulseKeys.length > 0) {
			await AsyncStorage.multiRemove(impulseKeys);
		}
	} catch (e) {
		console.warn("Failed to clear impulse_ keys from AsyncStorage:", e);
	}

	try {
		await supabase.auth.signOut({ scope: "local" });
	} catch (e) {
		console.warn("Failed to sign out locally:", e);
	}

	useAuthStore.getState().clearSession();
}

export async function fetchProfileByUsername(
	username: string,
): Promise<Profile | null> {
	const normalized = username.trim().toLowerCase();
	if (!normalized) return null;

	try {
		const { data, error } = await supabase
			.from("profiles")
			.select("*")
			.ilike("username", normalized)
			.maybeSingle();

		if (!error && data) {
			return {
				...data,
				karma:
					typeof (data as any).karma === "number"
						? (data as any).karma
						: 0,
				email: (data as any).email || "",
			} as Profile;
		}
	} catch {}

	try {
		const raw = await AsyncStorage.getItem(
			`impulse_profile_by_username_${normalized}`,
		);
		if (raw) {
			return JSON.parse(raw);
		}
	} catch {}

	try {
		const { useAuthStore } = require("./store");
		const current = useAuthStore?.getState?.()?.profile;
		if (current && current.username?.toLowerCase() === normalized) {
			return current;
		}
	} catch {}

	return null;
}

const PUBLIC_PROFILE_SEARCH_SELECT =
	"id, username, display_name, avatar_url, role, account_type, guild, karma, show_active_status, last_seen_at, created_at, updated_at";

function sanitizePostgrestSearch(query: string): string {
	return query
		.trim()
		.toLowerCase()
		.replace(/[,()"'{}*\\]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

export async function searchUsers(query: string): Promise<Profile[]> {
	const trimmed = sanitizePostgrestSearch(query);
	if (!trimmed) return [];

	try {
		const { data, error } = await supabase
			.from("profiles")
			.select(PUBLIC_PROFILE_SEARCH_SELECT)
			.or(
				`username.ilike.%${trimmed}%,display_name.ilike.%${trimmed}%,guild.ilike.%${trimmed}%`,
			)
			.limit(20);

		if (!error && data && data.length > 0) {
			return data.map((item: any) => ({
				...item,
				karma: typeof item.karma === "number" ? item.karma : 0,
				email: item.email || "",
			})) as Profile[];
		}
	} catch {}

	const results: Profile[] = [];
	try {
		const { useAuthStore } = require("./store");
		const current = useAuthStore?.getState?.()?.profile;
		if (
			current &&
			(current.username?.toLowerCase().includes(trimmed) ||
				current.display_name?.toLowerCase().includes(trimmed) ||
				current.guild?.toLowerCase().includes(trimmed))
		) {
			results.push(current);
		}
	} catch {}

	return results;
}

export async function searchMentionUsers(
	query: string,
	limit = 8,
	guild?: GuildId | null,
): Promise<Profile[]> {
	const trimmed = sanitizePostgrestSearch(query);

	if (trimmed) {
		let users: Profile[] = [];
		if (guild) {
			try {
				const { data, error } = await supabase
					.from("profiles")
					.select(PUBLIC_PROFILE_SEARCH_SELECT)
					.eq("guild", guild)
					.or(
						`username.ilike.%${trimmed}%,display_name.ilike.%${trimmed}%`,
					)
					.limit(20);

				if (!error && data && data.length > 0) {
					users = data.map((item: any) => ({
						...item,
						karma: typeof item.karma === "number" ? item.karma : 0,
						email: item.email || "",
					})) as Profile[];
				}
			} catch {}

			if (users.length === 0) {
				try {
					const current = useAuthStore?.getState?.()?.profile;
					if (
						current &&
						current.guild === guild &&
						(current.username?.toLowerCase().includes(trimmed) ||
							current.display_name
								?.toLowerCase()
								.includes(trimmed))
					) {
						users = [current];
					}
				} catch {}
			}
		} else {
			users = await searchUsers(trimmed);
		}

		const withUsername = users.filter(
			(u) => Boolean(u.username) && (!guild || u.guild === guild),
		);
		withUsername.sort((a, b) => {
			const aUser = (a.username || "").toLowerCase();
			const bUser = (b.username || "").toLowerCase();
			const aStarts = aUser.startsWith(trimmed) ? 0 : 1;
			const bStarts = bUser.startsWith(trimmed) ? 0 : 1;
			if (aStarts !== bStarts) return aStarts - bStarts;
			const aContains = aUser.includes(trimmed) ? 0 : 1;
			const bContains = bUser.includes(trimmed) ? 0 : 1;
			if (aContains !== bContains) return aContains - bContains;
			return aUser.localeCompare(bUser);
		});
		return withUsername.slice(0, limit);
	}

	try {
		let q = supabase.from("profiles").select(PUBLIC_PROFILE_SEARCH_SELECT);
		if (guild) {
			q = q.eq("guild", guild);
		}
		const { data, error } = await q
			.order("karma", { ascending: false })
			.limit(limit);

		if (!error && data && data.length > 0) {
			return (data as any[])
				.map((item) => ({
					...item,
					karma: typeof item.karma === "number" ? item.karma : 0,
					email: item.email || "",
				}))
				.filter(
					(u) => Boolean(u.username) && (!guild || u.guild === guild),
				) as Profile[];
		}
	} catch {}

	try {
		const current = useAuthStore?.getState?.()?.profile;
		if (current?.username && (!guild || current.guild === guild)) {
			return [current];
		}
	} catch {}

	return [];
}

export async function changeUsername(
	userId: string,
	username: string,
): Promise<Profile> {
	const trimmed = username.trim();
	if (trimmed.length < 1 || trimmed.length > 20) {
		throw new Error("Username must be between 1 and 20 characters.");
	}
	if (!/^[A-Za-z0-9_]+$/.test(trimmed)) {
		throw new Error(
			"Username can only contain letters, numbers, and underscores.",
		);
	}

	const normalized = trimmed.toLowerCase();
	if (isReservedUsername(normalized)) {
		throw new Error("This username is reserved for a special mention.");
	}

	const { error: profileError } = await supabase
		.from("profiles")
		.update({
			username: normalized,
			updated_at: new Date().toISOString(),
		})
		.eq("id", userId);

	if (profileError) {
		const msg = profileError.message?.toLowerCase() || "";
		if (
			profileError.code === "23505" ||
			msg.includes("unique") ||
			msg.includes("already exists") ||
			msg.includes("duplicate key")
		) {
			throw new Error(
				"This username is already taken. Please choose another.",
			);
		}
		throw profileError;
	}

	try {
		await supabase.auth.updateUser({
			data: {
				username: normalized,
			},
		});
	} catch (e) {
		console.warn("Failed to update auth metadata for username:", e);
	}

	const currentProfile = await fetchUserProfile(userId);
	const updatedProfile: Profile = currentProfile
		? {
				...currentProfile,
				username: normalized,
				updated_at: new Date().toISOString(),
			}
		: {
				id: userId,
				username: normalized,
				display_name: normalized,
				email: "",
				role: "user",
				karma: 0,
				created_at: new Date().toISOString(),
				updated_at: new Date().toISOString(),
			};

	try {
		await AsyncStorage.setItem(
			`impulse_profile_${userId}`,
			JSON.stringify(updatedProfile),
		);
		await AsyncStorage.setItem(
			`impulse_profile_by_username_${normalized}`,
			JSON.stringify(updatedProfile),
		);
	} catch {}

	try {
		const { useAuthStore } = require("./store");
		if (useAuthStore?.getState) {
			useAuthStore.getState().setProfile(updatedProfile);
		}
	} catch {}

	return updatedProfile;
}

export async function requestEmailChange(
	currentEmail: string,
	currentPassword: string,
	newEmail: string,
): Promise<void> {
	const trimmedCurrentEmail = currentEmail.trim().toLowerCase();
	const trimmedNewEmail = newEmail.trim().toLowerCase();

	if (!trimmedCurrentEmail) {
		throw new Error("Current account email is missing.");
	}
	if (!trimmedNewEmail || !trimmedNewEmail.includes("@")) {
		throw new Error("Please enter a valid email address.");
	}
	if (trimmedNewEmail === trimmedCurrentEmail) {
		throw new Error("New email must be different from current email.");
	}
	if (!currentPassword) {
		throw new Error("Please enter your current password.");
	}

	const { error: signInError } = await supabase.auth.signInWithPassword({
		email: trimmedCurrentEmail,
		password: currentPassword,
	});

	if (signInError) {
		const msg = signInError.message?.toLowerCase() || "";
		if (msg.includes("invalid") || msg.includes("credential")) {
			throw new Error("Current password is incorrect.");
		}
		throw signInError;
	}

	const redirectTo = getAuthCallbackUrl();

	const { error: updateError } = await supabase.auth.updateUser(
		{ email: trimmedNewEmail },
		{ emailRedirectTo: redirectTo },
	);

	if (updateError) {
		throw updateError;
	}
}

export async function changePassword(
	currentEmail: string,
	currentPassword: string,
	newPassword: string,
): Promise<void> {
	const trimmedCurrentEmail = currentEmail.trim().toLowerCase();

	if (!trimmedCurrentEmail) {
		throw new Error("Current account email is missing.");
	}
	if (!currentPassword) {
		throw new Error("Please enter your current password.");
	}
	if (!newPassword || newPassword.length < 8) {
		throw new Error("New password must be at least 8 characters long.");
	}

	const { error: signInError } = await supabase.auth.signInWithPassword({
		email: trimmedCurrentEmail,
		password: currentPassword,
	});

	if (signInError) {
		const msg = signInError.message?.toLowerCase() || "";
		if (msg.includes("invalid") || msg.includes("credential")) {
			throw new Error("Current password is incorrect.");
		}
		throw signInError;
	}

	const { error: updateError } = await supabase.auth.updateUser({
		password: newPassword,
	});

	if (updateError) {
		throw updateError;
	}
}
