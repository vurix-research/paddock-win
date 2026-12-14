// New version notice, pure part: compare versions and read GitHub's "latest release" answer.
const REPO = 'vurix-research/paddock-ia-agent';
const URL_API = `https://api.github.com/repos/${REPO}/releases/latest`;
const URL_RELEASES = `https://github.com/${REPO}/releases/`;

// "v0.1.10" → [0, 1, 10]; anything else → null (pre-releases like 0.2.0-beta are ignored).
function partes(v) {
  const m = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(String(v || '').trim());
  return m ? m.slice(1).map(Number) : null;
}
// true when b is newer than a.
function masNueva(a, b) {
  const x = partes(a), y = partes(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] > x[i];
  return false;
}
// GitHub JSON → { version, url } of a newer, published, non-draft release, or null.
function nuevaDe(actual, j) {
  if (!j || typeof j !== 'object' || j.draft || j.prerelease) return null;
  const v = String(j.tag_name || '').replace(/^v/, '');
  if (!masNueva(actual, v)) return null;
  const url = typeof j.html_url === 'string' && j.html_url.startsWith(URL_RELEASES) ? j.html_url : URL_RELEASES + 'latest';
  return { version: v, url };
}

module.exports = { URL_API, URL_RELEASES, partes, masNueva, nuevaDe };
