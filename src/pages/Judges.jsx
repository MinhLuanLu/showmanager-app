import { useMemo, useState } from 'react';
import { api, sortName, pageHref } from '../api.js';
import { useT } from '../i18n.jsx';
import { Combobox, EditableTable, Field, invalidateLookups, useApi, useLookups, useToast } from '../components/ui.jsx';

export default function Judges() {
  const { t } = useT();
  const [tab, setTab] = useState('assign');
  return (
    <>
      <div className="page-head">
        <div><h1>{t('Judges')}</h1><div className="muted">Decide which judge judges which breed / catalogue range.</div></div>
        <div className="row" style={{ flex: '0 0 auto' }}>
          <a className="btn auto" href={pageHref('/print/judge-catalog')} target="_blank" rel="noreferrer">🖨 Judge catalogues</a>
          <a className="btn auto" href={pageHref('/print/judge-list')} target="_blank" rel="noreferrer">🖨 Judge list</a>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === 'assign' ? 'on' : ''} onClick={() => setTab('assign')}>{t('Judge assignments')}</button>
        <button className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>{t('Judges')}</button>
      </div>
      {tab === 'assign' ? <Assignments /> : (
        <EditableTable table="judges" onChanged={invalidateLookups} columns={[
          { key: 'id', label: t('No.'), type: 'number' }, { key: 'last_name', label: t('Last name') }, { key: 'first_name', label: t('First name') },
          { key: 'address', label: t('Address') }, { key: 'postcode', label: t('Postcode'), width: 80 }, { key: 'city', label: t('City') },
          { key: 'country', label: t('Country') }, { key: 'club', label: t('Club'), width: 70 }, { key: 'email', label: t('Email') }, { key: 'phone', label: t('Phone') },
        ]} />
      )}
    </>
  );
}

function Assignments() {
  const { t } = useT();
  const toast = useToast();
  const lookups = useLookups();
  const [rows, reload] = useApi('/assignments');
  const [ranges, reloadRanges] = useApi('/catalog/ranges');
  const [unassigned, reloadUn] = useApi('/assignments/unassigned');
  const [form, setForm] = useState({ judge_id: null, breed_id: null, from_no: '', to_no: '' });
  const [judgeFilter, setJudgeFilter] = useState('');

  const rangeByBreed = useMemo(() => Object.fromEntries((ranges || []).map((r) => [r.breed_id, r])), [ranges]);
  const refresh = () => { reload(); reloadRanges(); reloadUn(); };
  if (!lookups || !rows) return <p className="muted">Loading…</p>;

  // Only offer breeds that actually have animals in this show.
  const breedOptions = (ranges || []).map((r) => ({ value: r.breed_id, label: r.breed_name, hint: r.min_no != null ? `${r.min_no}–${r.max_no} · ${r.animals}` : `${r.animals}` }));
  const judgeOptions = lookups.judges.map((j) => ({ value: j.id, label: sortName(j), hint: j.country }));

  const pickBreed = (id) => {
    const r = rangeByBreed[id];
    setForm((f) => ({ ...f, breed_id: id, from_no: r?.min_no ?? '', to_no: r?.max_no ?? '' }));
  };
  const add = async () => {
    try {
      await api.post('/assignments', form);
      setForm((f) => ({ ...f, breed_id: null, from_no: '', to_no: '' }));
      refresh();
      toast(t('Saved'));
    } catch (e) { toast(e.message, true); }
  };
  const update = async (row, k, v) => {
    try { await api.put(`/assignments/${row.id}`, { [k]: v === '' ? null : v }); refresh(); } catch (e) { toast(e.message, true); }
  };
  const remove = async (row) => { await api.del(`/assignments/${row.id}`); refresh(); };

  const shown = judgeFilter ? rows.filter((r) => String(r.judge_id) === judgeFilter) : rows;
  const perJudge = rows.reduce((m, r) => { m[r.judge_id] = (m[r.judge_id] || 0) + r.animals; return m; }, {});
  const unassignedBreeds = Object.values((unassigned || []).reduce((m, a) => {
    m[a.breed_id] ||= { breed_id: a.breed_id, name: a.breed_name, n: 0 }; m[a.breed_id].n++; return m;
  }, {}));

  return (
    <div className="split" style={{ gridTemplateColumns: '1fr 320px' }}>
      <div>
        <div className="card">
          <h2>{t('Assign')}</h2>
          <div className="row" onKeyDown={(e) => { if (e.key === 'Enter' && !e.defaultPrevented && form.judge_id && form.breed_id) add(); }}>
            <Field label={t('Judge')}><Combobox options={judgeOptions} value={form.judge_id} onChange={(v) => setForm((f) => ({ ...f, judge_id: v }))} /></Field>
            <Field label={t('Breed')}><Combobox options={breedOptions} value={form.breed_id} onChange={pickBreed} /></Field>
            <Field label={`${t('Catalogue no.')} ${t('From').toLowerCase()}`} className="auto"><input type="number" style={{ width: 100 }} value={form.from_no} onChange={(e) => setForm((f) => ({ ...f, from_no: e.target.value }))} /></Field>
            <Field label={t('To')} className="auto"><input type="number" style={{ width: 100 }} value={form.to_no} onChange={(e) => setForm((f) => ({ ...f, to_no: e.target.value }))} /></Field>
            <div className="auto" style={{ marginBottom: 10 }}><button className="primary" disabled={!form.judge_id || !form.breed_id} onClick={add}>+ {t('Assign')}</button></div>
          </div>
          <div className="muted small">Picking a breed fills in its full catalogue range. Narrow it to split a big breed between several judges.</div>
        </div>

        <div className="row" style={{ marginBottom: 10 }}>
          <select value={judgeFilter} onChange={(e) => setJudgeFilter(e.target.value)} style={{ maxWidth: 300 }}>
            <option value="">{t('All judges')}</option>
            {lookups.judges.filter((j) => perJudge[j.id] !== undefined).map((j) => <option key={j.id} value={j.id}>{sortName(j)} ({perJudge[j.id]})</option>)}
          </select>
          {judgeFilter && <a className="btn auto" href={`/print/judge-catalog?judge=${judgeFilter}`} target="_blank" rel="noreferrer">🖨 Judge catalogue</a>}
        </div>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>{t('Judge')}</th><th>{t('Breed')}</th><th className="num">{t('From')}</th><th className="num">{t('To')}</th><th className="num">{t('Animals')}</th><th /></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td>
                    <select value={r.judge_id} onChange={(e) => update(r, 'judge_id', Number(e.target.value))}>
                      {lookups.judges.map((j) => <option key={j.id} value={j.id}>{sortName(j)}</option>)}
                    </select>
                  </td>
                  <td>{r.breed_name}</td>
                  <td className="num"><input type="number" defaultValue={r.from_no ?? ''} key={`f${r.id}-${r.from_no}`} style={{ width: 90 }} onBlur={(e) => e.target.value !== String(r.from_no ?? '') && update(r, 'from_no', e.target.value)} /></td>
                  <td className="num"><input type="number" defaultValue={r.to_no ?? ''} key={`t${r.id}-${r.to_no}`} style={{ width: 90 }} onBlur={(e) => e.target.value !== String(r.to_no ?? '') && update(r, 'to_no', e.target.value)} /></td>
                  <td className="num">{r.animals}</td>
                  <td className="right"><button className="ghost danger" onClick={() => remove(r)}>✕</button></td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={6} className="muted center">{t('Nothing here yet.')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>{t('Animals without a judge')} ({unassigned?.length ?? 0})</h2>
        {unassignedBreeds.length === 0 ? <p className="muted">✓ All animals have a judge.</p> : (
          <table className="t dense">
            <tbody>
              {unassignedBreeds.map((b) => (
                <tr key={b.breed_id} className="click" onClick={() => pickBreed(b.breed_id)} title="Click to assign">
                  <td>{b.name}</td><td className="num">{b.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
