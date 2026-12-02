import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import './print.css';
import { money, sortName } from '../api.js';
import { useApi } from '../components/ui.jsx';
import { bestCollections, bestPairs, byCatalog, groupConsecutive, judgesFor, pts } from './compute.js';

// ------------------------------------------------------------ helpers
const young = (a) => (a.young ? 'ung' : '');
const colour = (a) => [a.color_name, a.variant_name].filter(Boolean).join(' · ');
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
function ranges(nums) {
  const s = [...nums].filter((n) => n != null).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(i === j ? `${s[i]}` : `${s[i]}–${s[j]}`);
    i = j;
  }
  return out.join(', ');
}
function inRange(a, p) {
  const from = Number(p.get('from')) || 0; const to = Number(p.get('to')) || Infinity;
  return a.catalog_no != null && a.catalog_no >= from && a.catalog_no <= to;
}

function Head({ d, title, right }) {
  return (
    <div className="p-head">
      <div><h1>{title}</h1></div>
      <div className="sub"><b>{d.settings.show_name}</b><br />{d.settings.show_dates}{right && <><br />{right}</>}</div>
    </div>
  );
}
const Flow = ({ children }) => <div className="sheet flow">{children}</div>;
const exName = (e) => sortName(e) || `#${e.id}`;

// ------------------------------------------------------------ reports
function Catalog({ d, p }) {
  const withResults = p.get('results') === '1';
  const judgeById = Object.fromEntries(d.judges.map((j) => [j.id, j]));
  const list = d.animals.filter((a) => a.catalog_no != null).sort(byCatalog);
  const groups = groupConsecutive(list, (a) => a.group_id);
  const active = d.exhibitors.filter((e) => e.animal_count > 0);
  const numsBy = list.reduce((m, a) => { (m[a.exhibitor_id] ||= []).push(a.catalog_no); return m; }, {});
  return (
    <>
      <Flow>
        <Head d={d} title={withResults ? 'Katalog med resultater' : 'Katalog'} right={`${list.length} dyr · ${active.length} udstillere`} />
        {list.length === 0 && <p>No numbered animals yet.</p>}
        {groups.map((g) => (
          <div key={g.key}>
            <div className="p-h2">{g.items[0].group_name}</div>
            {groupConsecutive(g.items, (a) => a.breed_id).map((b) => {
              const judges = [...new Set(b.items.flatMap((a) => judgesFor(a, d.assignments, judgeById)).map((j) => `${j.first_name} ${j.last_name}`))];
              return (
                <div key={b.key}>
                  <div className="p-h3">{b.items[0].breed_name}{judges.length > 0 && <span className="judge">Dommer: {judges.join(', ')}</span>}</div>
                  <table className="p">
                    <tbody>
                      {b.items.map((a) => (
                        <tr key={a.id}>
                          <td className="num" style={{ width: '12mm' }}><b>{a.catalog_no}</b></td>
                          <td style={{ width: '10mm' }}>{a.sex}</td>
                          <td style={{ width: '9mm' }}>{young(a)}</td>
                          <td>{colour(a)}{a.collection ? ` (koll. ${a.collection})` : ''}</td>
                          <td>{a.exhibitor_id} {a.last_name}, {a.first_name}</td>
                          <td className="num" style={{ width: '16mm' }}>{a.price ? money(a.price, '') : ''}</td>
                          {withResults && <>
                            <td className="num" style={{ width: '10mm' }}><b>{a.points}</b></td>
                            <td style={{ width: '28mm' }}>{[a.prize1, a.prize2, a.certificate ? 'Cert' : '', a.winner ? `V${a.winner}` : '', a.group_winner ? 'GV' : ''].filter(Boolean).join(' ')}</td>
                          </>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        ))}
      </Flow>
      {active.length > 0 && (
        <Flow>
          <Head d={d} title="Udstillerfortegnelse" />
          <table className="p">
            <thead><tr><th className="num">Nr</th><th>Navn</th><th>Adresse</th><th>Forening</th><th>Katalognumre</th></tr></thead>
            <tbody>
              {active.map((e) => (
                <tr key={e.id}>
                  <td className="num">{e.id}</td><td><b>{exName(e)}</b></td>
                  <td>{[e.address, `${e.postcode || ''} ${e.city || ''}`.trim(), e.country].filter(Boolean).join(', ')}</td>
                  <td>{e.club_name || e.club}</td><td>{ranges(numsBy[e.id] || [])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Flow>
      )}
    </>
  );
}

function CashCards({ d, p, confirmation }) {
  const only = p.get('exhibitor');
  const cur = d.settings.currency;
  const list = d.exhibitors.filter((e) => (only ? String(e.id) === only : e.animal_count > 0));
  const labels = { entry: 'Udstillergebyr', animals_sr: 'Dyr (senior)', animals_jr: 'Dyr (junior)', catalogs: 'Kataloger', postage: 'Porto', collections: 'Kollektioner', extra: 'Justering' };
  if (!list.length) return <Flow><p>No exhibitors with animals.</p></Flow>;
  return list.map((e) => {
    const animals = d.animals.filter((a) => a.exhibitor_id === e.id).sort(byCatalog);
    return (
      <div className="sheet" key={e.id}>
        <Head d={d} title={confirmation ? 'Bekræftelse på tilmelding' : 'Kassekort'} right={`Udstiller nr. ${e.id}`} />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <b>{e.first_name} {e.last_name}</b><br />{e.address}<br />{e.postcode} {e.city}<br />{e.country}
          </div>
          <div style={{ textAlign: 'right' }}>
            {e.club && <>Forening: {e.club} {e.club_name}<br /></>}
            Klasse: {e.class}<br />{e.phone}<br />{e.email}
          </div>
        </div>
        <table className="p">
          <thead><tr><th className="num">Kat.nr</th><th>Race</th><th>Farve</th><th>Køn</th><th>Ung</th><th>Koll.</th><th className="num">Pris</th><th style={{ width: '35mm' }}>Ringnr.</th></tr></thead>
          <tbody>
            {animals.map((a) => (
              <tr key={a.id}>
                <td className="num"><b>{a.catalog_no ?? '—'}</b></td><td>{a.breed_name}</td><td>{colour(a)}</td><td>{a.sex}</td>
                <td>{young(a)}</td><td>{a.collection}</td><td className="num">{a.price ? money(a.price, '') : ''}</td>
                <td style={{ borderBottom: '1px solid #000' }}>{a.ring_no}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="p" style={{ width: '60%', marginLeft: 'auto', marginTop: 12 }}>
          <tbody>
            {e.fee_lines.map((l) => <tr key={l.key}><td>{labels[l.key]}</td><td className="num">{l.qty} × {money(l.price, '')}</td><td className="num">{money(l.total, cur)}</td></tr>)}
            <tr className="p-total"><td>I alt</td><td /><td className="num">{money(e.due, cur)}</td></tr>
            <tr><td>Betalt</td><td /><td className="num">{money(e.paid, cur)}</td></tr>
            <tr className="p-total"><td>Restbeløb</td><td /><td className="num">{money(e.balance, cur)}</td></tr>
          </tbody>
        </table>
        {confirmation && d.settings.email_text2 && <div className="p-foot">{d.settings.email_text2}</div>}
        {!confirmation && d.settings.cash_card_text && <div className="p-foot">{d.settings.cash_card_text}</div>}
        {e.balance > 0 && d.settings.payment_info && <div className="p-foot">{d.settings.payment_info}</div>}
        {!e.vaccination_received && d.settings.vaccination_text && <div className="p-foot"><b>{d.settings.vaccination_text}</b></div>}
      </div>
    );
  });
}

function JudgeCatalog({ d, p }) {
  const only = p.get('judge');
  const judges = d.judges.filter((j) => (only ? String(j.id) === only : d.assignments.some((a) => a.judge_id === j.id)));
  if (!judges.length) return <Flow><p>No judge assignments yet.</p></Flow>;
  return judges.map((j) => {
    const mine = d.assignments.filter((a) => a.judge_id === j.id);
    const animals = d.animals.filter((a) => a.catalog_no != null && mine.some((m) => m.breed_id === a.breed_id
      && a.catalog_no >= (m.from_no ?? 0) && a.catalog_no <= (m.to_no ?? 999999))).sort(byCatalog);
    return (
      <div className="sheet flow" key={j.id}>
        <Head d={d} title="Dommerkatalog" right={`${animals.length} dyr`} />
        <p><b>{j.first_name} {j.last_name}</b><br />{j.address}{j.address && <br />}{j.postcode} {j.city} {j.country}</p>
        {groupConsecutive(animals, (a) => a.breed_id).map((b) => (
          <div key={b.key}>
            <div className="p-h3">{b.items[0].breed_name}</div>
            <table className="p boxed">
              <thead><tr><th className="num" style={{ width: '13mm' }}>Kat.nr</th><th style={{ width: '10mm' }}>Køn</th><th style={{ width: '9mm' }}>Ung</th><th>Farve</th><th style={{ width: '14mm' }}>Point</th><th style={{ width: '22mm' }}>Præmie</th><th style={{ width: '40mm' }}>Bemærkning</th></tr></thead>
              <tbody>
                {b.items.map((a) => (
                  <tr key={a.id}><td className="num"><b>{a.catalog_no}</b></td><td>{a.sex}</td><td>{young(a)}</td><td>{colour(a)}</td><td>{a.points}</td><td>{a.prize1}</td><td /></tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    );
  });
}

function JudgeList({ d }) {
  const judgeById = Object.fromEntries(d.judges.map((j) => [j.id, j]));
  const byJudge = groupConsecutive([...d.assignments].sort((a, b) => a.judge_id - b.judge_id || (a.from_no ?? 0) - (b.from_no ?? 0)), (a) => a.judge_id);
  const count = (as) => d.animals.filter((a) => a.breed_id === as.breed_id && (a.catalog_no ?? 0) >= (as.from_no ?? 0) && (a.catalog_no ?? 0) <= (as.to_no ?? 999999)).length;
  return (
    <Flow>
      <Head d={d} title="Dommerliste" />
      <table className="p">
        <thead><tr><th>Dommer</th><th>Race</th><th className="num">Fra</th><th className="num">Til</th><th className="num">Antal</th></tr></thead>
        <tbody>
          {byJudge.map((g) => g.items.map((as, i) => (
            <tr key={as.id}>
              <td>{i === 0 && <b>{sortName(judgeById[as.judge_id] || {})}</b>}</td>
              <td>{as.breed_name}</td><td className="num">{as.from_no}</td><td className="num">{as.to_no}</td><td className="num">{count(as)}</td>
            </tr>
          )))}
        </tbody>
      </table>
    </Flow>
  );
}

function ScoreCards({ d, p }) {
  const list = d.animals.filter((a) => inRange(a, p)).sort(byCatalog);
  if (!list.length) return <Flow><p>No numbered animals.</p></Flow>;
  return chunk(list, 4).map((four, i) => (
    <div className="sheet" key={i}>
      <div className="cards4">
        {four.map((a) => (
          <div className="scorecard" key={a.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <div className="big">{a.catalog_no}</div>
              <div style={{ textAlign: 'right', fontSize: '8pt' }}>{d.settings.show_name}<br />{d.settings.show_dates}</div>
            </div>
            <div><b>{a.breed_name}</b></div>
            <div>{colour(a)}</div>
            <div>{a.sex} {a.young ? '· ung' : ''} {a.ring_no && `· Ring: ${a.ring_no}`}</div>
            {a.judging_note && <div style={{ fontSize: '8pt', marginTop: 2 }}>{a.judging_note}</div>}
            <div className="lines" />
            <div className="boxes"><div>Point</div><div>Præmie</div><div style={{ flex: 2 }}>Dommer</div></div>
          </div>
        ))}
      </div>
    </div>
  ));
}

function Labels({ d, p }) {
  const list = d.animals.filter((a) => inRange(a, p)).sort(byCatalog);
  if (!list.length) return <Flow><p>No numbered animals.</p></Flow>;
  return chunk(list, 24).map((page, i) => (
    <div className="sheet labels" key={i}>
      <div className="labels-grid">
        {page.map((a) => (
          <div className="label" key={a.id}>
            <div className="no">{a.catalog_no}</div>
            <div className="t"><b>{a.breed_name}</b></div>
            <div className="t">{colour(a)} · {a.sex} {young(a)}</div>
          </div>
        ))}
      </div>
    </div>
  ));
}

function ExhibitorTable({ d, rows, title, cols }) {
  const cur = d.settings.currency;
  const all = {
    no: ['Nr', (e) => e.id, 'num'], name: ['Navn', (e) => <b>{exName(e)}</b>], address: ['Adresse', (e) => [e.address, `${e.postcode || ''} ${e.city || ''}`.trim()].filter(Boolean).join(', ')],
    club: ['Forening', (e) => e.club_name || e.club], phone: ['Telefon', (e) => e.phone], email: ['E-mail', (e) => e.email],
    animals: ['Dyr', (e) => e.animal_count, 'num'], boxes: ['Kasser', (e) => e.boxes, 'num'], transport: ['Transport', (e) => `${e.transport || ''} ${e.transport_out ? '→' : ''}${e.transport_back ? '←' : ''}`],
    due: ['At betale', (e) => money(e.due, cur), 'num'], paid: ['Betalt', (e) => money(e.paid, cur), 'num'], balance: ['Rest', (e) => money(e.balance, cur), 'num'],
  };
  return (
    <Flow>
      <Head d={d} title={title} right={`${rows.length} udstillere`} />
      <table className="p">
        <thead><tr>{cols.map((c) => <th key={c} className={all[c][2]}>{all[c][0]}</th>)}</tr></thead>
        <tbody>{rows.map((e) => <tr key={e.id}>{cols.map((c) => <td key={c} className={all[c][2]}>{all[c][1](e)}</td>)}</tr>)}</tbody>
      </table>
    </Flow>
  );
}

function ByClub({ d }) {
  const active = d.exhibitors.filter((e) => e.animal_count > 0).sort((a, b) => String(a.club).localeCompare(String(b.club)) || exName(a).localeCompare(exName(b), 'da'));
  return (
    <Flow>
      <Head d={d} title="Udstillere pr. forening" />
      {groupConsecutive(active, (e) => e.club).map((g) => (
        <div key={g.key}>
          <div className="p-h3">{g.key || '—'} {g.items[0].club_name} <span style={{ float: 'right', fontWeight: 'normal' }}>{g.items.length} udstillere · {g.items.reduce((s, e) => s + e.animal_count, 0)} dyr</span></div>
          <table className="p"><tbody>{g.items.map((e) => <tr key={e.id}><td className="num" style={{ width: '15mm' }}>{e.id}</td><td>{exName(e)}</td><td>{e.city}</td><td className="num">{e.animal_count}</td></tr>)}</tbody></table>
        </div>
      ))}
    </Flow>
  );
}

function Accounts({ d }) {
  const cur = d.settings.currency;
  const active = d.exhibitors.filter((e) => e.animal_count > 0 || e.paid);
  const sum = (arr, f) => arr.reduce((s, e) => s + (Number(f(e)) || 0), 0);
  const cls = ['SR', 'JR'].map((c) => ({ c, rows: active.filter((e) => (e.class || 'SR').toUpperCase().startsWith(c[0])) }));
  const lineTotal = (key) => sum(active, (e) => e.fee_lines.find((l) => l.key === key)?.total || 0);
  return (
    <>
      <Flow>
        <Head d={d} title="Regnskab" />
        <table className="p" style={{ width: '70%' }}>
          <thead><tr><th>Klasse</th><th className="num">Udstillere</th><th className="num">Dyr</th><th className="num">Kataloger</th><th className="num">At betale</th><th className="num">Betalt</th></tr></thead>
          <tbody>
            {cls.map(({ c, rows }) => (
              <tr key={c}><td>{c}</td><td className="num">{rows.length}</td><td className="num">{sum(rows, (e) => e.animal_count)}</td>
                <td className="num">{sum(rows, (e) => e.catalogs)}</td><td className="num">{money(sum(rows, (e) => e.due), cur)}</td><td className="num">{money(sum(rows, (e) => e.paid), cur)}</td></tr>
            ))}
            <tr className="p-total"><td>I alt</td><td className="num">{active.length}</td><td className="num">{sum(active, (e) => e.animal_count)}</td>
              <td className="num">{sum(active, (e) => e.catalogs)}</td><td className="num">{money(sum(active, (e) => e.due), cur)}</td><td className="num">{money(sum(active, (e) => e.paid), cur)}</td></tr>
          </tbody>
        </table>
        <div className="p-h2">Indtægter fordelt</div>
        <table className="p" style={{ width: '50%' }}>
          <tbody>
            {[['entry', 'Udstillergebyr'], ['animals_sr', 'Dyr senior'], ['animals_jr', 'Dyr junior'], ['catalogs', 'Kataloger'], ['postage', 'Porto'], ['collections', 'Kollektioner'], ['extra', 'Justeringer']]
              .map(([k, l]) => <tr key={k}><td>{l}</td><td className="num">{money(lineTotal(k), cur)}</td></tr>)}
            <tr className="p-total"><td>Udestående</td><td className="num">{money(sum(active, (e) => e.balance), cur)}</td></tr>
          </tbody>
        </table>
      </Flow>
      <ExhibitorTable d={d} rows={active} title="Regnskab pr. udstiller" cols={['no', 'name', 'animals', 'due', 'paid', 'balance']} />
    </>
  );
}

function AnimalList({ d, rows, title, extra = [] }) {
  return (
    <Flow>
      <Head d={d} title={title} right={`${rows.length} dyr`} />
      <table className="p">
        <thead><tr><th className="num">Kat.nr</th><th>Race</th><th>Farve</th><th>Køn</th><th>Ung</th><th>Udstiller</th>{extra.map(([h]) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}><td className="num"><b>{a.catalog_no}</b></td><td>{a.breed_name}</td><td>{colour(a)}</td><td>{a.sex}</td><td>{young(a)}</td>
              <td>{a.last_name}, {a.first_name}</td>{extra.map(([h, f]) => <td key={h}>{f(a)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </Flow>
  );
}

function BestPair({ d }) {
  const pairs = bestPairs(d.animals);
  return (
    <Flow>
      <Head d={d} title="Bedste par" />
      {groupConsecutive(pairs, (x) => x.breed_id).map((g) => (
        <div key={g.key}>
          <div className="p-h3">{g.items[0].breed_name}</div>
          <table className="p">
            <tbody>
              {g.items.slice(0, 3).map((x, i) => (
                <tr key={i}><td style={{ width: '8mm' }}>{i + 1}.</td><td>{x.male.last_name}, {x.male.first_name}</td><td>{colour(x.male)}</td>
                  <td>1,0: {x.male.catalog_no} ({x.male.points})</td><td>0,1: {x.female.catalog_no} ({x.female.points})</td><td className="num"><b>{x.total}</b></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {!pairs.length && <p>No results entered yet.</p>}
    </Flow>
  );
}

function BestCollection({ d }) {
  const list = bestCollections(d.animals);
  return (
    <Flow>
      <Head d={d} title="Bedste samling (1,2 / 2,1)" />
      <table className="p">
        <thead><tr><th>#</th><th>Udstiller</th><th>Forening</th><th>Race / farve</th><th>Samling</th><th>Katalognumre</th><th className="num">Point</th></tr></thead>
        <tbody>
          {list.map((x, i) => (
            <tr key={i}><td>{i + 1}</td><td>{x.first.last_name}, {x.first.first_name}</td><td>{x.first.club}</td><td>{x.breed_name} · {colour(x.first)}</td>
              <td>{x.type}</td><td>{x.animals.map((a) => `${a.catalog_no} (${a.points})`).join(', ')}</td><td className="num"><b>{x.total}</b></td></tr>
          ))}
        </tbody>
      </table>
      {!list.length && <p>No results entered yet.</p>}
    </Flow>
  );
}

function Statistics({ d }) {
  const rows = Object.values(d.animals.reduce((m, a) => {
    const k = a.breed_id;
    m[k] ||= { breed: a.breed_name, group: a.group_name, gid: a.group_id ?? 999, m: 0, f: 0, y: 0, n: 0, ex: new Set() };
    const r = m[k]; r.n++; if (a.sex === '1,0') r.m++; else r.f++; if (a.young) r.y++; r.ex.add(a.exhibitor_id);
    return m;
  }, {})).sort((a, b) => a.gid - b.gid || (a.breed || '').localeCompare(b.breed || '', 'da'));
  return (
    <Flow>
      <Head d={d} title="Statistik pr. race" right={`${d.animals.length} dyr`} />
      <table className="p">
        <thead><tr><th>Gruppe</th><th>Race</th><th className="num">1,0</th><th className="num">0,1</th><th className="num">Ung</th><th className="num">Udstillere</th><th className="num">I alt</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><td>{r.group}</td><td>{r.breed}</td><td className="num">{r.m}</td><td className="num">{r.f}</td><td className="num">{r.y}</td><td className="num">{r.ex.size}</td><td className="num"><b>{r.n}</b></td></tr>)}</tbody>
      </table>
    </Flow>
  );
}

// ------------------------------------------------------------ registry
export const REPORTS = {
  catalog: { title: 'Catalogue', desc: 'Full show catalogue by group and breed, with judges and exhibitor index. Add "with results" after judging.', render: (d, p) => <Catalog d={d} p={p} />, params: ['results'] },
  'exhibitor-list': { title: 'Exhibitor list', desc: 'All exhibitors with animals, addresses and clubs.', render: (d) => <ExhibitorTable d={d} title="Udstillerliste" rows={d.exhibitors.filter((e) => e.animal_count > 0)} cols={['no', 'name', 'address', 'club', 'phone', 'animals']} /> },
  cashcards: { title: 'Cash cards', desc: 'One page per exhibitor: animals, catalogue numbers, fees and payment status.', render: (d, p) => <CashCards d={d} p={p} />, params: ['exhibitor'] },
  confirmation: { title: 'Registration confirmation', desc: 'One page per exhibitor confirming what was registered.', render: (d, p) => <CashCards d={d} p={p} confirmation />, params: ['exhibitor'] },
  'judge-catalog': { title: 'Judge catalogues', desc: 'One section per judge listing the animals to judge, with boxes for points.', render: (d, p) => <JudgeCatalog d={d} p={p} />, params: ['judge'] },
  'judge-list': { title: 'Judge list', desc: 'Which judge judges which breed and catalogue range.', render: (d) => <JudgeList d={d} /> },
  'score-cards': { title: 'Score cards', desc: '4 cards per A4 page, one per animal.', render: (d, p) => <ScoreCards d={d} p={p} />, params: ['from', 'to'] },
  labels: { title: 'Cage labels', desc: '70 × 37 mm labels, 3 × 8 per A4 sheet.', render: (d, p) => <Labels d={d} p={p} />, params: ['from', 'to'] },
  accounts: { title: 'Accounts', desc: 'Totals per class and per exhibitor, income breakdown, outstanding amounts.', render: (d) => <Accounts d={d} /> },
  unpaid: { title: 'Not paid', desc: 'Exhibitors with an outstanding balance.', render: (d) => <ExhibitorTable d={d} title="Ikke betalt" rows={d.exhibitors.filter((e) => e.animal_count > 0 && e.balance > 0)} cols={['no', 'name', 'phone', 'email', 'due', 'paid', 'balance']} /> },
  vaccination: { title: 'Missing vaccination', desc: 'Exhibitors whose vaccination certificate has not been received.', render: (d) => <ExhibitorTable d={d} title="Mangler vaccinationsattest" rows={d.exhibitors.filter((e) => e.animal_count > 0 && !e.vaccination_received)} cols={['no', 'name', 'phone', 'email', 'animals']} /> },
  transport: { title: 'Transport list', desc: 'Exhibitors using transport, with number of boxes.', render: (d) => <ExhibitorTable d={d} title="Transportliste" rows={d.exhibitors.filter((e) => e.animal_count > 0 && (e.transport || e.transport_out || e.transport_back))} cols={['no', 'name', 'club', 'transport', 'boxes', 'animals']} /> },
  'by-club': { title: 'Exhibitors per club', desc: 'Exhibitors grouped by club with animal counts.', render: (d) => <ByClub d={d} /> },
  winners: { title: 'Prize list', desc: 'All animals with a prize, certificate or winner title.', render: (d) => <AnimalList d={d} title="Præmieliste" rows={d.animals.filter((a) => a.prize1 || a.prize2 || a.winner || a.group_winner || a.certificate).sort(byCatalog)} extra={[['Point', (a) => a.points], ['Præmie', (a) => [a.prize1, a.prize2].filter(Boolean).join(' ')], ['Cert', (a) => (a.certificate ? '✓' : '')], ['Vinder', (a) => a.winner], ['GV', (a) => a.group_winner]]} /> },
  'group-winners': { title: 'Group winners', desc: 'Animals marked as group winner.', render: (d) => <AnimalList d={d} title="Gruppevindere" rows={d.animals.filter((a) => a.group_winner).sort(byCatalog)} extra={[['Gruppe', (a) => a.group_name], ['Point', (a) => a.points]]} /> },
  'top-points': { title: 'Top scores', desc: 'Animals with the highest points (default 96 and above).', params: ['min'], render: (d, p) => { const min = Number(p.get('min')) || 96; return <AnimalList d={d} title={`Dyr med ${min} point eller mere`} rows={d.animals.filter((a) => pts(a) >= min).sort((a, b) => pts(b) - pts(a) || byCatalog(a, b))} extra={[['Point', (a) => <b>{a.points}</b>]]} />; } },
  'best-pair': { title: 'Best pair', desc: 'Best male + female per exhibitor, breed and colour – top 3 per breed.', render: (d) => <BestPair d={d} /> },
  'best-collection': { title: 'Best collection', desc: 'Best trio (1,2 or 2,1) per exhibitor, breed and colour.', render: (d) => <BestCollection d={d} /> },
  statistics: { title: 'Statistics', desc: 'Number of animals per breed, by sex and age.', render: (d) => <Statistics d={d} /> },
  'for-sale': { title: 'Animals for sale', desc: 'Animals with a sales price.', render: (d) => <AnimalList d={d} title="Dyr til salg" rows={d.animals.filter((a) => a.price > 0).sort(byCatalog)} extra={[['Pris', (a) => money(a.price, d.settings.currency)]]} /> },
};

export default function PrintView() {
  const { report } = useParams();
  const [params, setParams] = useSearchParams();
  const [d] = useApi('/report-data');
  const def = REPORTS[report];
  const content = useMemo(() => (d && def ? def.render(d, params) : null), [d, def, params]);
  if (!def) return <p style={{ padding: 20 }}>Unknown report. <Link to="/reports">Back</Link></p>;

  const setP = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
  const ps = def.params || [];
  return (
    <div className="print-root">
      <div className="print-bar">
        <Link to="/reports" style={{ color: '#fff' }}>← Back</Link>
        <b>{def.title}</b>
        {ps.includes('exhibitor') && d && (
          <select value={params.get('exhibitor') || ''} onChange={(e) => setP('exhibitor', e.target.value)}>
            <option value="">All exhibitors with animals</option>
            {d.exhibitors.filter((e) => e.animal_count > 0).map((e) => <option key={e.id} value={e.id}>{e.id} {exName(e)}</option>)}
          </select>
        )}
        {ps.includes('judge') && d && (
          <select value={params.get('judge') || ''} onChange={(e) => setP('judge', e.target.value)}>
            <option value="">All judges</option>
            {d.judges.filter((j) => d.assignments.some((a) => a.judge_id === j.id)).map((j) => <option key={j.id} value={j.id}>{sortName(j)}</option>)}
          </select>
        )}
        {ps.includes('from') && <>From <input type="number" style={{ width: 90 }} defaultValue={params.get('from') || ''} onBlur={(e) => setP('from', e.target.value)} />
          To <input type="number" style={{ width: 90 }} defaultValue={params.get('to') || ''} onBlur={(e) => setP('to', e.target.value)} /></>}
        {ps.includes('min') && <>Min. points <input type="number" style={{ width: 70 }} defaultValue={params.get('min') || 96} onBlur={(e) => setP('min', e.target.value)} /></>}
        {ps.includes('results') && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" style={{ width: 16 }} checked={params.get('results') === '1'} onChange={(e) => setP('results', e.target.checked ? '1' : '')} /> with results</label>}
        <span className="grow" />
        <button className="primary" onClick={() => window.print()}>🖨 Print / Save as PDF</button>
      </div>
      {content || <p style={{ textAlign: 'center' }}>Loading…</p>}
    </div>
  );
}
