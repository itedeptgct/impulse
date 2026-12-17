import { type Env, isUserAdmin, verifySupabaseUser } from "./auth";
import { signPath, verifySignedPath } from "./signing";

export type { Env };

export interface WorkerDeps {
	fetchImpl?: typeof fetch;
}

const ALLOWED_MIME_TYPES = new Set([
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/gif",
	"application/pdf",
	"video/mp4",
	"video/quicktime",
	"video/webm",
	"video/x-m4v",
]);

const MAX_UPLOAD_BYTES_BY_BUCKET: Record<string, number> = {
	avatars: 20 * 1024 * 1024,
	"id-documents": 20 * 1024 * 1024,
	"post-media": 50 * 1024 * 1024,
};

const ISO_BMFF_BOX_TYPES = new Set(["ftyp", "moov", "mdat", "wide", "free"]);

function matchesMimeMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
	switch (mimeType) {
		case "image/jpeg":
			return (
				bytes.length >= 3 &&
				bytes[0] === 0xff &&
				bytes[1] === 0xd8 &&
				bytes[2] === 0xff
			);
		case "image/png":
			return (
				bytes.length >= 8 &&
				bytes[0] === 0x89 &&
				bytes[1] === 0x50 &&
				bytes[2] === 0x4e &&
				bytes[3] === 0x47 &&
				bytes[4] === 0x0d &&
				bytes[5] === 0x0a &&
				bytes[6] === 0x1a &&
				bytes[7] === 0x0a
			);
		case "image/gif":
			return (
				bytes.length >= 6 &&
				bytes[0] === 0x47 &&
				bytes[1] === 0x49 &&
				bytes[2] === 0x46 &&
				bytes[3] === 0x38 &&
				(bytes[4] === 0x37 || bytes[4] === 0x39) &&
				bytes[5] === 0x61
			);
		case "image/webp":
			return (
				bytes.length >= 12 &&
				bytes[0] === 0x52 &&
				bytes[1] === 0x49 &&
				bytes[2] === 0x46 &&
				bytes[3] === 0x46 &&
				bytes[8] === 0x57 &&
				bytes[9] === 0x45 &&
				bytes[10] === 0x42 &&
				bytes[11] === 0x50
			);
		case "application/pdf":
			return (
				bytes.length >= 5 &&
				bytes[0] === 0x25 &&
				bytes[1] === 0x50 &&
				bytes[2] === 0x44 &&
				bytes[3] === 0x46 &&
				bytes[4] === 0x2d
			);
		case "video/mp4":
		case "video/quicktime":
		case "video/x-m4v": {
			if (bytes.length < 12) return false;
			const boxType = String.fromCharCode(
				bytes[4],
				bytes[5],
				bytes[6],
				bytes[7],
			);
			return ISO_BMFF_BOX_TYPES.has(boxType);
		}
		case "video/webm":
			return (
				bytes.length >= 4 &&
				bytes[0] === 0x1a &&
				bytes[1] === 0x45 &&
				bytes[2] === 0xdf &&
				bytes[3] === 0xa3
			);
		default:
			return false;
	}
}

const MAX_SIGNED_URL_TTL_SECONDS = 3600;
const DEFAULT_SIGNED_URL_TTL_SECONDS = 300;
const PUBLIC_CACHE_CONTROL = "public, max-age=31536000, immutable";
const PRIVATE_CACHE_CONTROL = "private, no-store";

const CORS_HEADERS: Record<string, string> = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "Authorization, Content-Type",
	"Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"Content-Type": "application/json",
			...CORS_HEADERS,
		},
	});
}

function validateAndDecodeKey(rawKey: string): string | null {
	let decoded: string;
	try {
		decoded = decodeURIComponent(rawKey);
	} catch {
		return null;
	}

	if (
		decoded.length === 0 ||
		decoded.startsWith("/") ||
		decoded.includes("..") ||
		decoded.includes("\\") ||
		decoded.includes("\0")
	) {
		return null;
	}

	return decoded;
}

function resolveBucket(
	bucketName: string,
	env: Env,
): { bucket: R2Bucket; publicBaseUrl?: string } | null {
	switch (bucketName) {
		case "avatars":
			return {
				bucket: env.AVATARS_BUCKET,
				publicBaseUrl: env.R2_AVATARS_URL,
			};
		case "post-media":
			return {
				bucket: env.POST_MEDIA_BUCKET,
				publicBaseUrl: env.R2_POST_MEDIA_URL,
			};
		case "id-documents":
			return { bucket: env.ID_DOCUMENTS_BUCKET };
		default:
			return null;
	}
}

async function deletePrefixFromBucket(
	bucket: R2Bucket,
	prefix: string,
): Promise<number> {
	let deletedCount = 0;
	let cursor: string | undefined;

	do {
		const listed = await bucket.list({ prefix, cursor });
		const keys = listed.objects.map((obj) => obj.key);
		if (keys.length > 0) {
			await bucket.delete(keys);
			deletedCount += keys.length;
		}
		cursor = listed.truncated ? listed.cursor : undefined;
	} while (cursor !== undefined);

	return deletedCount;
}

async function deleteUserObjectsFromBuckets(
	env: Env,
	userId: string,
): Promise<number> {
	const prefix = `${userId}/`;
	const counts = await Promise.all([
		deletePrefixFromBucket(env.AVATARS_BUCKET, prefix),
		deletePrefixFromBucket(env.POST_MEDIA_BUCKET, prefix),
		deletePrefixFromBucket(env.ID_DOCUMENTS_BUCKET, prefix),
	]);
	return counts.reduce((sum, n) => sum + n, 0);
}

export function createWorkerHandler(deps: WorkerDeps = {}) {
	const fetchImpl = deps.fetchImpl ?? fetch;

	return {
		async fetch(
			request: Request,
			env: Env,
			ctx?: ExecutionContext,
		): Promise<Response> {
			if (request.method === "OPTIONS") {
				return new Response(null, {
					status: 204,
					headers: CORS_HEADERS,
				});
			}

			const url = new URL(request.url);
			const pathname = url.pathname;

			try {
				// PUT /upload/:bucket/:key+
				if (
					request.method === "PUT" &&
					pathname.startsWith("/upload/")
				) {
					const authHeader = request.headers.get("Authorization");
					const user = await verifySupabaseUser(
						authHeader,
						env,
						fetchImpl,
					);
					if (!user) {
						return jsonResponse({ error: "Unauthorized" }, 401);
					}

					const rest = pathname.slice("/upload/".length);
					const slashIdx = rest.indexOf("/");
					if (slashIdx <= 0) {
						return jsonResponse(
							{ error: "Invalid upload path" },
							400,
						);
					}

					const bucketName = rest.slice(0, slashIdx);
					const rawKey = rest.slice(slashIdx + 1);
					const bucketConfig = resolveBucket(bucketName, env);
					if (!bucketConfig) {
						return jsonResponse({ error: "Unknown bucket" }, 400);
					}

					const key = validateAndDecodeKey(rawKey);
					if (!key) {
						return jsonResponse(
							{ error: "Invalid object key" },
							400,
						);
					}

					if (!key.startsWith(`${user.id}/`)) {
						return jsonResponse({ error: "Forbidden" }, 403);
					}

					const rawContentType =
						request.headers.get("Content-Type") ?? "";
					const mimeType =
						rawContentType.split(";")[0]?.trim().toLowerCase() ??
						"";
					if (!ALLOWED_MIME_TYPES.has(mimeType)) {
						return jsonResponse(
							{ error: "Unsupported Media Type" },
							415,
						);
					}

					const maxBytes =
						MAX_UPLOAD_BYTES_BY_BUCKET[bucketName] ??
						20 * 1024 * 1024;
					const contentLengthHeader =
						request.headers.get("Content-Length");
					if (contentLengthHeader) {
						const declaredLength = Number(contentLengthHeader);
						if (
							Number.isFinite(declaredLength) &&
							declaredLength > maxBytes
						) {
							return jsonResponse(
								{ error: "Payload Too Large" },
								413,
							);
						}
					}

					const body = await request.arrayBuffer();
					if (body.byteLength === 0) {
						return jsonResponse(
							{ error: "Empty upload body" },
							400,
						);
					}
					if (body.byteLength > maxBytes) {
						return jsonResponse(
							{ error: "Payload Too Large" },
							413,
						);
					}
					if (
						!matchesMimeMagicBytes(new Uint8Array(body), mimeType)
					) {
						return jsonResponse(
							{
								error: "Unsupported Media Type: file signature mismatch",
							},
							415,
						);
					}

					const isPublicBucket =
						bucketName === "avatars" || bucketName === "post-media";
					await bucketConfig.bucket.put(key, body, {
						httpMetadata: {
							contentType: mimeType,
							cacheControl: isPublicBucket
								? PUBLIC_CACHE_CONTROL
								: PRIVATE_CACHE_CONTROL,
						},
					});

					if (isPublicBucket) {
						const configuredBase =
							bucketConfig.publicBaseUrl?.trim();
						const baseUrl = (
							configuredBase ||
							`${url.origin}/public/${bucketName}`
						).replace(/\/+$/, "");
						return jsonResponse({
							path: key,
							publicUrl: `${baseUrl}/${key}`,
						});
					}

					return jsonResponse({ path: key });
				}

				// POST /signed-url/id-documents
				if (
					request.method === "POST" &&
					pathname === "/signed-url/id-documents"
				) {
					const authHeader = request.headers.get("Authorization");
					const user = await verifySupabaseUser(
						authHeader,
						env,
						fetchImpl,
					);
					if (!user || !authHeader) {
						return jsonResponse({ error: "Unauthorized" }, 401);
					}

					let body: { path?: unknown; expiresIn?: unknown };
					try {
						body = (await request.json()) as {
							path?: unknown;
							expiresIn?: unknown;
						};
					} catch {
						return jsonResponse(
							{ error: "Invalid JSON body" },
							400,
						);
					}

					if (!body || typeof body.path !== "string") {
						return jsonResponse({ error: "Missing path" }, 400);
					}

					const key = validateAndDecodeKey(body.path);
					if (!key) {
						return jsonResponse(
							{ error: "Invalid object key" },
							400,
						);
					}

					const isOwner = key.startsWith(`${user.id}/`);
					if (!isOwner) {
						const admin = await isUserAdmin(
							user.id,
							authHeader,
							env,
							fetchImpl,
						);
						if (!admin) {
							return jsonResponse({ error: "Forbidden" }, 403);
						}
					}

					let ttl = DEFAULT_SIGNED_URL_TTL_SECONDS;
					if (body.expiresIn !== undefined) {
						if (
							typeof body.expiresIn !== "number" ||
							!Number.isFinite(body.expiresIn) ||
							body.expiresIn <= 0
						) {
							return jsonResponse(
								{ error: "Invalid expiresIn" },
								400,
							);
						}
						ttl = Math.min(
							Math.floor(body.expiresIn),
							MAX_SIGNED_URL_TTL_SECONDS,
						);
					}

					const exp = Math.floor(Date.now() / 1000) + ttl;
					const sig = await signPath(key, exp, env.SIGNING_SECRET);
					const signedUrl = `${url.origin}/private/id-documents/${key}?exp=${exp}&sig=${sig}`;

					return jsonResponse({ signedUrl });
				}

				// GET /public/:bucket/:key+ (avatars and post-media only)
				if (
					request.method === "GET" &&
					pathname.startsWith("/public/")
				) {
					const rest = pathname.slice("/public/".length);
					const slashIdx = rest.indexOf("/");
					if (slashIdx <= 0) {
						return jsonResponse({ error: "Not Found" }, 404);
					}

					const bucketName = rest.slice(0, slashIdx);
					if (
						bucketName !== "avatars" &&
						bucketName !== "post-media"
					) {
						return jsonResponse({ error: "Not Found" }, 404);
					}

					const bucketConfig = resolveBucket(bucketName, env);
					if (!bucketConfig) {
						return jsonResponse({ error: "Not Found" }, 404);
					}

					const key = validateAndDecodeKey(rest.slice(slashIdx + 1));
					if (!key) {
						return jsonResponse(
							{ error: "Invalid object key" },
							400,
						);
					}

					const edgeCache =
						typeof caches !== "undefined"
							? (caches as unknown as { default?: Cache }).default
							: undefined;
					const cacheKey = new Request(url.toString(), {
						method: "GET",
					});

					if (edgeCache) {
						const cached = await edgeCache.match(cacheKey);
						if (cached) {
							return cached;
						}
					}

					const obj = await bucketConfig.bucket.get(key);
					if (!obj) {
						return jsonResponse({ error: "Not Found" }, 404);
					}

					const headers = new Headers(CORS_HEADERS);
					obj.writeHttpMetadata(headers);
					if (!headers.has("Content-Type")) {
						headers.set("Content-Type", "application/octet-stream");
					}
					if (obj.httpEtag) {
						headers.set("ETag", obj.httpEtag);
					}
					headers.set("Cache-Control", PUBLIC_CACHE_CONTROL);
					headers.set("X-Content-Type-Options", "nosniff");

					const response = new Response(obj.body, {
						status: 200,
						headers,
					});

					if (edgeCache) {
						const putPromise = edgeCache.put(
							cacheKey,
							response.clone(),
						);
						if (ctx) {
							ctx.waitUntil(putPromise);
						} else {
							await putPromise;
						}
					}

					return response;
				}

				// GET /private/id-documents/:key+?exp=...&sig=...
				if (
					request.method === "GET" &&
					pathname.startsWith("/private/id-documents/")
				) {
					const rawKey = pathname.slice(
						"/private/id-documents/".length,
					);
					const key = validateAndDecodeKey(rawKey);
					if (!key) {
						return jsonResponse(
							{ error: "Invalid object key" },
							400,
						);
					}

					const expParam = url.searchParams.get("exp");
					const sig = url.searchParams.get("sig");
					if (!expParam || !sig) {
						return jsonResponse({ error: "Forbidden" }, 403);
					}

					const exp = Number(expParam);
					const valid = await verifySignedPath(
						key,
						exp,
						sig,
						env.SIGNING_SECRET,
					);
					if (!valid) {
						return jsonResponse({ error: "Forbidden" }, 403);
					}

					const obj = await env.ID_DOCUMENTS_BUCKET.get(key);
					if (!obj) {
						return jsonResponse({ error: "Not Found" }, 404);
					}

					const headers = new Headers(CORS_HEADERS);
					obj.writeHttpMetadata(headers);
					if (!headers.has("Content-Type")) {
						headers.set("Content-Type", "application/octet-stream");
					}
					headers.set("Cache-Control", PRIVATE_CACHE_CONTROL);
					headers.set("X-Content-Type-Options", "nosniff");

					return new Response(obj.body, {
						status: 200,
						headers,
					});
				}

				// DELETE /user-objects
				if (
					request.method === "DELETE" &&
					pathname === "/user-objects"
				) {
					const authHeader = request.headers.get("Authorization");
					const user = await verifySupabaseUser(
						authHeader,
						env,
						fetchImpl,
					);
					if (!user) {
						return jsonResponse({ error: "Unauthorized" }, 401);
					}

					const deletedCount = await deleteUserObjectsFromBuckets(
						env,
						user.id,
					);
					return jsonResponse({ deletedCount });
				}

				// DELETE /admin/user-objects
				if (
					request.method === "DELETE" &&
					pathname === "/admin/user-objects"
				) {
					const authHeader = request.headers.get("Authorization");
					const user = await verifySupabaseUser(
						authHeader,
						env,
						fetchImpl,
					);
					if (!user || !authHeader) {
						return jsonResponse({ error: "Unauthorized" }, 401);
					}

					const admin = await isUserAdmin(
						user.id,
						authHeader,
						env,
						fetchImpl,
					);
					if (!admin) {
						return jsonResponse({ error: "Forbidden" }, 403);
					}

					let body: { targetUserIds?: unknown };
					try {
						body = (await request.json()) as {
							targetUserIds?: unknown;
						};
					} catch {
						return jsonResponse(
							{ error: "Invalid JSON body" },
							400,
						);
					}

					if (!body || !Array.isArray(body.targetUserIds)) {
						return jsonResponse(
							{ error: "Missing targetUserIds" },
							400,
						);
					}

					const seen = new Set<string>();
					for (const raw of body.targetUserIds) {
						if (typeof raw !== "string") continue;
						const trimmed = raw.trim();
						if (trimmed.length === 0) continue;
						if (
							trimmed.includes("/") ||
							trimmed.includes("..") ||
							trimmed.includes("\\") ||
							trimmed.includes("\0")
						) {
							return jsonResponse(
								{ error: "Invalid user ID" },
								400,
							);
						}
						seen.add(trimmed);
					}

					const uniqueUserIds = [...seen];
					if (
						uniqueUserIds.length === 0 ||
						uniqueUserIds.length > 50
					) {
						return jsonResponse(
							{
								error: "targetUserIds must contain between 1 and 50 user IDs",
							},
							400,
						);
					}

					const perUser: Record<string, number> = {};
					let deletedCount = 0;

					for (const userId of uniqueUserIds) {
						const count = await deleteUserObjectsFromBuckets(
							env,
							userId,
						);
						perUser[userId] = count;
						deletedCount += count;
					}

					return jsonResponse({ deletedCount, perUser });
				}

				return jsonResponse({ error: "Not Found" }, 404);
			} catch (err) {
				console.error("Worker unhandled error:", err);
				return jsonResponse({ error: "Internal server error" }, 500);
			}
		},
	};
}

export default createWorkerHandler();
