import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient } from '@supabase/supabase-js'
import sheet from './catalog.json'
import './style.css'

const env = import.meta.env
const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
const rs = n => '₹' + Number(n).toLocaleString('mr-IN', { maximumFractionDigits: 2 })
const num = n => Number(n).toLocaleString('mr-IN')

async function api(path, body, method = body ? 'POST' : 'GET') {
  const { data } = await sb.auth.getSession()
  const r = await fetch(env.VITE_API_URL + path, { method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session?.access_token } })
  if (!r.ok) {
    const e = await r.json().catch(() => ({}))
    throw new Error(typeof e.detail === 'string' ? e.detail : 'माहिती तपासा आणि पुन्हा प्रयत्न करा')
  }
  if (method !== 'GET') toast(method === 'DELETE' || path.endsWith('/delete') ? 'काढले ✓' : 'जतन झाले ✓')
  return r.json()
}
// small "saved" popup and a ripple on every button press
function toast(text) {
  const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: text, role: 'status' })
  document.body.append(el); setTimeout(() => el.remove(), 2000)
}
addEventListener('pointerdown', e => e.target.closest?.('button')?.animate(
  [{ boxShadow: '0 0 0 0 #c99a3bcc' }, { boxShadow: '0 0 0 16px #c99a3b00' }], 500))
// runs an action once, shows errors in Marathi
// spinner with placeholder cards; explains the wait if the server is waking up
function Loader({ text }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setSlow(true), 4000); return () => clearTimeout(t) }, [])
  return <div className="loader" role="status"><i /><b>{text}</b>
    {slow && <small>सर्व्हर सुरू होत आहे, थोडा वेळ लागू शकतो. कृपया थांबा…</small>}
    <span /><span /><span /></div>
}
function useRun() {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const run = async fn => {
    setBusy(true); setErr('')
    try { await fn() } catch (e) { setErr(e instanceof TypeError ? 'सर्व्हरशी संपर्क होत नाही. थोड्या वेळाने प्रयत्न करा' : e.message) }
    setBusy(false)
  }
  return { run, busy, msg: err && <p className="err noprint">{err}</p> }
}
const Form = ({ onSave, children, label, busy }) => (
  <form className="row" onSubmit={e => { e.preventDefault(); onSave(Object.fromEntries(new FormData(e.target)), e.target) }}>
    {children}<button disabled={busy}>{label}</button>
  </form>)

const date = d => new Date(d).toLocaleDateString('mr-IN')
function Count({ v }) {
  const [n, setN] = useState(0), prev = React.useRef(0)
  useEffect(() => {
    const from = prev.current, t0 = performance.now(); let id
    const step = t => {
      const k = Math.min(1, Math.max(0, (t - t0) / 600)), x = from + (v - from) * (1 - (1 - k) ** 3)
      prev.current = x; setN(x); if (k < 1) id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id)
  }, [v])
  return rs(n)
}
const Stat = ({ label, value, due }) => <div className="stat"><small>{label}</small><b className={due ? 'due' : ''}>{value}</b></div>

const CATALOG = Object.fromEntries(Object.entries(sheet).map(([c, subs]) => [c, Object.keys(subs)]))
// category -> subcategory -> product name decides the unit (from the product sheet)
const unitFor = (c, s, name) => sheet[c]?.[s]?.names?.[name] || sheet[c]?.[s]?.unit || (c === 'पाईप' ? 'फूट' : 'नग')
// stock is kept in feet; show it as full bundles + loose feet
const stockText = i => i.bundle_length > 0 && bundled(i)
  ? `${num(Math.floor(i.stock / i.bundle_length))} बंडल + ${num(Math.round((i.stock % i.bundle_length) * 100) / 100)} ${i.unit} (एकूण ${num(i.stock)})`
  : `${num(i.stock)} ${i.unit}`
const FEET = { 'फूट': 1, 'मीटर': 3.28084 }
// bundles exist only for drip pipe, garden pipe and cable
const isCable = sub => sub === 'केबल' || sub === 'वायर व केबल'
const hasBundle = (cat, sub, name = '') => cat === 'पाईप' || isCable(sub) || (cat === 'ठिबक सिंचन' && sub === 'ठिबक पाईप व लॅटरल') || /garden|गार्डन/i.test(name)
const bundled = i => hasBundle(i.category, i.subcategory, i.name)
const modes = i => FEET[i.unit] ? ['मीटर', 'फूट', ...(bundled(i) && (i.category !== 'पाईप' || i.bundle_length > 0 || /garden|गार्डन/i.test(i.name)) ? ['बंडल'] : [])] : [i.unit]
const rateKey = (i, m) => m === i.unit ? 'price' : m === 'बंडल' ? 'bundle_price' : 'alt_price'
const factor = (i, m) => m === i.unit ? 1 : m === 'बंडल' ? i.bundle_length : FEET[m] / FEET[i.unit]
function useRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => { const on = () => setHash(location.hash); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on) }, [])
  return [hash, p => { location.hash = '/' + p }]
}
const isLow = i => i.stock > 0 && i.stock < 5
const Low = ({ i }) => isLow(i) ? <span className="badge low">⚠ कमी साठा</span> : null
const sameName = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase()
function useCatalog(items, onPick) {
  const [c, setC] = useState(''), [sub, setSub] = useState(''), [peek, setPeek] = useState(null)
  const inGroup = (i, cat, s) => (!cat || i.category === cat) && (!s || i.subcategory === s)
  // hover (or tap) a chip to list its products with stock
  const chip = (text, on, cat, s, click) => <button type="button" key={text} className={'chip' + (on ? ' on' : '')}
    onPointerEnter={e => e.pointerType === 'mouse' && setPeek({ cat, s })} onFocus={() => setPeek({ cat, s })}
    onClick={() => { click(); setPeek({ cat, s }) }}>{text} <small>{num(items.filter(i => inGroup(i, cat, s)).length)}</small></button>
  const list = peek ? items.filter(i => inGroup(i, peek.cat, peek.s)) : []
  const bar = <div className="noprint peekwrap" onMouseLeave={() => setPeek(null)} onKeyDown={e => e.key === 'Escape' && setPeek(null)}>
    <div className="chips">{chip('सर्व', !c, '', '', () => { setC(''); setSub('') })}
      {Object.keys(CATALOG).map(k => chip(k, c === k, k, '', () => { setC(k); setSub('') }))}</div>
    {c && <div className="chips">{(CATALOG[c] || []).map(k => chip(k, sub === k, c, k, () => setSub(sub === k ? '' : k)))}</div>}
    {onPick && peek && <div className="peek">
      <div className="peekhead"><b>{peek.s || peek.cat || 'सर्व साहित्य'}</b><button type="button" className="ghost" aria-label="बंद करा" onClick={() => setPeek(null)}>✕</button></div>
      {list.map(i => <button type="button" className="pickrow" key={i.id} onClick={() => { onPick(i); setPeek(null) }}>
        <span>{label(i)}</span><small className={i.stock > 0 ? 'instock' : 'due'}>{i.stock > 0 ? stockText(i) : 'उपलब्ध नाही'}{isLow(i) ? ' ⚠ कमी' : ''}</small></button>)}
      {!list.length && <p>या वर्गात साहित्य नाही.</p>}</div>}
  </div>
  return { bar, shown: items.filter(i => inGroup(i, c, sub)) }
}

const groups = list => Object.values(list.reduce((g, i) => { (g[i.parent_id ?? i.id] ||= []).push(i); return g }, {}))
const title = i => [i.name, i.company].filter(Boolean).join(' ')
const variantText = i => [i.size, i.length, i.grade, i.hp && i.hp + ' HP', i.stage && i.stage + ' स्टेज'].filter(Boolean).join(' · ') || 'मूळ'

// a variant is stored as its own stock row, linked to one product by parent_id
function VariantForm({ base, v, reload, close }) {
  const { run, busy, msg } = useRun()
  const field = (name, text, type = 'text', required) => <input required={required} name={name} type={type} step="0.01" min={type === 'number' ? 0 : undefined} placeholder={text} defaultValue={v?.[name] || ''} />
  return <>{msg}<Form busy={busy} label={v ? 'प्रकार जतन करा' : 'प्रकार जोडा'} onSave={({ stock, ...d }) => run(async () => {
    if (!d.size && !d.grade && !d.length && !d.hp && !d.stage) throw new Error('साईज किंवा क्वालिटी भरा')
    for (const k of ['price', 'alt_price', 'bundle_length', 'bundle_price']) d[k] = +d[k] || 0
    const body = { ...(v || base), ...d, parent_id: v ? v.parent_id : base.parent_id ?? base.id }
    const rows = await api(v ? '/items/' + v.id : '/items', body, v ? 'PUT' : 'POST')
    try { if (+stock) await api(`/items/${rows[0].id}/stock`, { qty: +stock }) } finally { await reload(); close() }
  })}>
    <PumpModel cat={base.category} sub={base.subcategory} name={base.name} />{field('size', 'साईज (इंच / मिमी)')}{field('grade', 'क्वालिटी / गेज')}{field('length', 'लांबी')}
    {base.category === 'पंप व मोटार' && <>{field('hp', 'HP')}{field('stage', 'स्टेज')}</>}
    {field('price', `दर प्रति ${base.unit} (₹)`, 'number')}
    {FEET[base.unit] && field('alt_price', `दर प्रति ${base.unit === 'फूट' ? 'मीटर' : 'फूट'} (₹)`, 'number', isCable(base.subcategory))}
    {hasBundle(base.category, base.subcategory, base.name) && <>{field('bundle_length', `१ बंडल = किती ${base.unit}`, 'number')}{field('bundle_price', 'दर प्रति बंडल', 'number')}</>}
    <input name="stock" type="number" step="0.01" min="0" placeholder={v ? 'नवीन आवक' : 'साठा'} />
  </Form><button type="button" className="ghost" onClick={close}>रद्द करा</button></>
}

// pick a model from the product sheet and the pump specifications fill themselves in
function PumpModel({ cat, sub, name, inputs }) {
  if (cat !== 'पंप व मोटार') return null
  const fill = e => {
    const f = e.target.form.elements, model = e.target.value, pump = name || f.name?.value || ''
    if (!model) return
    const set = (field, value) => { if (f[field] && value) f[field].value = value }
    f.hp.value = model.match(/([\d.]+)\s*HP/i)?.[1] || ''
    f.stage.value = model.match(/(\d+)\s*Stage/i)?.[1] || ''
    set('grade', /single phase/i.test(pump) ? 'सिंगल फेज' : /three phase/i.test(pump) ? 'थ्री फेज' : '')
    set('size', pump.match(/\bV\d\b/i)?.[0])
  }
  return <>
    <select key={sub} onChange={fill} aria-label="पंप मॉडेल"><option value="">मॉडेल निवडा (HP / स्टेज)</option>
      {(sheet[cat]?.[sub]?.sizes || []).map(m => <option key={m} value={m}>{m.replace('Stage', 'स्टेज')}</option>)}</select>
    {inputs && <><input name="hp" placeholder="HP" /><input name="stage" placeholder="स्टेज" /><input name="grade" placeholder="फेज (सिंगल / थ्री)" /></>}
  </>
}

function Items({ items, reload }) {
  const { run, busy, msg } = useRun()
  const [vf, setVf] = useState(null), [edit, setEdit] = useState(null), [led, setLed] = useState(null), [q, setQ] = useState('')
  const [cat, setCat] = useState(''), [unit, setUnit] = useState('नग'), [sub, setSub] = useState(''), [pname, setPname] = useState(''), { bar, shown } = useCatalog(items)
  const save = (v, f) => run(async () => {
    if (v.qtyUnit === 'bundle' && !+v.bundle_length) throw new Error('एका बंडलमधील लांबी भरा')
    if (!edit?.id && items.some(i => i.name.trim() === v.name.trim() && i.category === v.category && (i.company || '') === v.company)) throw new Error('हे साहित्य आधीच आहे. त्यामध्ये "+ प्रकार" वापरा')
    if (edit?.id) for (const x of items.filter(x => x.id !== edit.id && (x.parent_id ?? x.id) === (edit.parent_id ?? edit.id)))
      await api('/items/' + x.id, { ...x, name: v.name, company: v.company, category: v.category, subcategory: v.subcategory, unit: v.unit, hsn: v.hsn, gst: +v.gst }, 'PUT')
    const rows = await api(edit?.id ? '/items/' + edit.id : '/items', { ...v, price: +v.price, gst: +v.gst, bundle_length: +v.bundle_length || 0, bundle_price: +v.bundle_price || 0, alt_price: +v.alt_price || 0 }, edit?.id ? 'PUT' : 'POST')
    if (+v.qty) await api(`/items/${rows[0].id}/stock`, { qty: +v.qty * (v.qtyUnit === 'bundle' ? +v.bundle_length : 1) })
    f.reset(); setEdit(null); setCat(''); setSub(''); setPname(''); setUnit('नग'); await reload()
  })
  const open = i => run(async () => setLed({ item: i, ...await api(`/items/${i.id}/ledger`) }))
  if (led) {
    const rows = [...led.entries.map(e => ({ key: 'e' + e.id, at: e.created_at, info: 'साठा नोंद', qty: +e.qty })),
      ...led.sales.map(r => ({ key: 's' + r.id, at: r.bills.created_at, info: `बिल ${num(r.bill_id)} · ${r.bills.customers.name} · ${rs(r.price)}`, qty: -(r.base_qty ?? r.qty) }))]
      .sort((x, y) => y.at.localeCompare(x.at))
    const now = items.find(i => i.id === led.item.id)?.stock ?? 0
    return <section className="card">{msg}<h2>{label(led.item)} — खातेवही</h2>
      <div className="stats"><Stat label="शिल्लक साठा" value={`${num(now)} ${led.item.unit}`} />
        <Stat label="एकूण विक्री" value={`${num(led.sales.reduce((s, r) => s + +(r.base_qty ?? r.qty), 0))} ${led.item.unit}`} /></div>
      <Form busy={busy} label="साठा जमा करा" onSave={(v, f) => run(async () => { await api(`/items/${led.item.id}/stock`, { qty: +v.qty }); f.reset(); await reload(); setLed({ item: led.item, ...await api(`/items/${led.item.id}/ledger`) }) })}>
        <input name="qty" type="number" step="0.01" placeholder="आलेला माल (दुरुस्तीसाठी वजा संख्या)" required /></Form>
      <div className="scroll"><table><thead><tr><th>दिनांक</th><th>तपशील</th><th>आवक</th><th>जावक</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.key}><td>{date(r.at)}</td><td>{r.info}</td><td>{r.qty > 0 ? num(r.qty) : ''}</td><td>{r.qty < 0 ? num(-r.qty) : ''}</td></tr>)}</tbody></table></div>
      <button className="ghost noprint" onClick={() => setLed(null)}>मागे</button></section>
  }
  return <>{msg}
    <section className="card"><h2>{edit?.id ? 'साहित्य बदला' : edit ? 'नवीन प्रकार (साईज / लांबी)' : 'नवीन साहित्य'}</h2>
      <Form key={edit ? edit.id ?? 'v' + edit.from : 'new'} busy={busy} label={edit?.id ? 'जतन करा' : 'साहित्य जोडा'} onSave={save}>
        <select name="category" value={cat} required onChange={e => { setCat(e.target.value); setSub(''); setPname(''); setUnit(unitFor(e.target.value, '')) }}><option value="">प्रकार निवडा</option>{Object.keys(CATALOG).map(c => <option key={c}>{c}</option>)}</select>
        <select key={cat} name="subcategory" required defaultValue={edit?.subcategory} onChange={e => { setSub(e.target.value); setUnit(unitFor(cat, e.target.value)) }}><option value="">उपप्रकार निवडा</option>{CATALOG[cat]?.map(c => <option key={c}>{c}</option>)}</select>
        <input name="name" list="names" placeholder="साहित्याचे नाव" defaultValue={edit?.name} required onChange={e => { setPname(e.target.value); if (!edit) setUnit(unitFor(cat, sub, e.target.value)) }} />
        {!edit && items.filter(x => x.category === cat && sameName(x.name, pname)).map(x => <p className="avail" key={x.id}>आधीच आहे: {label(x)} · साठा <b className={x.stock > 0 ? 'instock' : 'due'}>{x.stock > 0 ? stockText(x) : 'नाही'}</b> <Low i={x} /></p>)}
        <datalist id="names">{Object.keys(sheet[cat]?.[sub]?.names || {}).map(x => <option key={x} value={x} />)}</datalist><Mic />
        <input name="size" list="sizes" placeholder="साईज (उदा. २५ मिमी / १ इंच)" defaultValue={edit?.size} />
        <datalist id="sizes">{(sheet[cat]?.[sub]?.sizes || []).map(x => <option key={x} value={x} />)}</datalist>
        <input name="length" placeholder="लांबी (उदा. १० फूट)" defaultValue={edit?.length} />
        <PumpModel cat={cat} sub={sub} />
        <input name="company" placeholder="कंपनीचे नाव" defaultValue={edit?.company} />
        <input name="grade" placeholder="क्वालिटी / गेज (पाईपसाठी)" defaultValue={edit?.grade} />
        {cat === 'पंप व मोटार' && <><input name="hp" list="hps" placeholder="HP" defaultValue={edit?.hp} />
          <datalist id="hps">{['1', '1.5', '3', '5'].map(x => <option key={x} value={x} />)}</datalist>
          <input name="stage" placeholder="स्टेज" defaultValue={edit?.stage} /></>}
        <input name="qty" type="number" step="0.01" min="0" placeholder={edit?.id ? 'नवीन आवक नग / फूट' : 'किती साठा आहे (नग / फूट)'} />
        {hasBundle(cat, sub, pname) && <><select name="qtyUnit"><option value="unit">साठा फूट / नग मध्ये</option><option value="bundle">साठा बंडल मध्ये</option></select>
        <input name="bundle_length" type="number" step="0.01" min="0" placeholder="१ बंडल = किती फूट" defaultValue={edit?.bundle_length || ''} />
        <input name="bundle_price" type="number" step="0.01" min="0" placeholder="दर प्रति बंडल (₹)" defaultValue={edit?.bundle_price || ''} /></>}
        <input name="hsn" placeholder="HSN कोड" defaultValue={edit?.hsn} />
        <input name="gst" type="number" step="0.01" min="0" max="40" placeholder="GST %" defaultValue={edit?.gst} />
        <select name="unit" value={unit} onChange={e => setUnit(e.target.value)}>{(cat === 'पाईप' ? ['फूट', 'मीटर'] : ['नग', 'मीटर', 'फूट', 'सेट', 'रोल', 'बंडल', 'किलो']).map(c => <option key={c}>{c}</option>)}</select>
        <input name="price" type="number" step="0.01" min="0" placeholder={`दर प्रति ${unit} (₹)`} defaultValue={edit?.price} required />
        {FEET[unit] && <input required={isCable(sub)} name="alt_price" type="number" step="0.01" min="0" placeholder={`दर प्रति ${unit === 'फूट' ? 'मीटर' : 'फूट'} (₹)`} defaultValue={edit?.alt_price || ''} />}
      </Form>{edit && <button className="ghost" onClick={() => setEdit(null)}>रद्द करा</button>}</section>
    {bar}
    <input className="search" placeholder="साहित्य शोधा" value={q} onChange={e => setQ(e.target.value)} />
    {groups(items).filter(g => g.some(i => shown.includes(i)) && g.some(i => (label(i) + i.category + i.subcategory).toLowerCase().includes(q.toLowerCase()))).map(g => {
      const p = g[0], key = p.parent_id ?? p.id
      return <div className="card" key={key}>
        <div className="item"><div><b>{title(p)}</b><br /><small>{p.category} › {p.subcategory} · {num(g.length)} प्रकार</small></div>
          <div className="actions"><button className="ghost" onClick={() => { setEdit(p); setPname(p.name); setCat(p.category); setSub(p.subcategory); setUnit(p.unit); scrollTo(0, 0) }}>साहित्य बदला</button>
            <button onClick={() => setVf({ key })}>+ प्रकार</button></div></div>
        {g.map(i => <div className="variant" key={i.id}>
          <div><b>{variantText(i)}</b><br /><small className={i.stock > 0 ? 'instock' : 'due'}>{i.stock > 0 ? `साठा ${stockText(i)}` : 'उपलब्ध नाही'}</small> <Low i={i} /></div>
          <b>{rs(i.price)} / {i.unit}</b>
          <div className="actions"><button className="ghost" onClick={() => open(i)}>खातेवही</button><button className="ghost" onClick={() => setVf({ key, v: i })}>बदला</button>
            <button className="danger" disabled={busy} onClick={() => confirm(label(i) + ' काढायचे?') && run(async () => { await api('/items/' + i.id, null, 'DELETE'); setEdit(null); setVf(null); await reload() })}>काढा</button></div>
        </div>)}
        {vf?.key === key && <VariantForm key={vf.v?.id ?? 'new'} base={p} v={vf.v} reload={reload} close={() => setVf(null)} />}
      </div>
    })}</>
}

function StockRegister({ items, reload }) {
  const { run, busy, msg } = useRun()
  const [q, setQ] = useState(''), [only, setOnly] = useState(false)
  const { bar, shown } = useCatalog(items)
  const list = shown.filter(i => label(i).toLowerCase().includes(q.toLowerCase()) && (!only || i.stock <= 0))
  return <>{msg}<h2>दुकानातील साठा</h2>
    <div className="stats"><Stat label="एकूण साहित्य" value={num(groups(items).length)} /><Stat label="कमी साठा" value={num(items.filter(isLow).length)} /><Stat label="संपलेले" due value={num(items.filter(i => i.stock <= 0).length)} />
      <Stat label="साठ्याची विक्री किंमत" value={<Count v={items.reduce((s, i) => s + i.stock * i.price, 0)} />} /></div>
    {bar}
    <div className="row noprint"><input placeholder="साहित्य शोधा" value={q} onChange={e => setQ(e.target.value)} />
      <button className="ghost" onClick={() => setOnly(!only)}>{only ? 'सर्व दाखवा' : 'फक्त संपलेले'}</button><button className="ghost" onClick={() => window.print()}>प्रिंट</button></div>
    <section className="card">{list.map(i => <div className="stock" key={i.id}>
      <div><b>{label(i)}</b><br /><small>{i.category} › {i.subcategory}</small></div>
      <span className={'badge ' + (isLow(i) ? 'low' : i.stock > 0 ? 'ok' : 'no')}>{i.stock > 0 ? (isLow(i) ? '⚠ कमी साठा · ' : '') + stockText(i) : 'उपलब्ध नाही'}</span>
      <form className="noprint" onSubmit={e => { e.preventDefault(); const f = e.target; run(async () => { const price = +f.price.value; if (price > 0) await api('/items/' + i.id, { ...i, price }, 'PUT'); if (+f.qty.value) await api(`/items/${i.id}/stock`, { qty: +f.qty.value * (f.mode?.value === 'bundle' ? i.bundle_length : 1) }); f.reset(); await reload() }) }}>
        <input name="qty" type="number" step="0.01" placeholder="आवक" />
        {i.bundle_length > 0 && bundled(i) && <select name="mode"><option value="unit">{i.unit}</option><option value="bundle">बंडल</option></select>}
        <input name="price" type="number" step="0.01" min="0" placeholder={'दर ' + rs(i.price)} /><button disabled={busy}>जमा</button></form>
    </div>)}{!list.length && <p>साहित्य सापडले नाही.</p>}</section></>
}

const dateTime = d => new Date(d).toLocaleString('mr-IN', { dateStyle: 'medium', timeStyle: 'short' })
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function Analytics({ open }) {
  const { run, busy, msg } = useRun()
  const today = ymd(new Date()), month = today.slice(0, 8) + '01'
  const [range, setRange] = useState([today, today]), [data, setData] = useState(null)
  const [from, to] = range
  useEffect(() => {
    if (!from || !to || from > to) return
    const start = new Date(from + 'T00:00:00'), end = new Date(to + 'T00:00:00'); end.setDate(end.getDate() + 1)
    setData(null)
    run(async () => setData(await api(`/analytics?start=${start.toISOString()}&end=${end.toISOString()}`)))
  }, [from, to])
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0)
  const tab = (text, a) => <button className={'chip' + (from === a && to === today ? ' on' : '')} onClick={() => setRange([a, today])}>{text}</button>
  return <>{msg}<h2>विक्री अहवाल</h2>
    <div className="chips">{tab('आज', today)}{tab('या महिन्यात', month)}</div>
    <div className="row"><label>पासून <input type="date" value={from} max={today} onChange={e => setRange([e.target.value, to])} /></label>
      <label>पर्यंत <input type="date" value={to} max={today} onChange={e => setRange([from, e.target.value])} /></label></div>
    {from > to && <p className="err">"पासून" तारीख "पर्यंत" तारखेनंतर असू शकत नाही</p>}
    {busy && <Loader text="अहवाल तयार होत आहे…" />}
    {data && <>
      <div className="stats"><Stat label="एकूण विक्री" value={<Count v={sum(data.bills, b => +b.total)} />} /><Stat label="बिलांची संख्या" value={num(data.bills.length)} /></div>
      <div className="stats"><Stat label="बिल करताना जमा" value={rs(sum(data.bills, b => +b.paid))} /><Stat label="या बिलांची उधारी" due value={rs(sum(data.bills, b => b.total - b.paid))} />
        <Stat label="उधारी वसुली" value={rs(sum(data.payments, x => +x.amount))} /></div>
      <section className="card">{data.bills.map(b => <div className="variant" key={b.id}><span>{dateTime(b.created_at)}</span><b>{b.customers.name}</b><span>{rs(b.total)}</span>
        <button className="ghost" onClick={() => run(async () => open(await api('/bills/' + b.id)))}>पहा</button></div>)}
        {!data.bills.length && <p>या कालावधीत विक्री नाही.</p>}</section></>}</>
}

function Customers({ customers, reload, open }) {
  const { run, busy, msg } = useRun()
  const [edit, setEdit] = useState(null), [sel, setSel] = useState(null), [bills, setBills] = useState([]), [pays, setPays] = useState([]), [q, setQ] = useState('')
  const save = (v, f) => run(async () => {
    await api(edit ? '/customers/' + edit.id : '/customers', v, edit ? 'PUT' : 'POST')
    f.reset(); setEdit(null); await reload()
  })
  const show = c => run(async () => { setSel(c.id); setBills([]); setPays([]); setBills(await api(`/customers/${c.id}/bills`)); setPays(await api(`/customers/${c.id}/payments`)) })
  return <>{msg}
    <div className="stats"><Stat label="ग्राहक" value={num(customers.length)} />
      <Stat label="एकूण येणे बाकी" due value={<Count v={customers.reduce((s, c) => s + Math.max(0, c.balance), 0)} />} /></div>
    <section className="card"><h2>{edit ? 'ग्राहक बदला' : 'नवीन ग्राहक'}</h2>
      <Form key={edit?.id ?? 'new'} busy={busy} label={edit ? 'जतन करा' : 'ग्राहक जोडा'} onSave={save}>
        <input name="name" placeholder="ग्राहकाचे नाव" defaultValue={edit?.name} required /><Mic />
        <input name="mobile" required inputMode="numeric" pattern="[0-9]{10}" title="१० अंकी मोबाईल नंबर भरा" placeholder="मोबाईल नंबर" defaultValue={edit?.mobile ?? ''} /><Mic field="mobile" digits />
      </Form>{edit && <button className="ghost" onClick={() => setEdit(null)}>रद्द करा</button>}</section>
    <input className="search" placeholder="ग्राहक शोधा" value={q} onChange={e => setQ(e.target.value)} />
    {customers.filter(c => `${c.name} ${c.mobile}`.toLowerCase().includes(q.toLowerCase())).map(c => <div className="card" key={c.id}>
      <div className="item"><div><b>{c.name}</b><br /><small>{c.mobile}</small></div><b className="due">{rs(c.balance)}</b>
        <div className="actions"><button className="ghost" onClick={() => show(c)}>खाते</button>
          <button className="ghost" onClick={() => { setEdit(c); scrollTo(0, 0) }}>बदला</button>
          <button className="danger" disabled={busy} onClick={() => confirm(c.name + ' काढायचे?') && run(async () => { await api('/customers/' + c.id, null, 'DELETE'); setEdit(null); await reload() })}>काढा</button></div></div>
      {c.balance > 0 && <div className="row"><WaButton mobile={c.mobile} label="उधारीचा संदेश पाठवा"
        text={`नमस्कार ${c.name},\nशिवम सेल्स अँड सर्व्हिसेस कडून: आपली ${rs(c.balance)} उधारी बाकी आहे. कृपया सोयीनुसार लवकर जमा करावी.\nधन्यवाद 🙏`} /></div>}
      {sel === c.id && <>
        <Form busy={busy} label="रक्कम जमा करा" onSave={(v, f) => run(async () => {
          if (+v.amount > +c.balance) return alert(`उधारीपेक्षा जास्त रक्कम जमा करता येणार नाही.\nबाकी उधारी: ${rs(Math.max(0, c.balance))}`)
          await api('/payments', { customer_id: c.id, amount: +v.amount }); f.reset(); setPays(await api(`/customers/${c.id}/payments`)); await reload() })}>
          <input name="amount" type="number" step="0.01" min="0.01" placeholder="जमा रक्कम" required /></Form>
        <h2>जमा रक्कम इतिहास</h2>
        {!pays.length && <p>अजून रक्कम जमा नाही.</p>}
        {pays.map(x => <div className="variant" key={x.id}><span>{dateTime(x.created_at)}</span><b className="instock">{rs(x.amount)}</b></div>)}
        <h2>बिले</h2>
        {bills.map(b => <div className="variant" key={b.id}><button className="ghost" onClick={() => run(async () => open(await api('/bills/' + b.id)))}>बिल क्र. {num(b.id)}</button>
          <span>{dateTime(b.created_at)}</span><span>{rs(b.total)} · भरले {rs(b.paid)}</span></div>)}
      </>}
    </div>)}</>
}

function QuickAdd({ items, reload }) {
  const { run, busy, msg } = useRun()
  const [sub, setSub] = useState(''), [cat, setCat] = useState(''), [done, setDone] = useState('')
  return <details className="card noprint"><summary>+ यादीत नसलेले साहित्य जोडा</summary>{msg}
    <Form busy={busy} label="साहित्य व साठा जतन करा" onSave={({ stock, ...v }, f) => run(async () => {
      setDone('')
      const old = items.find(x => x.category === v.category && sameName(x.name, v.name) && sameName(x.size, v.size))
      if (old) throw new Error(`हे साहित्य आधीच यादीत आहे (साठा ${num(old.stock)} ${old.unit}). खालील यादीतून निवडा`)
      const rows = await api('/items', { ...v, price: +v.price })
      f.reset()
      try { if (+stock) await api(`/items/${rows[0].id}/stock`, { qty: +stock }) } finally { await reload() }
      setDone(v.name + ' जोडले. आता खालील यादीतून निवडा')
    })}>
      <select name="category" value={cat} required onChange={e => { setCat(e.target.value); setSub('') }}><option value="">प्रकार निवडा</option>{Object.keys(CATALOG).map(c => <option key={c}>{c}</option>)}</select>
      <select key={'sub-' + cat} name="subcategory" required onChange={ev => setSub(ev.target.value)}><option value="">उपप्रकार निवडा</option>{CATALOG[cat]?.map(c => <option key={c}>{c}</option>)}</select>
      <PumpModel cat={cat} sub={sub} inputs />
      <input name="size" placeholder="साईज (उदा. १ इंच)" />
      <input name="name" placeholder="साहित्याचे नाव" required /><Mic />
      <select name="unit" key={'unit-' + cat + sub} defaultValue={unitFor(cat, sub)}>{(cat === 'पाईप' ? ['फूट', 'मीटर'] : ['नग', 'मीटर', 'फूट', 'सेट', 'रोल', 'बंडल', 'किलो']).map(c => <option key={c}>{c}</option>)}</select>
      <input name="price" type="number" step="0.01" min="0" placeholder="दर (₹)" required />
      <input name="stock" type="number" step="0.01" min="0" placeholder="साठा" required />
    </Form>{done && <p className="instock">{done}</p>}</details>
}

function NewBill({ items, customers, reload, open }) {
  const { run, busy, msg } = useRun()
  const [cust, setCust] = useState(''), [lines, setLines] = useState([]), [paid, setPaid] = useState(''), [disc, setDisc] = useState(''), [pct, setPct] = useState(true)
  const [pick, setPick] = useState(''), [mode, setMode] = useState(''), [prod, setProd] = useState('')
  const sel = items.find(x => x.id === +pick), m = sel && modes(sel).includes(mode) ? mode : ''
  const { bar, shown } = useCatalog(items, i => { setProd(String(i.parent_id ?? i.id)); setPick(String(i.id)); setMode('') })
  // edit a line already on the bill; base = stock units it uses
  const change = (n, patch) => setLines(lines.map((l, m) => {
    if (m !== n) return l
    const next = { ...l, ...patch }, item = items.find(x => x.id === l.id)
    return { ...next, base: Math.round(+next.qty * factor(item || l, l.mode) * 100) / 100 }
  }))
  const short = lines.find(l => lines.reduce((t, x) => t + (x.id === l.id ? x.base : 0), 0) > (items.find(x => x.id === l.id)?.stock ?? 0) + 0.001)
  const invalid = lines.some(l => !(+l.qty > 0) || !(+l.price > 0))
  const r2 = x => Math.round((x + 1e-9) * 100) / 100
  const taxable = r2(lines.reduce((s, l) => s + r2(l.price * l.qty), 0))
  const off = pct ? r2(taxable * disc / 100) : r2(+disc)
  const badOff = off < 0 || off > taxable
  const raw = lines.reduce((s, l) => s + r2(l.price * l.qty) * (l.gst || 0) / 200, 0)
  const half = taxable && !badOff ? r2(raw * (taxable - off) / taxable) : 0
  const total = r2(taxable - (badOff ? 0 : off) + 2 * half)
  return <>{msg}
    <div className="row"><select value={cust} onChange={e => setCust(e.target.value)}><option value="">ग्राहक निवडा</option>
      {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
    <QuickAdd items={items} reload={reload} />
    {bar}
    <Form busy={busy} label="बिलात जोडा" onSave={(v, f) => run(async () => {
      let i = items.find(x => x.id === +v.item)
      if (!i) throw new Error('साहित्य निवडा')
      const unitSold = v.mode, times = factor(i, unitSold)
      if (!(times > 0)) throw new Error('साहित्य > बदला मध्ये एका बंडलची लांबी भरा')
      const key = rateKey(i, unitSold)
      // only the rate can be saved from the billing desk; stock is changed in साठा / साहित्य
      if (+v.rate > 0) {
        await api('/items/' + i.id, { ...i, [key]: +v.rate }, 'PUT')
        i = { ...i, [key]: +v.rate }
        f.elements.rate.value = ''
        await reload()
      }
      if (!(i[key] > 0)) throw new Error('या साहित्याचा दर ठरलेला नाही. "दर" मध्ये रक्कम भरा')
      const base = Math.round(+v.qty * times * 100) / 100
      const used = lines.reduce((s, l) => s + (l.id === i?.id ? l.base : 0), 0)
      if (!i || used + base > i.stock) throw new Error(`${i ? label(i) : 'साहित्य'} उपलब्ध नाही (शिल्लक: ${num(i?.stock ?? 0)})`)
      setLines([...lines.map(l => l.id === i.id && l.mode === unitSold ? { ...l, price: l.custom ? l.price : i[key] } : l), { ...i, qty: +v.qty, base, mode: unitSold, price: i[key], unit: unitSold }]); f.reset(); setPick(''); setMode(''); setProd('')
    })}>
      <select required value={prod} onChange={e => { const g = groups(items).find(g => String(g[0].parent_id ?? g[0].id) === e.target.value); setProd(e.target.value); setPick(g?.length === 1 ? String(g[0].id) : ''); setMode('') }}>
        <option value="">साहित्य निवडा</option>{groups(shown).map(g => <option key={g[0].id} value={g[0].parent_id ?? g[0].id}>{title(g[0])} ({g[0].subcategory})</option>)}</select>
      <select name="item" required value={pick} onChange={e => { setPick(e.target.value); setMode('') }}><option value="">प्रकार निवडा</option>
        {items.filter(i => String(i.parent_id ?? i.id) === prod).map(i => <option key={i.id} value={i.id}>{variantText(i)} — {rs(i.price)}/{i.unit}{i.stock > 0 ? ` · साठा ${num(i.stock)}${isLow(i) ? ' ⚠ कमी' : ''}` : ' (उपलब्ध नाही)'}</option>)}</select>
      {sel && <fieldset className="ask"><legend>कशात हवे?</legend>{modes(sel).map(x => <label key={x} className={m === x ? 'on' : ''}>
        <input type="radio" name="mode" value={x} required checked={m === x} onChange={() => setMode(x)} />
        {x} <small>{sel[rateKey(sel, x)] > 0 ? rs(sel[rateKey(sel, x)]) : 'दर नाही'}</small></label>)}</fieldset>}
      <input key={pick} name="qty" defaultValue={sel?.category === 'पंप व मोटार' ? 1 : ''} type="number" step="0.01" min="0.01" placeholder={m ? `किती ${m}` : 'प्रमाण'} required />
      {sel && (sel.category === 'पाईप' || sel.subcategory === 'केबल') && !FEET[sel.unit] && <p className="err">फूट / मीटर / बंडलचे वेगळे दर ठेवण्यासाठी साहित्य › साहित्य बदला मध्ये युनिट "फूट" किंवा "मीटर" निवडा</p>}
      {sel && <p className="avail">उपलब्ध साठा <b className={sel.stock > 0 ? 'instock' : 'due'}>{sel.stock > 0 ? stockText(sel) : 'नाही'}</b> <Low i={sel} /></p>}
      <input name="rate" type="number" step="0.01" min="0" placeholder={m ? `दर प्रति ${m}: ${sel[rateKey(sel, m)] > 0 ? rs(sel[rateKey(sel, m)]) : 'ठरलेला नाही'}` : 'दर'} />
    </Form>
    {lines.map((l, n) => <div className="line" key={n}>
      <b>{label(l)}</b>
      <div className="qty"><button type="button" className="ghost" aria-label="कमी करा" disabled={+l.qty <= 1} onClick={() => change(n, { qty: +l.qty - 1 })}>−</button>
        <input type="number" step="0.01" min="0.01" aria-label="प्रमाण" value={l.qty} onChange={e => change(n, { qty: e.target.value })} />
        <button type="button" className="ghost" aria-label="वाढवा" onClick={() => change(n, { qty: +l.qty + 1 })}>+</button><span>{l.unit}</span></div>
      <label className="rate">दर ₹ <input type="number" step="0.01" min="0.01" value={l.price} onChange={e => change(n, { price: e.target.value, custom: true })} /></label>
      <b>{rs(l.qty * l.price)}</b>
      <button type="button" className="danger" onClick={() => setLines(lines.filter((_, m) => m !== n))}>काढा</button>
    </div>)}
    {short && <p className="err">{label(short)} साठी पुरेसा साठा नाही</p>}
    <div className="row"><input type="number" min="0" step="0.01" value={disc} onChange={e => setDisc(e.target.value)} placeholder="सूट (डिस्काउंट)" />
      <select value={pct ? '%' : '₹'} onChange={e => setPct(e.target.value === '%')}><option value="%">टक्के (%)</option><option value="₹">रुपये (₹)</option></select></div>
    {badOff && <p className="err">सूट साहित्य रकमेपेक्षा जास्त असू शकत नाही</p>}
    <p className="tax">साहित्य: {rs(taxable)} · सूट: {rs(badOff ? 0 : off)} · S.GST: {rs(half)} · C.GST: {rs(half)}</p>
    <div className="total"><span>एकूण</span><b><Count v={total} /></b></div>
    <div className="row"><input type="number" min="0" step="0.01" value={paid} onChange={e => setPaid(e.target.value)} placeholder="आत्ता भरलेली रक्कम" />
      <button disabled={busy || !cust || !lines.length || badOff || invalid || !!short} onClick={() => run(async () => {
        const bill = await api('/bills', { customer_id: +cust, paid: +paid, discount: +disc, percent: pct, items: lines.map(l => ({ item_id: l.id, qty: +l.qty, mode: l.mode, rate: +l.price })) })
        open(bill); await reload()
      })}>बिल तयार करा</button></div></>
}

// WhatsApp chat link for an Indian mobile number; empty when the number is not usable
function waLink(mobile, text) {
  let n = String(mobile || '').replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d)).replace(/\D/g, '').replace(/^0/, '')
  if (n.length === 10) n = '91' + n
  return /^91\d{10}$/.test(n) ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : ''
}
const WaButton = ({ mobile, text, label }) => {
  const href = waLink(mobile, text)
  return href ? <a className="wa" href={href} target="_blank" rel="noreferrer">{label}</a> : <small className="due">मोबाईल नंबर भरा</small>
}
const billText = b => `नमस्कार ${b.customers.name},\nशिवम सेल्स अँड सर्व्हिसेस\nबिल क्र. ${num(b.id)} (${new Date(b.created_at).toLocaleDateString('mr-IN')})\nएकूण: ${rs(b.total)}\nभरले: ${rs(b.paid)}\nया बिलाची बाकी: ${rs(b.total - b.paid)}\nधन्यवाद 🙏`

function SharePdf({ b }) {
  const { run, busy, msg } = useRun()
  const share = () => run(async () => {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
    await document.fonts.ready
    // the bill is captured as a picture so Marathi letters stay correct
    const canvas = await html2canvas(document.querySelector('.bill'), { scale: 2, windowWidth: 800, onclone: d => Object.assign(d.querySelector('.bill').style, { width: '600px', animation: 'none' }) })
    const w = 134, h = canvas.height * w / canvas.width
    const pdf = new jsPDF({ unit: 'mm', format: [148, Math.max(210, h + 14)] })
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 7, 7, w, h)
    const file = new File([pdf.output('blob')], `bill-${b.id}.pdf`, { type: 'application/pdf' })
    if (navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file] }) } catch (e) { if (e.name === 'AbortError') return }
    }
    pdf.save(file.name)
  })
  return <>{msg}<button className="wa" disabled={busy} onClick={share}>{busy ? 'PDF तयार होत आहे…' : 'PDF शेअर करा'}</button></>
}

function DeleteBill({ id, onDeleted }) {
  const { run, busy, msg } = useRun()
  const [ask, setAsk] = useState(false)
  if (!ask) return <div className="row noprint"><button className="danger" onClick={() => setAsk(true)}>बिल काढा</button></div>
  return <div className="card noprint">{msg}<b>बिल क्र. {num(id)} कायमचे काढायचे? साहित्य साठ्यात परत जमा होईल.</b>
    <Form busy={busy} label={busy ? 'काढत आहे…' : 'खात्री करून काढा'} onSave={v => run(async () => { await api(`/bills/${id}/delete`, { password: v.password }); await onDeleted() })}>
      <input name="password" type="password" autoComplete="current-password" placeholder="प्रशासकाचा पासवर्ड" required autoFocus /></Form>
    <button className="ghost" disabled={busy} onClick={() => setAsk(false)}>रद्द करा</button></div>
}

const BillView = ({ b, close, onDeleted }) => <>
  <div className="bill">
    <div className="bill-top"><span>GSTN : 27AHUPM7230K1ZQ</span><span>॥ श्री गणेशा ॥</span><span>मो. ९८२२९७४५७५</span></div>
    <h2>शिवंम सेल्स ॲण्ड सर्व्हिसेस</h2>
    <p className="c">संभाजीनगर रोड, मुकींदपूर (नेवासा फाटा) ता. नेवासा, जि. अहिल्यानगर</p>
    <p className="c goods">पारस पी.व्ही.सी. पाईप, जी.आय. पाईप, आर.सी.सी. पाईप, क्रॉम्प्टन सबमर्शिबल पंप, मोनोब्लॉक, ओपनवेल, मोटार, स्लुस वॉल, जनरेटर, सोना ठिबक सिंचन व सर्व प्रकारचे मशिनरीचे ठोक व किरकोळ विक्रेते</p>
    <div className="bill-top"><span>बिल क्र. <b>{num(b.id)}</b></span><span>दिनांक : {date(b.created_at)}</span></div>
    <p>श्री. {b.customers.name} {b.customers.mobile && '| मो. ' + b.customers.mobile}</p>
    <table><thead><tr><th>अ.नं.</th><th>मालाचा तपशील</th><th>HSN</th><th>GST%</th><th>नग</th><th>दर</th><th>रक्कम</th></tr></thead>
      <tbody>{b.bill_items.map((l, n) => <tr key={l.id}><td>{num(n + 1)}</td><td>{l.name}</td><td>{l.hsn}</td><td>{num(l.gst)}</td><td>{num(l.qty)} {l.unit}</td><td>{rs(l.price)}</td><td>{rs(l.price * l.qty)}</td></tr>)}</tbody>
      <tfoot>{[['साहित्य रक्कम', b.total - b.sgst - b.cgst + +b.discount], ['सूट', b.discount], ['करपात्र रक्कम', b.total - b.sgst - b.cgst], ['S.GST', b.sgst], ['C.GST', b.cgst], ['एकूण', b.total], ['जमा', b.paid], ['बाकी', b.total - b.paid]].map(([k, v]) => <tr key={k}><th colSpan="6">{k}</th><th>{rs(v)}</th></tr>)}</tfoot></table>
    <p>अक्षरी रुपये : ______________________________</p>
    <div className="bill-top sign"><span>माल घेणाऱ्याची सही</span><span>शिवंम सेल्स ॲण्ड सर्व्हिसेस करिता</span></div>
  </div>
  <div className="row noprint"><button onClick={() => window.print()}>प्रिंट / PDF</button><SharePdf b={b} /><WaButton mobile={b.customers.mobile} text={billText(b)} label="ग्राहकाला संदेश" /><button className="ghost" onClick={close}>मागे</button></div>
  <DeleteBill key={b.id} id={b.id} onDeleted={onDeleted} /></>

function History({ open }) {
  const { run, busy, msg } = useRun()
  const [bills, setBills] = useState(null)
  const load = () => run(async () => setBills(await api('/bills')))
  useEffect(() => { load() }, [])
  return <>{msg}<h2>अलीकडील बिले</h2>
    {!bills && (msg ? <button onClick={load}>पुन्हा प्रयत्न करा</button> : <Loader text="बिले लोड होत आहेत…" />)}
    {bills && !bills.length && <p>अजून एकही बिल नाही.</p>}
    {bills?.map(b => <div className="card item" key={b.id}>
      <div><b>{b.customers.name}</b><br /><small>बिल क्र. {num(b.id)} · {date(b.created_at)}</small></div>
      <div><b>{rs(b.total)}</b><br /><small className="due">उधारी {rs(b.total - b.paid)}</small></div>
      <button className="ghost" onClick={() => open(b)}>पहा</button></div>)}</>
}

function Mic({ field = 'name', digits }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  const [on, setOn] = useState(false)
  if (!SR) return null
  return <button type="button" className={'mic' + (on ? ' live' : '')} aria-label="बोलून भरा" title="बोलून भरा" disabled={on} onClick={e => {
    const input = e.currentTarget.form.elements[field], r = new SR()
    r.lang = 'mr-IN'
    r.onresult = ev => { const t = ev.results[0][0].transcript.replace(/\.$/, ''); input.value = digits ? t.replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d)).replace(/\D/g, '') : t }
    r.onerror = () => alert('आवाज ओळखता आला नाही. मायक्रोफोनला परवानगी द्या व पुन्हा बोला')
    r.onend = () => setOn(false)
    setOn(true); r.start()
  }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 11a7 7 0 0 0 14 0M12 18v3" /></svg></button>
}
const label = i => [i.name, i.company, i.size, i.length, i.grade, i.hp && i.hp + ' HP', i.stage && i.stage + ' स्टेज'].filter(Boolean).join(' ')

function Login() {
  const [show, setShow] = useState(false)
  const { run, busy, msg } = useRun()
  return <div className="login">
    <aside>
      <svg viewBox="0 0 400 400" aria-hidden="true">{[0, 1, 2, 3].map(n => <circle key={n} cx="200" cy="200" r="180" style={{ animationDelay: n * 1.5 + 's' }} />)}
        <path d="M200 135C200 135 245 190 245 220a45 45 0 0 1-90 0c0-30 45-85 45-85z" /></svg>
      <div><h2 className="shop">शिवम सेल्स<em>अँड सर्व्हिसेस</em></h2>
        <p className="addr">संभाजीनगर रोड, मुकींदपूर (नेवासा फाटा), ता. नेवासा, जि. अहिल्यानगर<br />मो. ९८२२९७४५७५</p>
        <ul><li>पाईप</li><li>पंप व मोटार</li><li>ठिबक सिंचन</li><li>फिटिंग्ज</li></ul></div>
    </aside>
    <section>
      <div className="panel"><small>दुकान व्यवस्थापन</small><h2>पुन्हा स्वागत आहे</h2><p>पुढे जाण्यासाठी लॉगिन करा</p>{msg}
        <Form busy={busy} label={busy ? 'कृपया थांबा…' : 'लॉगिन करा  →'} onSave={v => run(async () => {
          const { error } = await sb.auth.signInWithPassword({ email: v.email, password: v.password })
          if (error) throw new Error('ईमेल किंवा पासवर्ड चुकीचा आहे')
        })}>
          <label>ईमेल<input name="email" type="email" autoComplete="username" placeholder="name@example.com" required /></label>
          <label>पासवर्ड<input name="password" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" required /></label>
          <label className="check"><input type="checkbox" onChange={e => setShow(e.target.checked)} /> पासवर्ड दाखवा</label>
        </Form></div>
    </section></div>
}

function App() {
  const [session, setSession] = useState(undefined), [bill, setBill] = useState(null)
  const [items, setItems] = useState([]), [ready, setReady] = useState(false), [customers, setCustomers] = useState([])
  const { run, msg } = useRun()
  const reload = async () => { const [i, c] = await Promise.all([api('/items'), api('/customers')]); setItems(i); setCustomers(c); setReady(true) }
  useEffect(() => { const { data } = sb.auth.onAuthStateChange((_, s) => setSession(s)); return () => data.subscription.unsubscribe() }, [])
  useEffect(() => { if (session) run(reload) }, [session?.user.id])
  const [hash, go] = useRoute()
  const ROUTES = { bill: 'बिल', history: 'बिल इतिहास', stock: 'साठा', items: 'साहित्य', customers: 'ग्राहक व उधारी', analytics: 'विक्री' }
  const [, page = 'bill', id] = hash.split('/')
  const tab = ROUTES[page] || 'बिल', setTab = t => go(Object.keys(ROUTES).find(k => ROUTES[k] === t))
  const open = b => { setBill(b); go('invoice/' + b.id) }
  useEffect(() => { if (session && page === 'invoice' && bill?.id !== +id) run(async () => setBill(await api('/bills/' + id))) }, [session?.user.id, hash])
  const props = { items, customers, reload, open }
  return <><header><h1>शिवम सेल्स</h1><small>बोअरवेल पंप · पाईप · ठिबक सिंचन</small></header><main>
    {session === undefined ? <Loader text="उघडत आहे…" /> : !session ? <Login /> : page === 'invoice' ? (bill?.id === +id ? <BillView b={bill} close={() => history.back()} onDeleted={async () => { setBill(null); go('history'); await reload() }} /> : <>{msg}{!msg && <Loader text="बिल लोड होत आहे…" />}<button className="ghost" onClick={() => go('history')}>मागे</button></>) : <>
      <nav>{['बिल', 'बिल इतिहास', 'साठा', 'साहित्य', 'ग्राहक व उधारी', 'विक्री'].map(t => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}><svg viewBox="0 0 24 24"><path d={{ 'बिल': 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', 'बिल इतिहास': 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0', 'साठा': 'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9', 'साहित्य': 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z', 'विक्री': 'M4 20V10M10 20V4M16 20v-7M3 20h18', 'ग्राहक व उधारी': 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21c1-5 15-5 16 0' }[t]} /></svg> {t}</button>)}
        <button onClick={() => sb.auth.signOut()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9" /></svg> बाहेर पडा</button></nav>
      {msg}
      {!ready ? (msg ? <button onClick={() => run(reload)}>पुन्हा प्रयत्न करा</button> : <Loader text="साहित्य लोड होत आहे…" />) : <div className="page" key={tab}>{tab === 'बिल' ? <NewBill {...props} /> : tab === 'बिल इतिहास' ? <History open={open} /> : tab === 'विक्री' ? <Analytics open={open} /> : tab === 'साठा' ? <StockRegister {...props} /> : tab === 'साहित्य' ? <Items {...props} /> : <Customers {...props} />}</div>}
    </>}
  </main></>
}
createRoot(document.getElementById('root')).render(<App />)

// mouse wheel and arrow keys move a focused number box in whole steps (1, 2, 3); decimals can still be typed
function stepWhole(e, up) {
  const el = e.target
  if (el.type !== 'number' || el !== document.activeElement) return
  e.preventDefault()
  const v = Number(el.value) || 0, next = up ? Math.floor(v) + 1 : Math.ceil(v) - 1
  if ((el.min !== '' && next < +el.min) || (el.max !== '' && next > +el.max)) return
  // native setter + input event, so React state (totals, discount) updates too
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, next)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
addEventListener('wheel', e => e.deltaY && stepWhole(e, e.deltaY < 0), { passive: false })
addEventListener('keydown', e => (e.key === 'ArrowUp' || e.key === 'ArrowDown') && stepWhole(e, e.key === 'ArrowUp'))
