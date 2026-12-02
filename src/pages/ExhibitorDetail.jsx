import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, money, fullName } from '../api.js';
import { useT } from '../i18n.jsx';
import { Check, Combobox, Field, SexToggle, colorOptionsFor, useApi, useLookups, useToast } from '../components/ui.jsx';

const EMPTY_ANIMAL = { breed_id: null, color_id: null, variant_id: null, sex: '1,0', young: 0, own_breed: 0, collection: '', price: '', ring_no: '', note: '', count: 1 };

export default function ExhibitorDetail() {
  const { id } = useParams();
  const isNew = id === 'new';
  const { t } = useT();
  const nav = useNavigate();
  const toast = useToast();
  const lookups = useLookups();
  const [settings] = useApi('/settings');
  const [ex, reload] = useApi(isNew ? null : `/exhibitors/${id}`);
  const [form, setForm] = useState(isNew ? { id: '', class: 'SR', boxes: 1, catalogs: 0 } : null);

  useEffect(() => { if (ex) setForm(ex); }, [ex]);
  if (!form || !lookups) return <p className="muted">Loading…</p>;
  const cur = settings?.currency;

  // existing exhibitor: save each field as it changes
  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (!isNew && k !== 'id') {
      api.put(`/exhibitors/${id}`, { [k]: v }).then(() => {
        if (['class', 'catalogs', 'send_catalog', 'extra_fee', 'paid'].includes(k)) reload();
      }, (e) => toast(e.message, true));
    }
  };
  const create = async () => {
    try {
      const r = await api.post('/exhibitors', form);
      toast(t('Saved'));
      nav(`/exhibitors/${r.id}`, { replace: true });
    } catch (e) { toast(e.message, true); }
  };
  const remove = async () => {
    if (!confirm(t('Delete this exhibitor and all their animals?'))) return;
    await api.del(`/exhibitors/${id}`);
    nav('/exhibitors');
  };

  const text = (k, label, props = {}) => (
    <Field label={label}>
      <input defaultValue={form[k] ?? ''} key={`${ex?.id ?? 'new'}-${k}-${isNew ? '' : form[k]}`} {...props}
        onBlur={(e) => {
          const raw = e.target.value;
          const v = props.type === 'number' ? (raw === '' ? (k === 'id' ? '' : 0) : Number(raw)) : raw;
          if (String(v) !== String(form[k] ?? '')) set(k, v);
        }}
        onChange={isNew ? (e) => setForm((f) => ({ ...f, [k]: e.target.value })) : undefined} />
    </Field>
  );

  const clubOptions = lookups.clubs.map((c) => ({ value: c.code, label: `${c.code} ${c.name}` }));
  const mailto = (subject, body) => `mailto:${encodeURIComponent(form.email || '')}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/exhibitors" className="small">← {t('Exhibitors')}</Link>
          <h1>{isNew ? t('New exhibitor') : `${form.id} · ${fullName(form) || '—'}`}</h1>
        </div>
        {!isNew && (
          <div className="row" style={{ flex: '0 0 auto' }}>
            <a className="btn auto" href={`/print/cashcards?exhibitor=${id}`} target="_blank" rel="noreferrer">🖨 Cash card</a>
            <a className="btn auto" href={`/print/confirmation?exhibitor=${id}`} target="_blank" rel="noreferrer">🖨 Confirmation</a>
            {form.email && <a className="btn auto" href={mailto(settings?.email_subject, settings?.email_text)}>✉ Email</a>}
            <button className="danger auto" onClick={remove}>{t('Delete')}</button>
          </div>
        )}
      </div>

      <div className="split">
        <div>
          <div className="card">
            <h2>{t('Exhibitor')}</h2>
            <div className="row">
              {text('id', `${t('No.')}${isNew ? ' (blank = next free)' : ''}`, { type: 'number', disabled: !isNew })}
              <Field label={t('Class')}>
                <div className="seg">
                  {['SR', 'JR'].map((c) => <button key={c} type="button" className={form.class === c ? 'on' : ''} onClick={() => set('class', c)}>{c === 'SR' ? t('Senior') : t('Junior')}</button>)}
                </div>
              </Field>
            </div>
            <div className="row">{text('first_name', t('First name'), { autoFocus: isNew })}{text('last_name', t('Last name'))}</div>
            {text('address', t('Address'))}
            <div className="row">{text('postcode', t('Postcode'))}{text('city', t('City'))}</div>
            <div className="row">{text('country', t('Country'))}{text('phone', t('Phone'))}</div>
            {text('email', t('Email'), { type: 'email' })}
            <Field label={t('Club')}>
              <Combobox options={clubOptions} value={form.club} onChange={(v) => set('club', v || '')} />
            </Field>
            {isNew && <button className="primary" onClick={create}>{t('Save')} → {t('Add animals').toLowerCase()}</button>}
          </div>

          {!isNew && (
            <>
              <div className="card">
                <h2>{t('Fees')}</h2>
                <div className="row">
                  {text('catalogs', t('Catalogues'), { type: 'number', min: 0 })}
                  {text('boxes', t('Boxes'), { type: 'number', min: 0 })}
                </div>
                <Check label={t('Post catalogue')} checked={form.send_catalog} onChange={(v) => set('send_catalog', v)} />
                <FeeTable fees={ex?.fees} cur={cur} t={t} />
                <div className="row" style={{ marginTop: 10 }}>
                  {text('extra_fee', t('Extra fee / discount'), { type: 'number', step: '0.01' })}
                  {text('paid', t('Paid'), { type: 'number', step: '0.01' })}
                </div>
                {ex?.fees && ex.fees.balance > 0 && (
                  <button onClick={() => set('paid', ex.fees.due)}>✓ {t('Mark as paid')} ({money(ex.fees.due, cur)})</button>
                )}
              </div>
              <div className="card">
                <Check label={t('Vaccination received')} checked={form.vaccination_received} onChange={(v) => set('vaccination_received', v)} />
                <Check label={t('Cash card sent')} checked={form.cash_card_sent} onChange={(v) => set('cash_card_sent', v)} />
                <div className="row" style={{ marginTop: 8 }}>
                  {text('transport', t('Transport'))}
                </div>
                <Check label={t('Transport out')} checked={form.transport_out} onChange={(v) => set('transport_out', v)} />
                <Check label={t('Transport back')} checked={form.transport_back} onChange={(v) => set('transport_back', v)} />
                <Field label={t('Notes')}>
                  <textarea defaultValue={form.notes || ''} key={`${ex?.id}-notes`} onBlur={(e) => e.target.value !== (form.notes || '') && set('notes', e.target.value)} />
                </Field>
              </div>
            </>
          )}
        </div>

        {!isNew && <AnimalsPanel exhibitor={ex} lookups={lookups} reload={reload} cur={cur} />}
      </div>
    </>
  );
}

function FeeTable({ fees, cur, t }) {
  if (!fees) return null;
  const labels = { entry: t('Entry fee'), animals_sr: t('Animals (senior)'), animals_jr: t('Animals (junior)'), catalogs: t('Catalogues'),
    postage: t('Postage'), collections: t('Collections'), extra: t('Adjustment') };
  return (
    <table className="fee-table" style={{ width: '100%', marginTop: 8 }}>
      <tbody>
        {fees.lines.map((l) => (
          <tr key={l.key}><td>{labels[l.key]}</td><td className="right muted small">{l.qty} × {money(l.price, cur)}</td><td className="right">{money(l.total, cur)}</td></tr>
        ))}
        <tr className="total"><td>{t('Total')}</td><td /><td className="right">{money(fees.due, cur)}</td></tr>
        <tr><td>{t('Paid')}</td><td /><td className="right">{money(fees.paid, cur)}</td></tr>
        <tr><td><b>{t('Balance')}</b></td><td />
          <td className="right"><b className={fees.balance > 0 ? 'badge bad' : 'badge ok'}>{money(fees.balance, cur)}</b></td></tr>
      </tbody>
    </table>
  );
}

function AnimalsPanel({ exhibitor, lookups, reload, cur }) {
  const { t } = useT();
  const toast = useToast();
  const [a, setA] = useState(EMPTY_ANIMAL);
  const [editing, setEditing] = useState(null);
  const [allColors, setAllColors] = useState(false);
  const breedRef = useRef();
  const colorRef = useRef();
  if (!exhibitor) return <div className="card">Loading…</div>;

  const breedOptions = lookups.breeds.map((b) => ({ value: b.id, label: b.name, hint: lookups.groupById[b.group_id]?.name }));
  const colorOptions = colorOptionsFor(lookups, a.breed_id, allColors);
  const variants = lookups.variants.filter((v) => v.name);
  const up = (k, v) => setA((x) => ({ ...x, [k]: v }));

  const submit = async () => {
    if (!a.breed_id) { toast(`${t('Breed')}: ${t('Required')}`, true); breedRef.current?.focus(); return; }
    const body = { ...a, exhibitor_id: exhibitor.id, price: a.price === '' ? null : Number(a.price) };
    try {
      if (editing) { delete body.count; await api.put(`/animals/${editing}`, body); setEditing(null); setA(EMPTY_ANIMAL); }
      else { await api.post('/animals', body); setA((x) => ({ ...x, ring_no: '', note: '', count: 1 })); }
      toast(t('Saved'));
      await reload();
      colorRef.current?.focus();
    } catch (e) { toast(e.message, true); }
  };
  const edit = (an) => {
    setEditing(an.id);
    setA({ ...EMPTY_ANIMAL, ...Object.fromEntries(Object.keys(EMPTY_ANIMAL).map((k) => [k, an[k] ?? EMPTY_ANIMAL[k]])), count: 1 });
    breedRef.current?.focus();
  };
  const remove = async (an) => {
    if (!confirm(t('Delete this animal?'))) return;
    await api.del(`/animals/${an.id}`);
    reload();
  };
  const onKey = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.defaultPrevented) { e.preventDefault(); submit(); } };

  return (
    <div>
      <div className="card" onKeyDown={onKey}>
        <h2>{editing ? `${t('Edit')} ${t('Animal').toLowerCase()}` : t('Add animals')}</h2>
        <div className="row">
          <Field label={t('Breed')}>
            <Combobox inputRef={breedRef} options={breedOptions} value={a.breed_id} autoFocus={exhibitor.animals.length === 0}
              onChange={(v) => setA((x) => ({ ...x, breed_id: v, color_id: null }))} />
          </Field>
          <Field label={<>{t('Colour')} <label className="chk small" style={{ margin: '0 0 0 8px' }}><input type="checkbox" checked={allColors} onChange={(e) => setAllColors(e.target.checked)} />{t('Show all colours')}</label></>}>
            <Combobox inputRef={colorRef} options={colorOptions} value={a.color_id} onChange={(v) => up('color_id', v)} />
          </Field>
          {variants.length > 0 && (
            <Field label={t('Variant')} className="auto">
              <select value={a.variant_id ?? ''} onChange={(e) => up('variant_id', e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">—</option>
                {variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </Field>
          )}
        </div>
        <div className="row">
          <Field label={t('Sex')} className="auto"><SexToggle value={a.sex} onChange={(v) => up('sex', v)} /></Field>
          <div className="auto" style={{ paddingBottom: 6 }}>
            <Check label={t('Young')} checked={a.young} onChange={(v) => up('young', v)} />
            <Check label={t('Own breed')} checked={a.own_breed} onChange={(v) => up('own_breed', v)} />
          </div>
          <Field label={t('Collection')}><input value={a.collection || ''} onChange={(e) => up('collection', e.target.value)} maxLength={2} placeholder="A, B…" /></Field>
          <Field label={`${t('Price')} (${t('For sale')})`}><input type="number" value={a.price ?? ''} onChange={(e) => up('price', e.target.value)} /></Field>
        </div>
        <div className="row">
          <Field label={t('Ring no.')}><input value={a.ring_no || ''} onChange={(e) => up('ring_no', e.target.value)} /></Field>
          <Field label={t('Note')}><input value={a.note || ''} onChange={(e) => up('note', e.target.value)} /></Field>
          {!editing && (
            <Field label={t('Count')} className="auto"><input type="number" min={1} max={50} value={a.count} onChange={(e) => up('count', e.target.value)} style={{ width: 70 }} /></Field>
          )}
          <div className="auto" style={{ marginBottom: 10, display: 'flex', gap: 6 }}>
            <button className="primary" onClick={submit}>{editing ? t('Save') : `+ ${t('Add')}${a.count > 1 ? ` ${a.count}` : ''}`}</button>
            {editing && <button onClick={() => { setEditing(null); setA(EMPTY_ANIMAL); }}>{t('Cancel')}</button>}
          </div>
        </div>
        <div className="muted small">Tip: press <b>Enter</b> to add. Breed, colour and sex stay selected so you can quickly add the next animal.</div>
      </div>

      <div className="card">
        <h2>{t('Animals')} ({exhibitor.animals.length})</h2>
        {exhibitor.animals.length === 0 ? <p className="muted">{t('No animals yet.')}</p> : (
          <div className="table-wrap">
            <table className="t">
              <thead><tr>
                <th className="num">{t('Catalogue no.')}</th><th>{t('Breed')}</th><th>{t('Colour')}</th><th>{t('Sex')}</th>
                <th>{t('Young')}</th><th>{t('Collection')}</th><th>{t('Ring no.')}</th><th className="num">{t('Price')}</th><th>{t('Points')}</th><th />
              </tr></thead>
              <tbody>
                {exhibitor.animals.map((an) => (
                  <tr key={an.id} className="click" onClick={() => edit(an)} style={editing === an.id ? { background: 'var(--accent-soft)' } : undefined}>
                    <td className="num">{an.catalog_no ?? <span className="muted">—</span>}</td>
                    <td>{an.breed_name}</td>
                    <td>{an.color_name}{an.variant_name ? ` · ${an.variant_name}` : ''}</td>
                    <td>{an.sex}</td>
                    <td>{an.young ? '✓' : ''}</td>
                    <td>{an.collection}</td>
                    <td>{an.ring_no}</td>
                    <td className="num">{an.price ? money(an.price, cur) : ''}</td>
                    <td>{an.points}</td>
                    <td className="right"><button className="ghost danger" onClick={(e) => { e.stopPropagation(); remove(an); }}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
