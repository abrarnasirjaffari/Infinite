import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { verifyWorkOSCredentials } from "./workos.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  const res = await verifyWorkOSCredentials();
  console.log(JSON.stringify(res, null, 2));
  if (!res.ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[WorkOS Verify Error]", err instanceof Error ? err.message : err);
  process.exit(1);
});
