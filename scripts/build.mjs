// Build the TypeScript entry points alongside their browser- and Node-facing
// .mjs imports. JS dependencies are read for inference but never overwritten.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = ".build";
const tsc = fileURLToPath(new URL("bin/tsc", import.meta.resolve("typescript/package.json")));
fs.rmSync(out, { recursive: true, force: true });
const run = spawnSync(process.execPath, [tsc, "--project", "tsconfig.json", "--outDir", out], { stdio: "inherit" });
if (run.error) throw run.error;
if (run.status !== 0) process.exit(run.status ?? 1);
for (const output of fs.readdirSync(out, { recursive: true })) {
  if (!output.endsWith(".mjs") || !fs.existsSync(output.slice(0, -4) + ".mts")) continue;
  const text = fs.readFileSync(path.join(out, output), "utf8");
  fs.writeFileSync(output, text);
  if (text.startsWith("#!")) fs.chmodSync(output, 0o755);
}
fs.rmSync(out, { recursive: true, force: true });
