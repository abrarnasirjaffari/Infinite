import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  createMemory,
  deleteMemory,
  ensurePineconeIndex,
  getPineconeMemoryStatus,
  recallMemories,
  syncStarterMemoriesToPinecone,
  updateMemory,
} from "./pineconeMemory.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  console.log("\n=== Infinite Pinecone Long-Horizon Memory — Live Verification ===\n");

  // 1. Ensure serverless Pinecone index exists & is ready
  const host = await ensurePineconeIndex();
  if (!host) {
    throw new Error("Could not provision or resolve Pinecone serverless index!");
  }
  console.log(`1. Pinecone Serverless Index Ready: ${host}`);

  // 2. Sync starter memories into Pinecone
  const syncedCount = await syncStarterMemoriesToPinecone();
  console.log(`2. Synced ${syncedCount} starter memories to Pinecone`);

  // 3. Create a fresh live memory entry in Pinecone
  const created = await createMemory({
    category: "preference",
    title: "Use warm indigo accents on enterprise pricing tables",
    content:
      "When designing B2B SaaS pricing pages, highlight the Pro tier with a subtle indigo border and always display annual savings clearly.",
    tags: ["b2b", "pricing", "indigo", "saas"],
  });
  console.log(
    `3. Upserted Live Memory: id=${created.id} | storage=${created.storage}`
  );
  if (created.storage !== "pinecone") {
    throw new Error("Memory upsert did not land in Pinecone!");
  }

  // Brief wait for Pinecone serverless eventual consistency (~2s)
  await new Promise((r) => setTimeout(r, 2500));

  // 4. Semantic recall using DIFFERENT wording (proves true vector meaning search!)
  const recalled = await recallMemories(
    "how should I style the highlighted tier on a business subscription cost chart",
    { topK: 3 }
  );
  console.log(`4. Semantic Vector Recall (${recalled.length} matches):`);
  for (const m of recalled) {
    console.log(
      `   - [${m.category} · score=${m.score ?? "n/a"} · ${m.storage}] ${m.title}`
    );
  }
  const matched = recalled.some((m) => m.id === created.id);
  if (!matched) {
    throw new Error("Semantic recall did not retrieve the newly upserted Pinecone vector!");
  }

  // 5. Muse-style live edit in Pinecone
  const edited = await updateMemory(created.id, {
    title: "Use crisp blue accents on enterprise pricing tables (edited)",
  });
  console.log(
    `5. Edited Live Memory in Pinecone: title="${edited?.title}" | storage=${edited?.storage}`
  );

  // 6. Clean up test entry from Pinecone & inspect stats
  await deleteMemory(created.id);
  const status = await getPineconeMemoryStatus();
  console.log(
    `6. Final Index Status: connected=${status.connected} | index=${status.indexName} | dim=${status.dimension} | vectors=${status.totalVectors} | keysOutsideSprite=${status.keysOutsideSprite}`
  );

  console.log("\n=== Pinecone Long-Horizon Memory Verification PASSED LIVE ===\n");
}

main().catch((err) => {
  console.error("\nPinecone memory verification failed:", err);
  process.exit(1);
});
