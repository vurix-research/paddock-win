// Parser for the @mentions in the order bar (no DOM).
// "@Kira @Vex run the tests" → { destinos: ['Kira', 'Vex'], texto: 'run the tests', desconocidas: [] }
// Names can contain spaces ("Kira 2"): the longest known name is tried first.
const esLimite = (c) => c === undefined || /[\s,.;:!?)]/.test(c);

export function parsearOrden(entrada, nombres) {
  const s = String(entrada ?? '');
  const ordenados = [...new Set(nombres)].sort((a, b) => b.length - a.length);
  const destinos = [], desconocidas = [];
  let resto = '', i = 0;
  while (i < s.length) {
    if (s[i] === '@' && (i === 0 || /\s/.test(s[i - 1]))) {
      const bajo = s.slice(i + 1).toLowerCase();
      const n = ordenados.find((x) => bajo.startsWith(x.toLowerCase()) && esLimite(s[i + 1 + x.length]));
      if (n) { if (!destinos.includes(n)) destinos.push(n); i += 1 + n.length; continue; }
      const m = /^@([^\s,.;:!?)@]+)/.exec(s.slice(i));
      if (m && m[1]) { desconocidas.push(m[1]); i += m[0].length; continue; }
    }
    resto += s[i++];
  }
  return { destinos, texto: resto.replace(/\s+/g, ' ').trim(), desconocidas };
}

// Mention being typed under the cursor: "hi @An|" → { desde: 5, consulta: 'An' }. null if the cursor is not in a mention.
export function mencionActiva(texto, cursor, nombres = []) {
  const antes = String(texto).slice(0, cursor);
  const i = antes.lastIndexOf('@');
  if (i < 0 || (i > 0 && !/\s/.test(antes[i - 1]))) return null;
  const consulta = antes.slice(i + 1);
  // With spaces, the mention stays open only while a known name starts the same way (e.g. "Kira 2").
  if (/\s/.test(consulta) && !nombres.some((n) => n.toLowerCase().startsWith(consulta.toLowerCase()))) return null;
  return { desde: i, consulta };
}

export const filtrarNombres = (nombres, consulta) => {
  const q = String(consulta).toLowerCase();
  return nombres.filter((n) => n.toLowerCase().startsWith(q)).concat(q ? nombres.filter((n) => !n.toLowerCase().startsWith(q) && n.toLowerCase().includes(q)) : []);
};

// Replaces the mention being typed with the chosen name (plus a space).
export function insertarMencion(texto, cursor, nombre) {
  const m = mencionActiva(texto, cursor, [nombre]);
  const desde = m ? m.desde : cursor;
  const nuevo = texto.slice(0, desde) + '@' + nombre + ' ' + texto.slice(cursor);
  return { texto: nuevo, cursor: desde + nombre.length + 2 };
}
