import "dotenv/config";
import { spawn } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const backupDir = path.resolve(scriptDir, "..", "backups");

function timestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  const ymd = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const hms = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${ymd}-${hms}`;
}

function humanSize(bytes) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("close", (code) => resolve(code));
  });
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error(
      "DATABASE_URL is not set. Add it to server/.env or export it before running the backup.",
    );
    process.exit(1);
  }

  await mkdir(backupDir, { recursive: true });
  const filePath = path.join(backupDir, `cafe147-${timestamp()}.dump`);

  let exitCode;
  try {
    exitCode = await run("pg_dump", [
      "--format=custom",
      "--no-owner",
      "--no-privileges",
      `--file=${filePath}`,
      databaseUrl,
    ]);
  } catch (error) {
    console.error(`Failed to run pg_dump: ${error.message}`);
    console.error(
      "Install the PostgreSQL client tools and make sure pg_dump (or pg_dump.exe) is available on your PATH.",
    );
    process.exit(1);
  }

  if (exitCode !== 0) {
    console.error(`pg_dump exited with code ${exitCode}. Backup was not created.`);
    process.exit(1);
  }

  const { size } = await stat(filePath);
  console.log(`Backup complete: ${filePath}`);
  console.log(`File size: ${humanSize(size)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
