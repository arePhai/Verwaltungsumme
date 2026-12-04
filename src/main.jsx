import React, {useEffect, useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createClient} from '@supabase/supabase-js';
import {Lock, Unlock, RefreshCw, Plus, Trash2, Pencil, LogOut, History, ShieldCheck, Send, RotateCcw} from 'lucide-react';
import './style.css';

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && anon ? createClient(url, anon) : null;

function App(){
  const [session,setSession]=useState(null), [profile,setProfile]=useState(null), [tab,setTab]=useState('eingabe');
  const [email,setEmail]=useState(''), [password,setPassword]=useState(''), [error,setError]=useState('');
  const [status,setStatus]=useState([]), [entries,setEntries]=useState([]), [logs,setLogs]=useState([]);
  const [pending,setPending]=useState([]), [num,setNum]=useState(''), [amount,setAmount]=useState(''), [system,setSystem]=useState('3'), [mode,setMode]=useState('Gerade'), [category,setCategory]=useState('Oben'), [flip,setFlip]=useState(false);
  const [limits,setLimits]=useState({}), [newId,setNewId]=useState(''), [newLimit,setNewLimit]=useState('');
  const [busy,setBusy]=useState(false), [range,setRange]=useState('7');

  useEffect(()=>{ if(!supabase)return; supabase.auth.getSession().then(({data})=>setSession(data.session)); const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s)); return ()=>subscription.unsubscribe(); },[]);
  useEffect(()=>{ if(session) loadProfile(); else {setProfile(null);setStatus([]);setEntries([])} },[session]);
  useEffect(()=>{ if(profile) refresh(); },[profile,tab]);
  async function loadProfile(){
    const {data,error}=await supabase.from('profiles').select('role,display_name').eq('id',session.user.id).single();
    if(error){setError('Profil nicht gefunden. Bitte den Admin das Konto in profiles freischalten lassen.');return;}
    setProfile(data);
  }
  async function refresh(){
    if(!supabase||!profile)return;
    const s=await supabase.rpc('guest_number_status');
    if(!s.error)setStatus(s.data||[]);
    if(profile.role==='admin'){
      const e=await supabase.from('bookings').select('*').order('created_at',{ascending:false}).limit(500);
      if(!e.error)setEntries(e.data||[]);
      const l=await supabase.from('audit_log').select('*').order('created_at',{ascending:false}).limit(500);
      if(!l.error)setLogs(l.data||[]);
      const n=await supabase.from('number_settings').select('*').order('system').order('number_id');
      if(!n.error){const m={};(n.data||[]).forEach(x=>m[`${x.system}-${x.number_id}`]=x);setLimits(m);}
    }
  }
  async function signIn(e){e.preventDefault();setBusy(true);setError('');const {error}=await supabase.auth.signInWithPassword({email,password});if(error)setError(error.message);setBusy(false);}
  async function signOut(){await supabase.auth.signOut();setPending([]);}
  function addPending(){
    const clean=num.trim();
    const valid=system==='3'?/^\d{1,3}$/.test(clean)&&Number(clean)<=999:/^\d{1,2}$/.test(clean)&&Number(clean)<=99;
    if(!valid){setError(system==='3'?'Bitte eine Zahl von 000 bis 999 eingeben.':'Bitte eine Zahl von 00 bis 99 eingeben.');return;}
    const value=Number(amount);
    if(!Number.isFinite(value)||value<=0){setError('Bitte einen Betrag größer 0 eingeben.');return;}
    const padded=clean.padStart(system==='3'?3:2,'0');
    setPending(p=>[...p,{id:crypto.randomUUID(),system,number_id:padded,amount:value,mode:system==='3'?mode:category,flip}]);
    setNum('');setAmount('');setFlip(false);setError('');
  }
  const pendingTotal=useMemo(()=>pending.reduce((a,x)=>a+x.amount*(x.flip?2:1)*(x.system==='3'&&x.mode==='6er-Kombi'?6:1),0),[pending]);
  async function submitAll(){
    if(!pending.length)return;
    setBusy(true);setError('');
    const {error}=await supabase.rpc('submit_bookings',{p_items:pending.map(({system,number_id,amount,mode,flip})=>({system,number_id,amount,mode,flip}))});
    if(error)setError(error.message);else{setPending([]);await refresh();alert('Alle Eingaben wurden gespeichert.');}
    setBusy(false);
  }
  async function adminAction(fn,args){
    setBusy(true);setError('');const {error}=await supabase.rpc(fn,args);if(error)setError(error.message);await refresh();setBusy(false);
  }
  async function createNumber(){
    if(!newId.trim())return;
    await adminAction('admin_upsert_number',{p_system:'3',p_number_id:newId.trim().padStart(3,'0'),p_limit:newLimit?Number(newLimit):null});
    setNewId('');setNewLimit('');
  }
  async function toggleLock(row){await adminAction('admin_set_lock',{p_system:row.system,p_number_id:row.number_id,p_locked:!row.is_locked});}
  async function updateLimit(row){
    const val=prompt(`Neues Limit für ${row.number_id} (€)`,row.max_total??'');
    if(val===null)return;
    await adminAction('admin_upsert_number',{p_system:row.system,p_number_id:row.number_id,p_limit:val===''?null:Number(val)});
  }
  if(!supabase)return <main className="center"><section className="panel setup"><div className="logo">Σ</div><h1>Summenverwaltung</h1><p>Die App ist vorbereitet. Verbinde jetzt dein kostenloses Supabase-Projekt.</p><ol><li>Erstelle ein Projekt auf <a href="https://supabase.com" target="_blank">supabase.com</a>.</li><li>Führe <code>supabase/schema.sql</code> im SQL Editor aus.</li><li>Kopiere <code>.env.example</code> nach <code>.env</code> und trage URL und anon key ein.</li><li>Lege deinen Benutzer an und setze in <code>profiles</code> deine Rolle auf <code>admin</code>.</li></ol></section></main>;
  if(!session)return <main className="center"><form className="panel login" onSubmit={signIn}><div className="logo">Σ</div><h1>Summenverwaltung</h1><p className="muted">Sicher anmelden</p><label>E-Mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Passwort<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<p className="error">{error}</p>}<button disabled={busy}>Anmelden</button><small>Gastkonten werden vom Admin angelegt und freigeschaltet.</small></form></main>;
  if(!profile)return <main className="center"><div className="panel">Profil wird geladen … {error&&<p className="error">{error}</p>}</div></main>;
  return <div className="app">
    <header><div className="brand"><div className="logo small">Σ</div><div><b>Summenverwaltung</b><small>{profile.role==='admin'?'Administrator':'Gastzugang'}</small></div></div><button className="ghost" onClick={signOut}><LogOut size={16}/> Abmelden</button></header>
    <nav>{(profile.role==='admin'?['übersicht','zahlen','verlauf','eingabe']:['eingabe','status']).map(t=><button className={tab===t?'active':''} onClick={()=>setTab(t)} key={t}>{({übersicht:'Übersicht',zahlen:'Zahlen & Limits',verlauf:'Verlauf',eingabe:'Eingabe',status:'Status'})[t]}</button>)}</nav>
    <main>
      {error&&<div className="notice error">{error}<button className="ghost" onClick={()=>setError('')}>Schließen</button></div>}
      {tab==='eingabe'&&<section className="grid">
        <div className="panel"><h2>Neue Eingaben</h2><div className="seg"><button className={system==='3'?'selected':''} onClick={()=>{setSystem('3');setMode('Gerade')}}>3-stellig · 000–999</button><button className={system==='2'?'selected':''} onClick={()=>{setSystem('2');setCategory('Oben')}}>2-stellig · 00–99</button></div>
          <label>Zahl<input inputMode="numeric" placeholder={system==='3'?'z. B. 007':'z. B. 07'} value={num} onChange={e=>setNum(e.target.value.replace(/\D/g,''))}/></label>
          <div className="fliprow"><div><b>↔ FLIP</b><small>{num?`${num.padStart(system==='3'?3:2,'0')} ↔ ${num.padStart(system==='3'?3:2,'0').split('').reverse().join('')}`:'Spiegelzahl automatisch'}</small></div><button className={flip?'selected':''} onClick={()=>setFlip(!flip)}>{flip?'AN':'AUS'}</button></div>
          <label>Betrag (€)<input type="number" min="0.01" step="0.01" placeholder="z. B. 30,00" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
          {system==='3'?<><label>Modus</label><div className="seg three">{['Gerade','Flex','6er-Kombi'].map(x=><button className={mode===x?'selected':''} onClick={()=>setMode(x)} key={x}>{x}</button>)}</div></>:<><label>Kategorie</label><div className="seg three">{['Oben','Unten','O/U'].map(x=><button className={category===x?'selected':''} onClick={()=>setCategory(x)} key={x}>{x}</button>)}</div></>}
          <button className="primary" onClick={addPending}><Plus size={17}/> Weiter</button>
        </div>
        <div className="panel"><h2>Deine vorgemerkten Eingaben</h2>{pending.length===0?<p className="muted">Noch keine Eingaben vorgemerkt.</p>:pending.map(x=><div className="pending" key={x.id}><div><b>{x.number_id}{x.flip?` ↔ ${x.number_id.split('').reverse().join('')}`:''}</b><small>{x.system==='3'?x.mode:x.mode} · {x.flip?'Flip an':'Flip aus'}</small></div><b>{(x.amount*(x.system==='3'&&x.mode==='6er-Kombi'?6:1)*(x.flip?2:1)).toFixed(2)} €</b><button className="iconbtn" onClick={()=>setPending(p=>p.filter(y=>y.id!==x.id))}><Trash2 size={16}/></button></div>)}<div className="total"><span>Voraussichtlicher Gesamtwert</span><strong>{pendingTotal.toFixed(2)} €</strong></div><button className="primary" disabled={!pending.length||busy} onClick={submitAll}><Send size={16}/> Alle Eingaben absenden</button><small className="muted">„Weiter“ speichert noch nichts. Erst das Absenden überträgt alle vorgemerkten Einträge.</small></div>
      </section>}
      {tab==='status'&&<section className="panel"><h2>Status aller Zahlen</h2><p className="muted">Gäste sehen ausschließlich den Status, keine Summen oder Limits.</p><StatusList rows={status}/></section>}
      {tab==='übersicht'&&profile.role==='admin'&&<AdminOverview entries={entries} status={status}/>}
      {tab==='zahlen'&&profile.role==='admin'&&<section className="panel"><h2>Zahlen & Limits</h2><div className="inline"><input placeholder="Neue 3-stellige ID" value={newId} onChange={e=>setNewId(e.target.value.replace(/\D/g,'').slice(0,3))}/><input placeholder="Limit € (optional)" type="number" value={newLimit} onChange={e=>setNewLimit(e.target.value)}/><button className="primary" onClick={createNumber}><Plus size={16}/> Anlegen</button></div><div className="tablewrap"><table><thead><tr><th>System</th><th>Zahl</th><th>Status</th><th>Limit</th><th>Aktionen</th></tr></thead><tbody>{status.map(r=><tr key={r.system+r.number_id}><td>{r.system==='3'?'3-stellig':'2-stellig'}</td><td><b>{r.number_id}</b></td><td><span className={`pill ${r.is_locked?'red':r.is_half_active?'blue':'green'}`}>{r.is_locked?'Gesperrt':r.is_half_active?'50%-aktiv':'Frei'}</span></td><td>{r.max_total??'–'}</td><td><button className="ghost" onClick={()=>toggleLock(r)}>{r.is_locked?<Unlock size={15}/>:<Lock size={15}/>} {r.is_locked?'Entsperren':'Sperren'}</button> <button className="ghost" onClick={()=>updateLimit(r)}><Pencil size={15}/> Limit</button></td></tr>)}</tbody></table></div></section>}
      {tab==='verlauf'&&profile.role==='admin'&&<section className="panel"><h2><History size={19}/> Verlauf & Protokoll</h2><div className="inline"><select value={range} onChange={e=>setRange(e.target.value)}><option value="1">Heute</option><option value="7">Letzte 7 Tage</option><option value="30">Letzte 30 Tage</option><option value="365">Letzte 12 Monate</option></select><button className="ghost" onClick={refresh}><RefreshCw size={15}/> Aktualisieren</button></div>{logs.map(l=><div className="log" key={l.id}><b>{l.event_type}</b><span>{l.details}</span><small>{new Date(l.created_at).toLocaleString('de-DE')} · {l.actor_name||'System'}</small></div>)}</section>}
    </main>
    <footer><ShieldCheck size={14}/> Geschützte Anmeldung · Änderungen werden protokolliert</footer>
  </div>;
}
function StatusList({rows}){return <div className="statusgrid">{rows.map(r=><div className="statusitem" key={r.system+r.number_id}><b>{r.number_id}</b><span className={`dot ${r.is_locked?'red':r.is_half_active?'blue':'green'}`}></span><small>{r.is_locked?'Gesperrt':r.is_half_active?'50%-aktiv':'Frei'}</small></div>)}</div>}
function AdminOverview({entries,status}){
 const total=entries.reduce((a,e)=>a+Number(e.amount),0), three=entries.filter(e=>e.system==='3'), two=entries.filter(e=>e.system==='2');
 const sum=(arr,mode)=>arr.filter(e=>!mode||e.mode===mode).reduce((a,e)=>a+Number(e.amount),0);
 return <><section className="hero"><small>Gesamtwert aller Buchungen</small><strong>{total.toFixed(2)} €</strong><span>{entries.length} Buchungsvorgänge</span></section><section className="grid stats"><div className="panel"><h3>3-stellig · 000–999</h3><strong>{sum(three).toFixed(2)} €</strong><div className="statline">Gerade <b>{sum(three,'Gerade').toFixed(2)} €</b></div><div className="statline">Flex <b>{sum(three,'Flex').toFixed(2)} €</b></div><div className="statline">6er-Kombi <b>{sum(three,'6er-Kombi').toFixed(2)} €</b></div></div><div className="panel"><h3>2-stellig · 00–99</h3><strong>{sum(two).toFixed(2)} €</strong><p className="muted">Oben / Unten / O/U werden im Buchungsjournal einzeln ausgewiesen.</p></div><div className="panel"><h3>Zahlenstatus</h3><strong>{status.length}</strong><p className="muted">{status.filter(x=>x.is_locked).length} gesperrt · {status.filter(x=>x.is_half_active).length} 50%-aktiv</p></div></section><section className="panel"><h2>Letzte Buchungen</h2><div className="tablewrap"><table><thead><tr><th>Zeit</th><th>Gast</th><th>Zahl</th><th>Modus</th><th>Betrag</th></tr></thead><tbody>{entries.slice(0,15).map(e=><tr key={e.id}><td>{new Date(e.created_at).toLocaleString('de-DE')}</td><td>{e.actor_name||'–'}</td><td>{e.number_id}</td><td>{e.mode}</td><td>{Number(e.amount).toFixed(2)} €</td></tr>)}</tbody></table></div></section></>;
}
createRoot(document.getElementById('root')).render(<App/>);
