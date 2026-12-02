async function req(method, url, body) {
  const opts = { method, headers: {} };
  if (body instanceof Blob || body instanceof ArrayBuffer) opts.body = body;
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

export const api = {
  get: (url) => req('GET', `/api${url}`),
  post: (url, body) => req('POST', `/api${url}`, body ?? {}),
  put: (url, body) => req('PUT', `/api${url}`, body),
  del: (url) => req('DELETE', `/api${url}`),
  upload: (url, file) => req('POST', `/api${url}?name=${encodeURIComponent(file.name)}`, file),
};

export const money = (n, cur = 'kr') =>
  `${(Number(n) || 0).toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

export const fullName = (o) => [o?.first_name, o?.last_name].filter(Boolean).join(' ');
export const sortName = (o) => [o?.last_name, o?.first_name].filter(Boolean).join(', ');
