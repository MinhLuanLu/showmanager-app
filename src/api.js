/** true in the static build (npm run build:static): no server, the data lives in this browser. */
export const STATIC = import.meta.env.VITE_STATIC === '1';

const local = STATIC ? () => import('./local/api.js') : null;

async function req(method, url, body) {
  if (STATIC) return (await local()).request(method, url, body);
  const opts = { method, headers: {} };
  if (body instanceof Blob || body instanceof ArrayBuffer) opts.body = body;
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  const res = await fetch(`/api${url}`, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

export const api = {
  get: (url) => req('GET', url),
  post: (url, body) => req('POST', url, body ?? {}),
  put: (url, body) => req('PUT', url, body),
  del: (url) => req('DELETE', url),
  upload: (url, file) => req('POST', `${url}?name=${encodeURIComponent(file.name)}`, file),
  /** Static build only: makes an export / backup file in the browser and downloads it. */
  download: async (url) => (await local()).download(url),
  restoreBackup: async (file) => (await local()).restoreBackup(file),
};

/** href for an app page opened in a new tab (print views). The static build uses #/ routes. */
export const pageHref = (path) => (STATIC ? `${import.meta.env.BASE_URL}#${path}` : path);

export const money = (n, cur = 'kr') =>
  `${(Number(n) || 0).toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

export const fullName = (o) => [o?.first_name, o?.last_name].filter(Boolean).join(' ');
export const sortName = (o) => [o?.last_name, o?.first_name].filter(Boolean).join(', ');
