// Bridge between the page and the main process. The page only sees these functions (contextIsolation on).
// A command to run is never passed in: consoles are requested by agent id.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const oyente = (canal) => (fn) => {
  const h = (_ev, ...args) => fn(...args);
  ipcRenderer.on(canal, h);
  return () => ipcRenderer.removeListener(canal, h);
};

contextBridge.exposeInMainWorld('paddock', {
  info: () => ipcRenderer.invoke('app:info'),
  ajustes: {
    leer: () => ipcRenderer.invoke('ajustes:leer'),
    guardar: (cambios) => ipcRenderer.invoke('ajustes:guardar', cambios),
    guardarAgentes: (lista) => ipcRenderer.invoke('agentes:guardar', lista),
    restaurarAgentes: () => ipcRenderer.invoke('agentes:restaurar'),
    catalogo: () => ipcRenderer.invoke('agentes:catalogo'),
    agregarCatalogo: (id) => ipcRenderer.invoke('agentes:agregar-catalogo', String(id)),
  },
  elegirCarpeta: (titulo) => ipcRenderer.invoke('dialogo:carpeta', titulo),
  // Preview cards: open the page in the browser, show/hide the inspector of one preview (by its webview id), resolve or pick a local .html file
  vista: { abrirFuera: (url) => ipcRenderer.invoke('vista:abrirFuera', String(url)), inspector: (id) => ipcRenderer.invoke('vista:inspector', Number(id)),
    archivo: (texto) => ipcRenderer.invoke('vista:archivo', String(texto)), elegirArchivo: (titulo) => ipcRenderer.invoke('vista:elegirArchivo', String(titulo || '')) },
  boveda: { leer: () => ipcRenderer.invoke('boveda:leer'), alCambiar: oyente('boveda:cambio'), nota: (rel) => ipcRenderer.invoke('boveda:nota', String(rel)), abrir: (rel) => ipcRenderer.invoke('obsidian:abrir', String(rel)) },
  // Memory notes in the vault, board images, repo graph, diagram export
  memoria: { leer: (cwd) => ipcRenderer.invoke('memoria:leer', cwd ? String(cwd) : ''), guardar: (ambito, cwd, texto) => ipcRenderer.invoke('memoria:guardar', String(ambito), cwd ? String(cwd) : '', String(texto)) },
  imagenes: { guardar: (dataUrl) => ipcRenderer.invoke('imagenes:guardar', String(dataUrl)), leer: (archivo) => ipcRenderer.invoke('imagenes:leer', String(archivo)), exportar: (base64) => ipcRenderer.invoke('imagenes:exportar', String(base64)) },
  repo: { grafo: (cwd) => ipcRenderer.invoke('repo:grafo', String(cwd)) },
  exportar: { guardar: (nombre, tipo, contenido) => ipcRenderer.invoke('exportar:guardar', String(nombre), String(tipo), String(contenido)) },
  // Dictation. The recording goes up as bytes, text comes back; the API key can only be written, never read.
  notion: { estado: () => ipcRenderer.invoke('notion:estado'), alCambiar: oyente('notion:estado'), guardarClave: (k) => ipcRenderer.invoke('notion:clave-guardar', String(k)), borrarClave: () => ipcRenderer.invoke('notion:clave-borrar'), sincronizar: () => ipcRenderer.invoke('notion:sincronizar') },
  combustible: { desglose: (sessionId, cwd) => ipcRenderer.invoke('combustible:desglose', String(sessionId || ''), String(cwd || '')) },   // fuel: what fills the context of a session (numbers only)
  // phone notice: ask for one, send a test, store or delete a secret (never read back)
  celular: { avisar: (a) => ipcRenderer.invoke('celular:avisar', a), probar: () => ipcRenderer.invoke('celular:probar'), estado: () => ipcRenderer.invoke('celular:estado'),
    guardarSecreto: (cual, v) => ipcRenderer.invoke('celular:secreto-guardar', String(cual), String(v)), borrarSecreto: (cual) => ipcRenderer.invoke('celular:secreto-borrar', String(cual)) },
  voz: { transcribir: (bytes, mime) => ipcRenderer.invoke('voz:transcribir', bytes, String(mime || '')), clave: () => ipcRenderer.invoke('voz:clave'), guardarClave: (k) => ipcRenderer.invoke('voz:clave-guardar', String(k)), borrarClave: () => ipcRenderer.invoke('voz:clave-borrar'),
    local: { estado: () => ipcRenderer.invoke('voz:local-estado'), bajar: () => ipcRenderer.invoke('voz:local-bajar'), cancelar: () => ipcRenderer.invoke('voz:local-cancelar'), borrar: () => ipcRenderer.invoke('voz:local-borrar'), alCambiar: oyente('voz:local-estado') } },
  pty: {
    crear: (agenteId, cwd, cols, rows, consolaId, retomar, orq, perfil, memoria, preparar) => ipcRenderer.invoke('pty:crear', { agenteId: String(agenteId), preparar: preparar === true, perfil: perfil ? String(perfil) : '', memoria: typeof memoria === 'boolean' ? memoria : null, cwd: cwd ? String(cwd) : '', cols, rows, consolaId, retomar: retomar === true ? true : (retomar ? String(retomar) : false), orq: orq && typeof orq === 'object' ? { nombre: String(orq.nombre || ''), conectadas: Array.isArray(orq.conectadas) ? orq.conectadas.slice(0, 40).map((x) => ({ nombre: String(x.nombre), agente: String(x.agente) })) : [] } : undefined }),
    escribir: (id, datos) => ipcRenderer.send('pty:escribir', id, String(datos)),
    tamano: (id, cols, rows) => ipcRenderer.send('pty:tamano', id, cols, rows),
    dibujado: (id, n) => ipcRenderer.send('pty:dibujado', id, n),
    cerrar: (id) => ipcRenderer.send('pty:cerrar', id),
    congelar: (ids, si) => ipcRenderer.invoke('pty:congelar', Array.isArray(ids) ? ids.map(Number) : [], si === true),
    alDatos: oyente('pty:datos'),
    alSalir: oyente('pty:salida'),
  },
  hooks: { alEvento: oyente('hook:evento') },
  // Consoles working in the same repo (claude-coord files) and the git root of a folder
  coord: { alCambiar: oyente('coord:repos'), leer: () => ipcRenderer.invoke('coord:repos'), proyectoDe: (cwd) => ipcRenderer.invoke('proyecto:de', String(cwd)) },
  // Plan usage (from Claude's statusline), token charts, profiles and git of a console's folder
  plan: { alUso: oyente('plan:uso') },
  rendimiento: { medir: (lista) => ipcRenderer.invoke('rendimiento:medir', lista) },
  uso: { leer: (sesiones, otras) => ipcRenderer.invoke('uso:leer', sesiones, otras) },
  perfiles: { guardar: (lista) => ipcRenderer.invoke('perfiles:guardar', lista) },
  // Worktrees per agent: the page sends the console's folder, a branch name and yes/no choices; git runs in the main process.
  worktree: { sugerir: (cwd, nombre) => ipcRenderer.invoke('worktree:sugerir', String(cwd), String(nombre || '')), crear: (cwd, rama, nombre) => ipcRenderer.invoke('worktree:crear', String(cwd), String(rama || ''), String(nombre || '')), ajustes: (cwd) => ipcRenderer.invoke('worktree:ajustes', String(cwd)), guardarAjustes: (cwd, a) => ipcRenderer.invoke('worktree:ajustesGuardar', String(cwd), { copiar: Array.isArray(a && a.copiar) ? a.copiar.slice(0, 20).map(String) : [], preparar: String((a && a.preparar) || '') }), revisarFusion: (cwd) => ipcRenderer.invoke('worktree:revisarFusion', String(cwd)), diff: (cwd, modo) => ipcRenderer.invoke('worktree:diff', String(cwd), String(modo || '')), diffArchivo: (cwd, modo, ruta) => ipcRenderer.invoke('worktree:diffArchivo', String(cwd), String(modo || ''), String(ruta)), fusionar: (cwd) => ipcRenderer.invoke('worktree:fusionar', String(cwd)), stats: (cwd) => ipcRenderer.invoke('worktree:stats', String(cwd)), resolver: (ganador, ...perdedores) => ipcRenderer.invoke('worktree:resolver', String(ganador), ...perdedores.slice(0, 3).map(String)), pr: (cwd) => ipcRenderer.invoke('worktree:pr', String(cwd)), quitar: (cwd) => ipcRenderer.invoke('worktree:quitar', String(cwd)) },
  git: { estado: (cwd) => ipcRenderer.invoke('git:estado', String(cwd)), log: (cwd) => ipcRenderer.invoke('git:log', String(cwd)), accion: (cwd, accion, mensaje) => ipcRenderer.invoke('git:accion', String(cwd), String(accion), mensaje === undefined ? '' : String(mensaje)) },
  checkpoint: { guardar: (cwd, id) => ipcRenderer.invoke('checkpoint:guardar', String(cwd), String(id)), listar: (cwd, id) => ipcRenderer.invoke('checkpoint:listar', String(cwd), String(id)), diff: (cwd, id, sha) => ipcRenderer.invoke('checkpoint:diff', String(cwd), String(id), String(sha)), diffArchivo: (cwd, id, sha, ruta) => ipcRenderer.invoke('checkpoint:diffArchivo', String(cwd), String(id), String(sha), String(ruta)), restaurar: (cwd, id, sha) => ipcRenderer.invoke('checkpoint:restaurar', String(cwd), String(id), String(sha)) },
  ci: { estado: (cwd, forzar) => ipcRenderer.invoke('ci:estado', String(cwd), forzar === true), abrir: (cwd) => ipcRenderer.invoke('ci:abrir', String(cwd)) },
  // `paddock` CLI: requests arrive here (id, { c, cmd, args }); the page answers with responder(id, { ok, datos | error }).
  puente: { alPeticion: oyente('paddock:peticion'), responder: (id, r) => ipcRenderer.send('paddock:respuesta', id, r) },
  // Outside Claude sessions (other terminals): the list, a jump to one of them (by session id) and the way back.
  sistema: { medir: () => ipcRenderer.invoke('sistema:medir') },
  apps: { lista: () => ipcRenderer.invoke('apps:lista'), alCambiar: oyente('apps:lista'), ir: (id) => ipcRenderer.invoke('apps:ir', String(id)), minimizar: (id) => ipcRenderer.invoke('apps:minimizar', String(id)), icono: (id) => ipcRenderer.invoke('apps:icono', String(id)), tablero: (id, on) => ipcRenderer.invoke('apps:tablero', String(id), on === true),
    instaladas: () => ipcRenderer.invoke('apps:instaladas'), iconoInstalada: (id) => ipcRenderer.invoke('apps:iconoInstalada', String(id)),
    agregar: (id, bloque) => ipcRenderer.invoke('apps:agregar', String(id), bloque === true),
    agregarPropia: (o) => ipcRenderer.invoke('apps:agregarPropia', { nombre: String((o && o.nombre) || ''), comando: String((o && o.comando) || ''), url: String((o && o.url) || '') }),
    quitar: (id) => ipcRenderer.invoke('apps:quitar', String(id)), deshacerQuitar: (id) => ipcRenderer.invoke('apps:deshacerQuitar', id == null ? '' : String(id)), mover: (id, dir) => ipcRenderer.invoke('apps:mover', String(id), Number(dir)) },
  externas: { lista: () => ipcRenderer.invoke('externas:lista'), alCambiar: oyente('externas:lista'), vista: (id) => ipcRenderer.invoke('externas:vista', String(id)), alVista: oyente('externas:vista'), ir: (id) => ipcRenderer.invoke('externas:ir', String(id)), miniatura: (id) => ipcRenderer.invoke('externas:miniatura', String(id)), volver: () => ipcRenderer.invoke('externas:volver'), cerrar: (id) => ipcRenderer.invoke('externas:cerrar', String(id)), enviar: (id, texto, tipo) => ipcRenderer.invoke('externas:enviar', String(id), String(texto), tipo === 'keys' ? 'keys' : 'text'), retomar: (id, cwd) => ipcRenderer.invoke('externas:retomar', String(id), String(cwd || '')) },
  // One-sentence summaries for the Pit wall ({ p, r } or null).
  resumen: (d) => ipcRenderer.invoke('resumen:pedir', d),
  // Path on disk of a dropped file ('' when it has none).
  rutaArchivo: (f) => webUtils.getPathForFile(f),
  musica: { estado: () => ipcRenderer.invoke('musica:estado'), accion: (id, que) => ipcRenderer.invoke('musica:accion', String(id), String(que)), tapa: (url) => ipcRenderer.invoke('musica:tapa', String(url)) },
  // Stuck agents of the consoles in the board (JSON text in, ids out) and search of past conversations (text in, matches out).
  atasco: { revisar: (items) => ipcRenderer.invoke('atasco:revisar', String(items)) },
  sesiones: { buscar: (q) => ipcRenderer.invoke('sesiones:buscar', String(q)) },
  sesionResumible: (id, cwd) => ipcRenderer.invoke('sesion:resumible', String(id), cwd ? String(cwd) : ''),
  abrirFuera: (agenteId, cwd, memoria) => ipcRenderer.invoke('agentes:abrir-fuera', String(agenteId), cwd ? String(cwd) : '', typeof memoria === 'boolean' ? memoria : null),
  traspaso: { archivo: () => ipcRenderer.invoke('traspaso:archivo'), existe: (r) => ipcRenderer.invoke('traspaso:existe', String(r)), leer: (r) => ipcRenderer.invoke('traspaso:leer', String(r)), borrar: (r) => ipcRenderer.send('traspaso:borrar', String(r)) },
  objetivo: { correr: (cwd, comando) => ipcRenderer.invoke('objetivo:correr', String(cwd), String(comando)) },
  // Servers (ports in LISTEN) of each agent: { cardId: [{ puerto, pid, comando }] }; stop one (main checks that it belongs to that agent)
  version: { leer: () => ipcRenderer.invoke('version:leer'), alNueva: oyente('version:nueva'), abrir: () => ipcRenderer.invoke('version:abrir') },
  puertos: { leer: () => ipcRenderer.invoke('puertos:leer'), alCambiar: oyente('puertos:mapa'), parar: (id, pid, puerto) => ipcRenderer.invoke('puertos:parar', String(id), Number(pid), Number(puerto)) },
  tablero: { leer: () => ipcRenderer.invoke('tablero:leer'), guardar: (t) => ipcRenderer.invoke('tablero:guardar', t), guardarSync: (t) => ipcRenderer.sendSync('tablero:guardar-sync', t), alPedirGuardado: oyente('tablero:guardar-ya'), guardadoFinal: () => ipcRenderer.send('tablero:guardado-final') },
  presets: { leer: () => ipcRenderer.invoke('presets:leer'), guardar: (l) => ipcRenderer.invoke('presets:guardar', l) },
  avisar: (titulo, texto, id) => ipcRenderer.send('aviso:mostrar', String(titulo), String(texto), id == null ? '' : String(id)),
  alSaltar: oyente('saltar:necesita'),
  portapapeles: { leer: () => ipcRenderer.invoke('portapapeles:leer'), escribir: (t) => ipcRenderer.send('portapapeles:escribir', String(t)) },
  ventana: { accion: (a) => ipcRenderer.send('ventana:accion', a), estado: () => ipcRenderer.invoke('ventana:estado'), alCambiar: oyente('ventana:estado') },
});
