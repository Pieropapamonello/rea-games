// Run with: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discoverMutants, runMutate } from "../lib/mutate.mjs";

// mutate rewrites the port while it runs, and other test files read the real one at the same time, so use a copy.
const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "rea-mutate-"));
for(const dir of ["bin", "lib", "games"]) {
  fs.cpSync(path.join(repo, dir), path.join(root, dir), { recursive: true, filter: (src) => path.basename(src) !== "target" });
}

after(() => fs.rmSync(root, { recursive: true, force: true }));

test("discoverMutants finds meaningful mutation sites in 2048 web logic", () => {
  const mutants = discoverMutants(root, "2048", "web", 3);
  assert.equal(mutants.length, 3);
  for (const m of mutants) {
    assert.ok(m.file.startsWith("games/2048/ports/web/"));
    assert.notEqual(m.original, m.mutated);
  }
});

test("discoverMutants keeps a decimal number decimal, so a Rust port still compiles", () => {
  const mutants = discoverMutants(root, "dino", "bevy", 1000);
  const width = mutants.find((m) => m.original === "pub const WIDTH: f64 = 600.0;");
  assert.equal(width?.mutated, "pub const WIDTH: f64 = 540.0;");
  for(const m of mutants) {
    const decimals = (line: string) => line.match(/\d\.\d/g)?.length ?? 0;
    assert.equal(decimals(m.mutated), decimals(m.original), m.mutated);
  }
});

test("runMutate kills mutants on 2048 / web and always restores source files cleanly", () => {
  const logicPath = path.join(root, "games/2048/ports/web/game2048.mjs");
  const before = fs.readFileSync(logicPath, "utf8");
  const logs: string[] = [];
  const res = runMutate({ root, game: "2048", port: "web", count: 3, log: (l) => logs.push(l) });
  assert.equal(res.totalCases, 19);
  assert.equal(res.outcomes.length, 3);
  assert.ok(res.killed >= 2, `expected at least 2/3 mutants killed, got ${res.killed}`);
  assert.equal(fs.readFileSync(logicPath, "utf8"), before, "mutated file must be restored byte-for-byte");
});

test("CLI rea-games mutate validates arguments and runs cleanly on 2048", () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [path.join(root, "bin/rea-games.mjs"), ...args], { encoding: "utf8" });

  const noGame = run("mutate");
  assert.equal(noGame.status, 2);
  assert.match(noGame.stderr, /^usage: rea-games mutate <game>/);

  const badCount = run("mutate", "2048", "--count", "0");
  assert.equal(badCount.status, 2);
  assert.match(badCount.stderr, /--count must be a positive integer/);

  const ok = run("mutate", "2048", "--port", "web", "--count", "3");
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /mutation summary: \d+\/3 mutants killed/);
});

test("discoverMutants leaves scenes, runners and tests of engine ports alone", () => {
  const files = (game: string, port: string) =>
    [...new Set(discoverMutants(root, game, port, 1000).map((m) => m.file.split(path.sep).join("/")))];
  assert.deepEqual(files("dino", "godot"), ["games/dino/ports/godot/dino.gd"]);
  assert.deepEqual(files("dino", "bevy"), ["games/dino/ports/bevy/core/src/lib.rs"]);
  assert.deepEqual(files("2048", "unity"), ["games/2048/ports/unity/Assets/Scripts/Game2048.cs"]);
});
