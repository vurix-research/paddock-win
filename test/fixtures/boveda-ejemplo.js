// Small generic example vault shared by tests and screenshots (no personal data). Notes may repeat a title in
// different folders, as Obsidian allows; links are [from, to] indexes into `notas`.
const fs = require('fs');
const path = require('path');

const notas = [
  { t: 'Inbox', c: '' }, { t: 'Projects', c: 'Notes' }, { t: 'Ideas', c: '' }, { t: 'Daily', c: 'Notes' },
  { t: 'Reading', c: '' }, { t: 'People', c: 'Notes' }, { t: 'Graphify', c: '' }, { t: 'Roadmap', c: 'Work' },
  { t: 'Meeting', c: 'Work' }, { t: 'Meeting', c: 'Notes' }, { t: 'Tasks', c: 'Work' }, { t: 'Links', c: '' },
];
const enlaces = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [2, 5], [1, 7], [7, 8], [8, 10], [10, 1], [9, 3], [11, 0], [11, 6]];

// Writes one .md per note (with its [[links]]) under `dir`, plus a .obsidian/ file that must be ignored.
function escribirBoveda(dir) {
  const enl = notas.map(() => []);
  for (const [a, b] of enlaces) enl[a].push(notas[b].t);
  notas.forEach((n, i) => {
    const sub = path.join(dir, n.c || '');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, n.t.replace(/[\\/:*?"<>|]/g, '-') + '.md'), `# ${n.t}\n\n${enl[i].map((t) => `- [[${t}]]`).join('\n')}\n`);
  });
  fs.mkdirSync(path.join(dir, '.obsidian'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.obsidian', 'no-es-nota.md'), '[[Graphify]]');
  return dir;
}
module.exports = { notas, enlaces, escribirBoveda };
