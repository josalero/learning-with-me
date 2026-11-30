import { useEffect, useState, type FormEvent } from 'react';
import type { HouseholdGuide } from '@shared/householdGuide';
import { Workspace, type Account } from './Workspace';
import { api, ApiError, Notice, Spinner } from './ui';

const fields = [
  ['fixed', 'Requisitos fijos'], ['economy', 'Gama baja'], ['balanced', 'Gama media'], ['premium', 'Gama alta'],
] as const;

export default function HouseholdGuidePage(account: Account) {
  const [guide, setGuide] = useState<HouseholdGuide>();
  const [family, setFamily] = useState('');
  const [editing, setEditing] = useState<'edit' | 'new'>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const allowed = account.session.isAdmin || account.session.isDemo;
  useEffect(() => {
    const controller = new AbortController();
    api<HouseholdGuide>('/api/household-guide', { signal: controller.signal }).then(setGuide)
      .catch(() => { if (!controller.signal.aborted) setError('No se pudo cargar la guía.'); });
    return () => controller.abort();
  }, [retry]);
  const entries = guide ? [guide.general, ...guide.rules] : [];
  const rule = entries.find((entry) => entry.family === family) ?? entries[0];

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!guide || !rule || !editing) return;
    const data = new FormData(event.currentTarget);
    const name = editing === 'new' ? String(data.get('family')).trim() : rule.family;
    setBusy(true);
    setError('');
    try {
      const updated = await api<HouseholdGuide>('/api/household-guide', {
        method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ revision: guide.revision, create: editing === 'new', family: name,
          ...Object.fromEntries(fields.map(([key]) => [key, data.get(key)])) }),
      });
      setGuide(updated);
      setFamily(name);
      setEditing(undefined);
      setNotice('Guía vigente · versión ' + updated.version);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'No se pudo guardar la guía.');
    } finally { setBusy(false); }
  }

  function editor(mode: typeof editing) {
    setEditing(mode);
    setNotice('');
    setError('');
  }
  return <Workspace {...account}>
    <div className="page-heading"><h1 tabIndex={-1}>Guía de gamas</h1>
      <p>Las cotizaciones de este espacio de trabajo usan los criterios de cada familia de artículos.</p>
    </div>
    {error && <Notice>{error} <button type="button" className="text-action" onClick={() => {
      editor(undefined); setRetry((current) => current + 1);
    }}>Recargar guía</button></Notice>}
    {notice && <p role="status">{notice}</p>}
    {guide && rule ? <section className="panel guide-panel">
      <p>Versión vigente · {guide.version}</p>
      <label htmlFor="guide-family">Criterios de clasificación</label>
      <select id="guide-family" value={rule.family} disabled={!!editing} onChange={(event) => {
        setFamily(event.target.value); setNotice('');
      }}>{entries.map((entry) => <option key={entry.family}>{entry.family}</option>)}</select>
      {editing && allowed ? <form className="manual-form" key={editing + rule.family} onSubmit={save}>
        {editing === 'new' && <label>Nueva familia<input name="family" maxLength={120} required readOnly={busy} /></label>}
        {fields.map(([key, label]) => <div className="specification-field" key={key}>
          <label htmlFor={'guide-' + key}>{key === 'fixed' && rule.family === guide.general.family && editing !== 'new' ? 'Criterio común' : label}</label>
          <textarea id={'guide-' + key} name={key} defaultValue={editing === 'edit' ? rule[key] : ''} rows={3} maxLength={1200} required readOnly={busy} />
        </div>)}
        <p>Al guardar un cambio, los precios afectados pasarán a referencias históricas hasta que se vuelvan a cotizar.</p>
        <div className="button-row"><button className="button button-primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar criterios'}</button>
          <button type="button" className="button button-secondary" disabled={busy} onClick={() => editor(undefined)}>Cancelar</button></div>
      </form> : <>
        <dl className="budget-criteria">{fields.map(([key, label]) => <div key={key}><dt>{key === 'fixed' && rule.family === guide.general.family ? 'Criterio común' : label}</dt><dd>{rule[key]}</dd></div>)}</dl>
        {allowed && <div className="button-row"><button className="button button-secondary" onClick={() => editor('edit')}>Editar criterios</button>
          <button className="button button-secondary" onClick={() => editor('new')}>Agregar familia</button></div>}
      </>}
    </section> : !error && <p role="status"><Spinner /> Cargando guía…</p>}
  </Workspace>;
}
