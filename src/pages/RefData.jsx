import { useState } from 'react';
import { useT } from '../i18n.jsx';
import { EditableTable, useLookups } from '../components/ui.jsx';

export default function RefData() {
  const { t } = useT();
  const lookups = useLookups();
  const [tab, setTab] = useState('breeds');
  const groupOptions = lookups?.groups.map((g) => ({ value: g.id, label: `${g.id} ${g.name}` })) || [];

  const tabs = {
    breeds: {
      label: t('Breeds'),
      columns: [
        { key: 'id', label: t('No.'), type: 'number' }, { key: 'name', label: t('Name') },
        { key: 'group_id', label: t('Group'), type: 'number', options: groupOptions },
        { key: 'color_from', label: `${t('Colour range')} ${t('From').toLowerCase()}`, type: 'number', width: 80 },
        { key: 'color_to', label: t('To'), type: 'number', width: 80 },
        { key: 'judging_note', label: t('Judging note') }, { key: 'name2', label: t('Name 2 (second language)') },
      ],
      help: 'The colour range limits which colours are offered for a breed when registering animals (by colour number).',
    },
    colors: { label: t('Colours'), columns: [{ key: 'id', label: t('No.'), type: 'number' }, { key: 'name', label: t('Name') }, { key: 'name2', label: t('Name 2 (second language)') }] },
    groups: { label: t('Groups'), columns: [{ key: 'id', label: t('No.'), type: 'number' }, { key: 'name', label: t('Name') }, { key: 'active', label: t('Active'), type: 'bool' }, { key: 'name2', label: t('Name 2 (second language)') }] },
    variants: { label: t('Variants'), columns: [{ key: 'id', label: t('No.'), type: 'number' }, { key: 'name', label: t('Name') }, { key: 'name2', label: t('Name 2 (second language)') }] },
    clubs: { label: t('Clubs'), pk: 'code', columns: [{ key: 'code', label: t('Code') }, { key: 'name', label: t('Name') }] },
  };
  const cur = tabs[tab];

  return (
    <>
      <div className="page-head"><div><h1>{t('Reference data')}</h1><div className="muted">Lists used everywhere else. Changes save automatically when you leave a field.</div></div></div>
      <div className="tabs">
        {Object.entries(tabs).map(([k, v]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v.label}</button>)}
      </div>
      {cur.help && <div className="alert info">{cur.help}</div>}
      <EditableTable key={tab} table={tab} columns={cur.columns} pk={cur.pk || 'id'} />
    </>
  );
}
