#!/usr/bin/env node
/**
 * Kiro PostFileSave hook: scan a saved source file against the NecroSync
 * steering rules and append the findings to .kiro/audit/on-save-audit.log.
 *
 * Checks (from .kiro/steering/design-system.md and rules.md):
 *   - banned marketing copy: unlock, supercharge, streamline, seamless
 *   - banned styling: rounded radii above sm, indigo/violet/purple/cyan/sky
 *     palettes, Tailwind gradients, blur utilities
 *   - loose typing: `any`
 *
 * It never blocks a save, so it always exits 0. The file path comes from the
 * JSON Kiro sends on stdin (first string under a key containing "path"), or
 * from argv[2] for manual runs.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const LOG = resolve(ROOT, '.kiro/audit/on-save-audit.log');
const SCANNED = /\.(tsx?|css|mdx?)$/;
const IGNORED = /(^|[\\/])(node_modules|\.next|\.kiro)[\\/]/;

/** [rule id, pattern, message] */
const RULES = [
  ['copy', /\b(unlock|supercharge|streamline|seamless)\w*/gi, 'banned marketing word'],
  ['radius', /\brounded-(md|lg|xl|2xl|3xl|full)\b/g, 'radius above rounded-sm'],
  ['palette', /\b(?:bg|text|border|from|to|via|ring)-(indigo|violet|purple|cyan|sky|fuchsia)-\d+/g, 'banned color family'],
  ['gradient', /\bbg-gradient-to-\w+/g, 'Tailwind gradient'],
  ['blur', /\b(?:backdrop-)?blur(?:-\w+)?\b/g, 'blur utility'],
  ['any', /(?::\s*any\b|\bas\s+any\b|<any>)/g, 'loose `any` type'],
];

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function findPath(value) {
  if (!value || typeof value !== 'object') return null;
  for (const [key, v] of Object.entries(value)) {
    if (/path/i.test(key) && typeof v === 'string') return v;
    const nested = findPath(v);
    if (nested) return nested;
  }
  return null;
}

function targetFile() {
  if (process.argv[2]) return process.argv[2];
  try {
    return findPath(JSON.parse(readStdin()));
  } catch {
    return null;
  }
}

const target = targetFile();
if (!target) process.exit(0);

const file = isAbsolute(target) ? target : resolve(ROOT, target);
const rel = relative(ROOT, file);
if (!SCANNED.test(file) || IGNORED.test(rel) || !existsSync(file)) process.exit(0);

const findings = [];
readFileSync(file, 'utf8')
  .split('\n')
  .forEach((text, i) => {
    for (const [id, pattern, message] of RULES) {
      for (const m of text.matchAll(pattern)) findings.push(`  L${i + 1} [${id}] ${message}: "${m[0]}"`);
    }
  });

mkdirSync(dirname(LOG), { recursive: true });
const stamp = new Date().toISOString();
const report =
  findings.length === 0
    ? `${stamp} PASS ${rel}\n`
    : `${stamp} FAIL ${rel} (${findings.length})\n${findings.join('\n')}\n`;
appendFileSync(LOG, report);
process.stderr.write(report);
process.exit(0);
