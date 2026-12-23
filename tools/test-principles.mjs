// The three principle files' shape (K129).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { problems, SHAPE, main } from '../.harness/tools/principles.mjs';

const good = {
  'PRODUCT.md': '# Product\n## Who it is for\nShop staff.\n## What it must do\nSell.\n## What it is not\nA bank.\n## How we know\nOrders.\n',
  'DESIGN.md': '# Design\n## Principles\nCalm.\n## Patterns\n[a](x.md)\n## Words\nOrder.\n## Not allowed\nBlink.\n',
  'SECURITY.md': '# Security\n## What we protect\nMoney.\n## Who could harm it\nStrangers.\n## Threats\n| Threat | Guard | Proof | Left open |\n|---|---|---|---|\n| a | b | c | none |\n| d | e | f | none |\n| g | h | i | none |\n## When something is wrong\nStop.\n',
};
const rule = 'one two three four five six seven eight nine ten eleven twelve thirteen';
for (const [n, t] of Object.entries(good)) assert.deepEqual(problems(n, t, { rules: [['R', rule]] }), [], n);
const has = (n, t, re, o) => assert.ok(problems(n, t, o).some((p) => re.test(p)), `${n}: ${re} not among ${problems(n, t, o)}`);
const P = good['PRODUCT.md'], S = good['SECURITY.md'];
has('PRODUCT.md', P.replace('## What it is not\nA bank.\n', ''), /headings are/);
has('PRODUCT.md', P + '## Who it is for\nagain\n', /headings are/);
has('PRODUCT.md', P.replace('Sell.', ''), /"What it must do" is empty/);
has('PRODUCT.md', P.replace('Sell.', '<the few outcomes>'), /placeholder/);
has('PRODUCT.md', P + 'x'.repeat(6200), /bytes, over/);
has('PRODUCT.md', P + rule, /repeats R/, { rules: [['R', rule]] });
has('DESIGN.md', good['DESIGN.md'], /leads nowhere/, { exists: () => false });
has('SECURITY.md', S.replace('| g | h | i | none |\n', ''), /2 threats/);
has('SECURITY.md', S.replace('| d | e | f |', '| d | e |  |'), /empty or missing cell/);
has('SECURITY.md', S.replace('| Proof ', '| Evidence '), /has no table/);
// the skeletons in principles.md carry exactly the headings the tool wants, and a copied skeleton is not a filled file
const doc = readFileSync(new URL('../.harness/principles.md', import.meta.url), 'utf8');
const skel = [...doc.matchAll(/```markdown\n([\s\S]*?)```/g)].map((m) => m[1]);
Object.keys(SHAPE).forEach((n, i) => {
  const p = problems(n, skel[i]);
  assert.ok(!p.some((x) => /headings|no table/.test(x)), `${n} skeleton: ${p}`);
  assert.ok(p.some((x) => /placeholder/.test(x)));
});
assert.equal(main(['check', '--root', '/nonexistent'], () => {}), 1);
console.log('principles: OK');
