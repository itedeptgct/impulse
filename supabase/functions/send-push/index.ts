import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { handleSendPush, jsonResponse } from "./handler.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
	Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUSH_WEBHOOK_SECRET = Deno.env.get("PUSH_WEBHOOK_SECRET");
const EXPO_ACCESS_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN");

const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

Deno.serve(async (request: Request) => {
	try {
		return await handleSendPush(request, {
			supabase: supabaseAdmin,
			webhookSecret: PUSH_WEBHOOK_SECRET,
			expoAccessToken: EXPO_ACCESS_TOKEN,
		});
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Internal Server Error";
		return jsonResponse({ error: message }, 500);
	}
});
