// Preview cards: a page served on THIS machine (a dev server) or a local .html file, shown inside a board card through a <webview>.
// Only http(s) to localhost, 127.0.0.1 or [::1] (any port) is allowed, plus the private paddock-file:// origins of the folders a
// person or agent opened (main/vista-archivos.js). Everything else is refused or sent to the browser.
// The guest page gets its own in-memory session, no Node, no preload, sandbox, no permissions, no downloads, no popups.
// renderer/js/vista-core.js has the same allow-list for the page (a test keeps both in step).

const PARTICION = 'paddock-preview';   // no "persist:" prefix: cookies and storage live in memory and go away with the app
const HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_URL = 2048;

// "http://localhost:5173/x" → the normalized URL; anything not local, with a user/password, or too long → ''.
function urlLocal(u) {
  if (typeof u !== 'string' || !u || u.length > MAX_URL || /[\s\0]/.test(u)) return '';
  let x; try { x = new URL(u); } catch { return ''; }
  if (x.protocol !== 'http:' && x.protocol !== 'https:') return '';
  if (!HOSTS.has(x.hostname.toLowerCase()) || x.username || x.password) return '';
  return x.href;
}
const esLocal = (u) => !!urlLocal(u);
// "file:///srv/site/index.html" → the normalized URL of a local .html/.htm file (what a file preview shows and saves), or ''.
// Only the shape is checked here; main/vista-archivos.js checks the file itself.
function urlArchivo(u) {
  if (typeof u !== 'string' || !u || u.length > MAX_URL || /[\0\r\n]/.test(u)) return '';
  let x; try { x = new URL(u); } catch { return ''; }
  if (x.protocol !== 'file:' || x.hostname || x.username || x.password || !/\.html?$/i.test(x.pathname)) return '';
  return x.href;
}
const esArchivo = (u) => !!urlArchivo(u);
// What a preview may keep as its address: a local URL or a local .html file.
const urlVista = (u) => urlLocal(u) || urlArchivo(u);
// What a person or an agent types: "5173", ":5173", "5173/app", "localhost:3000/app" or a full URL → the local URL, or '' when not allowed.
function normalizarUrl(texto) {
  const t = String(texto ?? '').trim();
  const puerto = /^:?(\d{1,5})([/?#]\S*)?$/.exec(t);   // "5173" or "5173/app"
  if (puerto) { const n = Number(puerto[1]); return n >= 1 && n <= 65535 ? urlLocal(`http://localhost:${n}${puerto[2] || '/'}`) : ''; }
  if (/^(localhost|127\.0\.0\.1|\[::1\])([:/?#]|$)/i.test(t)) return urlLocal('http://' + t);
  return urlLocal(t);
}

// Hardens one <webview> before it attaches (will-attach-webview on the app window): forced safe preferences, only a local
// src (permitida: also the paddock-file:// origins main opened), only our partition. Returns false when the guest must not be created.
function blindarWebview(webPreferences, params, permitida = esLocal) {
  for (const k of ['preload', 'preloadURL']) delete webPreferences[k];
  Object.assign(webPreferences, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true,
    allowRunningInsecureContent: false, experimentalFeatures: false, plugins: false, webviewTag: false, partition: PARTICION });
  // Popups reach the guest's window-open handler (blindarInvitado), which always denies the new window: a local address loads in
  // the card, an outside one goes to the browser. Without this Chromium drops them silently (a target=_blank link does nothing).
  webPreferences.disablePopups = false;
  if (params) { delete params.preload; params.partition = PARTICION; }
  return !!(params && permitida(params.src));
}

// The session of the previews: deny every permission, never download, and cancel any top-level page load that is not local
// (a redirect to the internet, a link that slipped through). Sub-resources a dev page loads itself are not touched.
// archivos (main/vista-archivos.js): serves the opened folders on paddock-file://, and file:// itself answers 403 in this session,
// so a previewed page can never read a local file outside its folder (not even an <img> or <script> pointing at file://).
function blindarSesion(ses, { archivos = null, esquema = '', nuevaRespuesta = (cuerpo, o) => new Response(cuerpo, o) } = {}) {
  ses.setPermissionRequestHandler((_wc, _permiso, ok) => ok(false));
  ses.setPermissionCheckHandler(() => false);
  if (ses.setDevicePermissionHandler) ses.setDevicePermissionHandler(() => false);
  ses.on('will-download', (ev) => ev.preventDefault());
  ses.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (d, responder) => {
    responder({ cancel: d.resourceType === 'mainFrame' && !esLocal(d.url) });
  });
  if (ses.protocol && archivos && esquema) {
    ses.protocol.handle(esquema, (pedido) => archivos.servir(pedido));
    ses.protocol.handle('file', () => nuevaRespuesta('Blocked: a preview only reads files inside the folder it opened.', { status: 403 }));
  }
}

// The guest page itself: links and window.open to local pages stay in the card, the rest goes to the browser (http/https only).
// A page that keeps opening outside links cannot flood the browser: at most one every 2 s.
// mismaCarpeta(url, actual): a file page may move to another page of its own folder (same paddock-file:// origin), never elsewhere.
function blindarInvitado(wc, abrirFuera, ahora = Date.now, mismaCarpeta = () => false) {
  let ultimo = 0;
  const fuera = (url) => {
    if (!/^https?:\/\//i.test(url) || esLocal(url) || ahora() - ultimo < 2000) return;
    ultimo = ahora(); abrirFuera(url);
  };
  const actual = () => { try { return wc.getURL(); } catch { return ''; } };
  const permitida = (url) => esLocal(url) || mismaCarpeta(url, actual());
  wc.setWindowOpenHandler(({ url }) => {
    if (permitida(url)) wc.loadURL(url).catch(() => {});
    else fuera(url);
    return { action: 'deny' };
  });
  const vigilar = (ev, url) => { if (!permitida(url)) { ev.preventDefault(); fuera(url); } };
  wc.on('will-navigate', (ev, url) => vigilar(ev, ev.url || url));
  wc.on('will-redirect', (ev, url, _enSitio, principal) => { if (ev.isMainFrame ?? principal) vigilar(ev, ev.url || url); });
  wc.on('will-attach-webview', (ev) => ev.preventDefault());   // a preview never nests another webview
}

module.exports = { PARTICION, HOSTS, urlLocal, esLocal, urlArchivo, esArchivo, urlVista, normalizarUrl, blindarWebview, blindarSesion, blindarInvitado };
