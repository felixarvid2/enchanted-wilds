#!/usr/bin/env node
// Checks every assets-src/<id>/ entry: reference image + pre-spec assessment + ObjectSculptSpec (validated by the
// img2threejs forge validator, normal and --strict-quality) + generated blockout factory + hand-refined runtime factory.
// Exit code is non-zero if anything is missing or fails.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const forge = join(root, 'tools', 'img2threejs', 'forge', 'stage2_spec', 'validate_sculpt_spec.py');
const srcDir = join(root, 'assets-src');
let failures = 0;
const fail = (id, msg) => { failures++; console.error(`  FAIL  ${id}: ${msg}`); };
const ok = (id, msg) => console.log(`  ok    ${id}: ${msg}`);

if (!existsSync(forge)) { console.error('img2threejs submodule missing (tools/img2threejs): run `git submodule update --init`'); process.exit(2); }
const ids = readdirSync(srcDir).filter((d) => statSync(join(srcDir, d)).isDirectory());
if (ids.length === 0) { console.error('no assets-src entries'); process.exit(1); }

for (const id of ids) {
  const dir = join(srcDir, id);
  console.log(`== ${id}`);
  const ref = ['reference.png', 'reference.jpg', 'reference.jpeg'].map((f) => join(dir, f)).find(existsSync);
  ref ? ok(id, 'reference image ' + ref.slice(root.length + 1)) : fail(id, 'missing reference image (reference.png)');
  existsSync(join(dir, 'pre-spec-assessment.json')) ? ok(id, 'pre-spec assessment') : fail(id, 'missing pre-spec-assessment.json');
  if (existsSync(join(dir, 'BLOCKED.json'))) fail(id, 'BLOCKED.json present: the generator gate blocked this spec');
  const specPath = join(dir, 'object-sculpt-spec.json');
  if (!existsSync(specPath)) { fail(id, 'missing object-sculpt-spec.json'); continue; }
  for (const args of [[], ['--strict-quality']]) {
    const r = spawnSync('python3', [forge, specPath, ...args], { encoding: 'utf8' });
    r.status === 0 ? ok(id, `validate_sculpt_spec.py ${args.join(' ') || '(normal)'}`) : fail(id, `validate_sculpt_spec.py ${args.join(' ')} failed\n${(r.stdout + r.stderr).split('\n').slice(0, 6).join('\n')}`);
  }
  const spec = JSON.parse(readFileSync(specPath, 'utf8'));
  const gen = join(root, 'src', 'assets', 'generated', `${id}.ts`);
  if (existsSync(gen) && /export function create\w+Model/.test(readFileSync(gen, 'utf8'))) ok(id, 'generated factory src/assets/generated/' + id + '.ts');
  else fail(id, `missing generated factory src/assets/generated/${id}.ts (run npm run assets:generate)`);
  const hand = spec.gameIntegration?.factory;
  if (!hand) fail(id, 'spec.gameIntegration.factory not set');
  else if (existsSync(join(root, hand)) && /export function create/.test(readFileSync(join(root, hand), 'utf8'))) ok(id, 'hand-refined factory ' + hand);
  else fail(id, `missing hand-refined factory ${hand}`);
  const reviews = (spec.reviewHistory ?? []).length;
  console.log(`        reviewHistory entries: ${reviews}`);
}
console.log(failures ? `\n${failures} failure(s)` : '\nall asset checks passed');
process.exit(failures ? 1 : 0);
