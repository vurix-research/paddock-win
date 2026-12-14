// Pure helpers for the worktree diff review (no DOM): parse a unified diff into typed lines, and sum a file list.

// → [{ tipo: 'cab'|'hunk'|'mas'|'menos'|'ctx', texto, nViejo, nNuevo }]. Lines before the first hunk (and "\ No newline") are 'cab'.
export function parsearUnificado(texto) {
  const out = [];
  let v = 0, n = 0, enHunk = false;
  for (const l of String(texto || '').split('\n')) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) { v = Number(h[1]); n = Number(h[2]); enHunk = true; out.push({ tipo: 'hunk', texto: l, nViejo: null, nNuevo: null }); continue; }
    if (!enHunk || l.startsWith('\\')) { if (l) out.push({ tipo: 'cab', texto: l, nViejo: null, nNuevo: null }); continue; }
    if (l.startsWith('+')) out.push({ tipo: 'mas', texto: l.slice(1), nViejo: null, nNuevo: n++ });
    else if (l.startsWith('-')) out.push({ tipo: 'menos', texto: l.slice(1), nViejo: v++, nNuevo: null });
    else if (l.startsWith(' ')) out.push({ tipo: 'ctx', texto: l.slice(1), nViejo: v++, nNuevo: n++ });
  }
  return out;
}
export const resumen = (archivos) => (archivos || []).reduce((a, f) => ({ archivos: a.archivos + 1, adds: a.adds + (f.adds || 0), dels: a.dels + (f.dels || 0) }), { archivos: 0, adds: 0, dels: 0 });
