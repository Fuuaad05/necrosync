#!/usr/bin/env node
/**
 * Kiro PreToolUse hook: run the fast-check property suite before an
 * agent-issued `git commit`. Any other shell command passes straight through.
 *
 * Exit codes follow Kiro's hook contract:
 *   0  allow the tool call
 *   2  block it; stderr is returned to the agent as the reason
 *
 * Kiro sends session context as JSON on stdin. The payload shape is not
 * relied on: every string under `tool_input` (or the whole payload, if that
 * key is absent) is searched for `git commit`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Normalize the project root for vitest on Windows: resolve() drops the
// trailing separator, and an upper-case drive letter stops vitest from loading
// two copies of itself (c:\ and C:\ are different module identities).
const PROJECT_ROOT = resolve(fileURLToPath(new URL('../../../', import.meta.url))).replace(/^[a-z]:/, (d) =>
  d.toUpperCase(),
);
const TEST_COMMAND = process.env.NECROSYNC_PBT_COMMAND ?? 'npm test --silent';
const TAIL_CHARS = 3000;

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function collectStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

function isGitCommit(raw) {
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return false;
  }
  const scope = payload.tool_input ?? payload.toolInput ?? payload;
  return collectStrings(scope).some((s) => /\bgit\s+commit\b/.test(s));
}

if (!isGitCommit(readStdin())) process.exit(0);

process.stderr.write(`pre-commit-pbt: running "${TEST_COMMAND}" before git commit\n`);
const run = spawnSync(TEST_COMMAND, {
  cwd: PROJECT_ROOT,
  shell: true,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
});

if (run.status === 0) {
  process.stderr.write('pre-commit-pbt: property tests passed, commit allowed\n');
  process.exit(0);
}

const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.trim();
process.stderr.write(
  `pre-commit-pbt: BLOCKED. The fast-check suite failed (exit ${run.status ?? 'signal'}). Fix it, then commit again.\n` +
    `${output.slice(-TAIL_CHARS)}\n`,
);
process.exit(2);
