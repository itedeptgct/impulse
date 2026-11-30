import fs from "node:fs";
import path from "node:path";

const raw = process.env.ANDROID_ASSETLINKS_JSON?.trim();
if (!raw) {
	process.exit(0);
}

let parsed;
try {
	parsed = JSON.parse(raw);
} catch (error) {
	console.error("Invalid JSON in ANDROID_ASSETLINKS_JSON:", error);
	process.exit(1);
}

const outPath = path.resolve(
	process.cwd(),
	"public/.well-known/assetlinks.json",
);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(parsed, null, "\t")}\n`, "utf8");
console.log("Wrote public/.well-known/assetlinks.json from env.");
