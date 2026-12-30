// Run with: npm test
// Every web runner (games/*/ports/web/run.mjs): a case on stdin, a trace on stdout. They must refuse a tape that
// is too short, and read stdin as bytes so that a multi-byte character split across two chunks arrives whole.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadCases } from "../lib/verify.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirOf = (g: string) => path.join(root, "games", g);
const runner = (g: string) => path.join(dirOf(g), "ports/web/run.mjs");
// every game with a web runner, read from disk so a new game is checked without editing this list
const games = fs.readdirSync(path.join(root, "games")).filter((g) => fs.existsSync(runner(g))).sort();

test("the web runner list is read from disk and includes every game", () => {
  assert.ok(games.length >= 10, games.join(", "));
  assert.ok(games.includes("rocks"));
});

function firstCaseWithTape(g: string) {
  for (const f of loadCases(dirOf(g))) {
    assert.ok(f.raw);
    const c = JSON.parse(f.raw);
    if (c.tape.length > 0) return c;
  }
  throw new Error(`no case of ${g} uses its tape`);
}

for (const g of games) {
  test(`${g}: a tape one number short stops the runner`, () => {
    const c = firstCaseWithTape(g);
    c.tape = c.tape.slice(0, -1);
    const r = spawnSync("node", [runner(g)], { cwd: dirOf(g), input: JSON.stringify(c), encoding: "utf8", maxBuffer: 1 << 29 });
    assert.notEqual(r.status, 0, "exit status");
    assert.match(r.stderr, /random number/);
  });

  test(`${g}: stdin read as bytes (no string concatenation of chunks)`, () => {
    const src = fs.readFileSync(runner(g), "utf8");
    assert.doesNotMatch(src, /s \+= d/);
  });
}

test("every Bevy runner stops with a message when the tape runs out", () => {
  const runners = fs
    .readdirSync(path.join(root, "games"))
    .map((g: string) => path.join(root, "games", g, "ports", "bevy", "runner", "src", "main.rs"))
    .filter((f) => fs.existsSync(f));
  assert.ok(runners.length >= 4, `found ${runners.length} Bevy runners`);
  for (const f of runners) {
    const src = fs.readFileSync(f, "utf8");
    assert.match(src, /more random numbers than the original used/, path.relative(root, f));
  }
});

test("a character split across two stdin chunks does not change what the runner prints", async () => {
  const { raw } = loadCases(dirOf("2048"))[0];
  assert.ok(raw);
  const c = JSON.parse(raw);
  c.note = "é–日本";
  const bytes = Buffer.from(JSON.stringify(c), "utf8");
  const cut = bytes.indexOf(Buffer.from("é", "utf8")) + 1;
  const run = (chunks: Buffer[]) => new Promise<string>((resolve, reject) => {
    const p = spawn("node", [runner("2048")], { cwd: dirOf("2048") });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`exit ${code}: ${err}`))));
    (async () => { for (const ch of chunks) { p.stdin.write(ch); await new Promise((r) => setTimeout(r, 30)); } p.stdin.end(); })();
  });
  assert.equal(await run([bytes.subarray(0, cut), bytes.subarray(cut)]), await run([bytes]));
});
