import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scopeDigest } from "../soru-sayimi-uret.mjs";

const path = "data/questions/fixture.json";
const scope = { paths: [path] };
let root: string;
let file: string;
const git = (...args: string[]) => execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" }).trim();
const actualHash = () => git("hash-object", "--no-filters", path);
const digest = () => scopeDigest(root, scope);
const fileHash = () => digest().fileDigests.get(path);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "soru-sayimi-index-"));
  file = join(root, path);
  mkdirSync(join(root, "data/questions"), { recursive: true });
  mkdirSync(join(root, "src/lib"), { recursive: true });
  writeFileSync(join(root, "src/lib/schemas.ts"), "fixture schema\n");
  writeFileSync(file, "[]\n");
  git("init", "-q");
  git("add", ".");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "fixture");
});
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); });

describe("question count Git content identity", () => {
  it("uses actual worktree bytes when staged content differs from HEAD and worktree reverts to HEAD", () => {
    const original = actualHash();
    writeFileSync(file, "[1]\n");
    expect(fileHash()).toBe(actualHash());
    git("add", path);
    expect(fileHash()).toBe(actualHash());
    expect(fileHash()).not.toBe(original);
    writeFileSync(file, "[]\n");
    expect(git("diff", "--name-only", "HEAD", "--", path)).toBe("");
    expect(git("diff", "--name-only", "--", path)).toBe(path);
    expect(fileHash()).toBe(original);
  });
  it("keeps identical bytes and the same aggregate identity despite a new mtime", () => {
    const before = digest();
    const future = new Date(Date.now() + 60_000);
    utimesSync(file, future, future);
    expect(fileHash()).toBe(actualHash());
    expect(digest().sourceDigest).toBe(before.sourceDigest);
  });
  it("hashes materialized files whose index flags hide worktree changes", () => {
    git("update-index", "--assume-unchanged", path);
    writeFileSync(file, "[2]\n");
    expect(fileHash()).toBe(actualHash());
    git("update-index", "--no-assume-unchanged", path);
    git("update-index", "--skip-worktree", path);
    writeFileSync(file, "[3]\n");
    expect(fileHash()).toBe(actualHash());
  });
  it("uses actual bytes for untracked files and distinguishes missing files", () => {
    git("rm", "--cached", path);
    expect(fileHash()).toBe(actualHash());
    unlinkSync(file);
    expect(fileHash()).toBe("-");
  });
});
