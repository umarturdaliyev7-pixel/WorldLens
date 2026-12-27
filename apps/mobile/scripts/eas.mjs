// Runs the build tool of Expo for this project only: npm run eas -- build --platform android --profile preview
// Left to itself it sends the whole Git repository, and this project may lie inside a bigger one. .easignore in the project folder says what stays here.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const app = fileURLToPath(new URL("..", import.meta.url));
const root = fileURLToPath(new URL("../../..", import.meta.url));
const args = process.argv.slice(2);
if (existsSync(`${app}.env`)) process.loadEnvFile(`${app}.env`);

if (args[0] === "build") {
  const missing = ["EXPO_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_KEY", "EXPO_PUBLIC_SITE_URL", "EXPO_PROJECT_ID"].filter((name) => !process.env[name]);
  if (missing.length) {
    console.error(`Fill in ${missing.join(", ")} in apps/mobile/.env first. The finished app has no other way to find them.`);
    process.exit(1);
  }
}
const run = spawnSync("npx", ["--yes", "eas-cli@latest", ...args], { cwd: app, stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, EAS_NO_VCS: "1", EAS_PROJECT_ROOT: root } });
process.exit(run.status ?? 1);
