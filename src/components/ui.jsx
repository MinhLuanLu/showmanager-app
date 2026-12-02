import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, STATIC } from '../api.js';
import { useT } from '../i18n.jsx';

// ------------------------------------------------------------ toast
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState(null);
  const timer = useRef();
  const show = useCallback((text, isError = false) => {
    setMsg({ text, isError });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), isError ? 6000 : 2200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && <div className={`toast ${msg.isError ? 'err' : ''}`} onClick={() => setMsg(null)}>{msg.text}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Link to a file from the API (Excel export, backup). In the static build the file is made in the browser. */
export function DownloadLink({ url, className = 'btn auto', children }) {
  const toast = useToast();
  if (!STATIC) return <a className={className} href={`/api${url}`}>{children}</a>;
  const click = (e) => { e.preventDefault(); api.download(url).catch((err) => toast(err.message, true)); };
  return <a className={className} href="#" onClick={click}>{children}</a>;
}

// ------------------------------------------------------------ data loading
export function useApi(url, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    if (!url) return Promise.resolve();
    return api.get(url).then(setData, (e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => { load(); }, [load]);
  return [data, load, error, setData];
}

/** Lookups shared by many pages (breeds, colours, ...). Cached for the session, refreshable. */
let lookupCache = null;
let lookupPromise = null;
export function invalidateLookups() { lookupCache = null; lookupPromise = null; }
export function useLookups() {
  const [l, setL] = useState(lookupCache);
  useEffect(() => {
    if (lookupCache) return;
    lookupPromise ||= Promise.all(['groups', 'breeds', 'colors', 'variants', 'clubs', 'judges'].map((t) => api.get(`/${t}`)))
      .then(([groups, breeds, colors, variants, clubs, judges]) => {
        const by = (arr, k = 'id') => Object.fromEntries(arr.map((x) => [x[k], x]));
        lookupCache = { groups, breeds, colors, variants, clubs, judges,
          groupById: by(groups), breedById: by(breeds), colorById: by(colors), variantById: by(variants), clubByCode: by(clubs, 'code') };
        return lookupCache;
      });
    lookupPromise.then(setL);
  }, []);
  return l;
}

// ------------------------------------------------------------ combobox (searchable select)
export function Combobox({ options, value, onChange, placeholder, autoFocus, inputRef, onEnter, allowEmpty = true }) {
  const { t } = useT();
  const [q, setQ] = useState(null); // null = not typing
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const listRef = useRef();
  const selected = options.find((o) => String(o.value) === String(value));

  const filtered = useMemo(() => {
    if (!q) return options.slice(0, 300);
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const out = options.filter((o) => {
      const hay = `${o.value} ${o.label} ${o.hint || ''}`.toLowerCase();
      return terms.every((term) => hay.includes(term));
    });
    // exact id match first
    out.sort((a, b) => (String(b.value) === q) - (String(a.value) === q));
    return out.slice(0, 300);
  }, [q, options]);

  useEffect(() => { setHi(0); }, [q]);
  useEffect(() => {
    const el = listRef.current?.children[hi];
    el?.scrollIntoView({ block: 'nearest' });
  }, [hi]);

  const pick = (o) => { onChange(o ? o.value : null); setQ(null); setOpen(false); };

  return (
    <div className="combo">
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        value={q ?? (selected ? selected.label : '')}
        placeholder={placeholder || t('Type to search')}
        onFocus={(e) => { setOpen(true); e.target.select(); }}
        onBlur={() => setTimeout(() => { setOpen(false); setQ(null); }, 150)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); if (!e.target.value && allowEmpty) onChange(null); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, filtered.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === 'Enter') {
            if (open && filtered[hi] && q !== null) { e.preventDefault(); pick(filtered[hi]); }
            else if (onEnter) { e.preventDefault(); onEnter(); }
          } else if (e.key === 'Escape') { setOpen(false); setQ(null); }
          else if (e.key === 'Tab' && open && q && filtered[hi]) pick(filtered[hi]);
        }}
      />
      {open && filtered.length > 0 && (
        <div className="combo-list" ref={listRef}>
          {filtered.map((o, i) => (
            <div key={o.value} className={`combo-item ${i === hi ? 'hi' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setHi(i)}>
              <span>{o.label}{o.hint && <span className="muted small"> · {o.hint}</span>}</span>
              <span className="id">{o.value}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ small form helpers
export function Field({ label, children, className = '' }) {
  return <label className={`f ${className}`}><span>{label}</span>{children}</label>;
}
export function Check({ label, checked, onChange }) {
  return <label className="chk"><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked ? 1 : 0)} />{label}</label>;
}
export function SexToggle({ value, onChange }) {
  const { t } = useT();
  return (
    <div className="seg">
      <button type="button" className={value === '1,0' ? 'on' : ''} onClick={() => onChange('1,0')}>♂ {t('Male')} 1,0</button>
      <button type="button" className={value === '0,1' ? 'on' : ''} onClick={() => onChange('0,1')}>♀ {t('Female')} 0,1</button>
    </div>
  );
}

/** Colours allowed for a breed (its colour-number range); falls back to all colours. */
export function colorOptionsFor(lookups, breedId, showAll) {
  const b = lookups.breedById[breedId];
  let list = lookups.colors;
  if (!showAll && b && b.color_to > 0) {
    const inRange = list.filter((c) => c.id >= b.color_from && c.id <= b.color_to);
    if (inRange.length) list = inRange;
  }
  return list.map((c) => ({ value: c.id, label: c.name || `#${c.id}` }));
}

// ------------------------------------------------------------ editable reference table
export function EditableTable({ table, columns, pk = 'id', onChanged }) {
  const { t } = useT();
  const toast = useToast();
  const [rows, reload] = useApi(`/${table}`);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState(null);
  const [limit, setLimit] = useState(200);

  const shown = useMemo(() => {
    if (!rows) return [];
    const s = q.toLowerCase();
    return s ? rows.filter((r) => columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(s))) : rows;
  }, [rows, q, columns]);

  const save = async (row, key, value) => {
    if (String(row[key] ?? '') === String(value ?? '')) return;
    try {
      await api.put(`/${table}/${encodeURIComponent(row[pk])}`, { [key]: value });
      row[key] = value;
      invalidateLookups(); onChanged?.();
      toast(t('Saved'));
    } catch (e) { toast(e.message, true); reload(); }
  };
  const create = async () => {
    try {
      await api.post(`/${table}`, draft);
      setDraft(null); invalidateLookups(); onChanged?.(); reload(); toast(t('Saved'));
    } catch (e) { toast(e.message, true); }
  };
  const remove = async (row) => {
    if (!confirm(`${t('Delete')} ${row[pk]}?`)) return;
    try { await api.del(`/${table}/${encodeURIComponent(row[pk])}`); invalidateLookups(); reload(); }
    catch (e) { toast(e.message, true); }
  };

  const input = (c, value, onCommit, autoFocus) => {
    if (c.type === 'bool') return <input type="checkbox" checked={!!value} onChange={(e) => onCommit(e.target.checked ? 1 : 0)} />;
    if (c.options) return (
      <select value={value ?? ''} onChange={(e) => onCommit(e.target.value === '' ? null : (c.type === 'number' ? Number(e.target.value) : e.target.value))}>
        <option value="">—</option>
        {c.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
    return <input defaultValue={value ?? ''} type={c.type === 'number' ? 'number' : 'text'} autoFocus={autoFocus}
      style={c.width ? { width: c.width } : undefined}
      onBlur={(e) => onCommit(c.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />;
  };

  return (
    <div>
      <div className="row" style={{ marginBottom: 10 }}>
        <input placeholder={t('Search…')} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
        <span className="auto muted">{shown.length} {t('rows')}</span>
        <button className="auto primary" onClick={() => setDraft({})}>+ {t('Add')}</button>
      </div>
      {draft && (
        <div className="card">
          <div className="row">
            {columns.map((c) => (
              <Field key={c.key} label={c.label + (c.key === pk && pk === 'id' ? ' (auto)' : '')}>
                {input(c, draft[c.key], (v) => setDraft((d) => ({ ...d, [c.key]: v })), c === columns[0])}
              </Field>
            ))}
            <div className="auto" style={{ marginBottom: 10, display: 'flex', gap: 6 }}>
              <button className="primary" onMouseDown={(e) => e.preventDefault()} onClick={create}>{t('Save')}</button>
              <button onClick={() => setDraft(null)}>{t('Cancel')}</button>
            </div>
          </div>
        </div>
      )}
      <div className="table-wrap" style={{ maxHeight: '70vh' }}>
        <table className="t dense">
          <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}<th /></tr></thead>
          <tbody>
            {shown.slice(0, limit).map((r) => (
              <tr key={r[pk]}>
                {columns.map((c) => (
                  <td key={c.key}>
                    {c.key === pk ? <b>{r[pk]}</b> : c.render ? c.render(r) : input(c, r[c.key], (v) => save(r, c.key, v))}
                  </td>
                ))}
                <td className="right"><button className="ghost danger" onClick={() => remove(r)} title={t('Delete')}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > limit && <button style={{ marginTop: 8 }} onClick={() => setLimit((l) => l + 500)}>Show more ({shown.length - limit})</button>}
    </div>
  );
}
