import "dotenv/config";
import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";

const usage = "Usage: node scripts/db-restore.mjs <path-to-dump> --yes";

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("close", (code) => resolve(code));
  });
}

async function main() {
  const args = process.argv.slice(2);
  const dumpArg = args.find((arg) => !arg.startsWith("--"));
  const confirmed = args.includes("--yes");

  if (!dumpArg) {
    console.error(usage);
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error(
      "DATABASE_URL is not set. Add it to server/.env or export it before running the restore.",
    );
    process.exit(1);
  }

  const dumpPath = path.resolve(dumpArg);
  try {
    await access(dumpPath);
  } catch {
    console.error(`Dump file not found: ${dumpPath}`);
    process.exit(1);
  }

  if (!confirmed) {
    console.error("WARNING: Restoring will overwrite existing data in the target database.");
    console.error(`Re-run with --yes to confirm. ${usage}`);
    process.exit(1);
  }

  let exitCode;
  try {
    exitCode = await run("pg_restore", [
      "--clean",
      "--if-exists",
      "--no-owner",
      "--no-privileges",
      `--dbname=${databaseUrl}`,
      dumpPath,
    ]);
  } catch (error) {
    console.error(`Failed to run pg_restore: ${error.message}`);
    console.error(
      "Install the PostgreSQL client tools and make sure pg_restore (or pg_restore.exe) is available on your PATH.",
    );
    process.exit(1);
  }

  if (exitCode !== 0) {
    console.error(`pg_restore exited with code ${exitCode}. Restore did not complete.`);
    process.exit(1);
  }

  console.log(`Restore complete from: ${dumpPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
