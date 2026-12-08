import React,{useEffect,useRef,useState} from 'react';
import MinecraftAdmin from './MinecraftAdmin';

type Loader='vanilla'|'fabric'|'forge';
type Provider='modrinth'|'curseforge';
type Kind='mod'|'modpack';
type Ref={provider:Provider;project_id:string;version_id:string};
type Pick=Ref&{name:string;versionName:string};
type Option={id:string;name:string};
type Spec={name:string;version:string;loader:Loader;loader_version:string|null;port:number;memory_mb:number;mods:Ref[];pack:Ref|null;accept_eula:boolean;white_list?:boolean};
export type Instance={id:string;slot:string;spec:Spec;ready:boolean;active:boolean;busy:boolean;status:string;action?:string;error?:string;java_major?:number;loader_version?:string;mods_installed:string[];steps:{name:string;status:string}[];duration_seconds?:number;firewall?:string};
type Options={versions:string[];ports:number[];curseforge:boolean;limit:number};
const base='/minecraft/instances';
const statuses:Record<string,string>={queued:'У черзі',running:'Виконується',succeeded:'Успішно',failed:'Помилка',interrupted:'Перервано',executed:'Виконано',skipped:'Пропущено',verified:'Перевірено'};
const loaderNames={vanilla:'Vanilla',fabric:'Fabric',forge:'Forge'};
function textError(e:unknown){return e instanceof Error?e.message:'Помилка запиту';}
async function request<T>(path:string,body?:unknown):Promise<T>{
  const r=await fetch('/api'+base+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!r.ok){const data=await r.json().catch(()=>({}));throw Error(typeof data.detail==='string'?data.detail:`HTTP ${r.status}`);}
  return r.json() as Promise<T>;
}
function query(params:Record<string,string>){return '?'+new URLSearchParams(params).toString();}
function ref(x:Pick):Ref{return {provider:x.provider,project_id:x.project_id,version_id:x.version_id};}

function Catalog({game,loader,kind,curseforge,onPick}:{game:string;loader:Loader;kind:Kind;curseforge:boolean;onPick:(p:Pick)=>void}){
  const [provider,setProvider]=useState<Provider>('modrinth'),[q,setQ]=useState(''),[results,setResults]=useState<Option[]>([]),[project,setProject]=useState<Option|null>(null),[versions,setVersions]=useState<Option[]>([]),[vid,setVid]=useState(''),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const seq=useRef(0);
  useEffect(()=>()=>{seq.current++;},[]);
  function reset(){seq.current++;setResults([]);setProject(null);setVersions([]);setVid('');setError('');setLoading(false);}
  async function search(){const n=++seq.current;setLoading(true);setError('');setResults([]);setProject(null);setVersions([]);setVid('');try{const rows=await request<Option[]>('/search'+query({provider,kind,version:game,loader,q}));if(n===seq.current)setResults(rows);}catch(e){if(n===seq.current)setError(textError(e));}finally{if(n===seq.current)setLoading(false);}}
  async function choose(p:Option){const n=++seq.current;setProject(p);setVersions([]);setVid('');setError('');setLoading(true);try{const rows=await request<Option[]>('/versions'+query({provider,kind,project:p.id,version:game,loader}));if(n===seq.current){setVersions(rows);setVid(rows[0]?.id||'');}}catch(e){if(n===seq.current)setError(textError(e));}finally{if(n===seq.current)setLoading(false);}}
  return <div className="mc-catalog"><h3>{kind==='mod'?'Пошук модів':'Пошук збірок'}</h3>
    <label>Платформа<select value={provider} onChange={e=>{reset();setProvider(e.target.value as Provider);}}><option value="modrinth">Modrinth</option><option value="curseforge" disabled={!curseforge}>CurseForge{!curseforge?' (потрібен API-ключ)':''}</option></select></label>
    <label>Пошук<input value={q} maxLength={100} onChange={e=>setQ(e.target.value)} placeholder={kind==='mod'?'Fabric API, Lithium…':'All the Mods, Better MC…'} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void search();}}}/></label>
    <button type="button" className="secondary" disabled={loading||!game} onClick={search}>{loading?'Завантаження…':'Знайти'}</button>
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="mc-results">{results.map(p=><button type="button" key={p.id} className={'secondary '+(project?.id===p.id?'mc-selected':'')} onClick={()=>choose(p)}>{p.name}</button>)}</div>
    {project&&<><label>Версія {project.name}<select value={vid} onChange={e=>setVid(e.target.value)}><option value="">Оберіть файл</option>{versions.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
    {!loading&&!versions.length&&<p className="notice">Немає сумісних файлів.</p>}
    <button type="button" disabled={!vid||loading} onClick={()=>onPick({provider,project_id:project.id,version_id:vid,name:project.name,versionName:versions.find(v=>v.id===vid)?.name||vid})}>{kind==='mod'?'Додати мод':'Обрати збірку'}</button></>}
  </div>;
}

function CreateForm({options,onCreate,pending}:{options:Options;onCreate:(s:Spec)=>Promise<boolean>;pending:boolean}){
  const [name,setName]=useState(''),[support,setSupport]=useState(false),[loader,setLoader]=useState<Loader>('vanilla'),[game,setGame]=useState(options.versions[0]||''),[port,setPort]=useState(String(options.ports[0]||'')),[memory,setMemory]=useState('2048'),[eula,setEula]=useState(false),[whiteList,setWhiteList]=useState(true),[mode,setMode]=useState<'custom'|'pack'>('custom'),[loaders,setLoaders]=useState<string[]>([]),[loaderVersion,setLoaderVersion]=useState(''),[loading,setLoading]=useState(false),[error,setError]=useState(''),[mods,setMods]=useState<Pick[]>([]),[pack,setPack]=useState<Pick|null>(null);
  useEffect(()=>{if(!options.ports.includes(Number(port)))setPort(String(options.ports[0]||''));},[options.ports.join(','),port]);
  useEffect(()=>{setMods([]);setPack(null);setLoaderVersion('');setLoaders([]);setError('');if(loader==='vanilla'||mode==='pack'||!game){setLoading(false);return;}let live=true;setLoading(true);request<string[]>('/loaders'+query({version:game,loader})).then(x=>{if(live){setLoaders(x);setLoaderVersion(x[0]||'');}}).catch(e=>{if(live)setError(textError(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[loader,game,mode]);
  const canCreate=!!name.trim()&&!!game&&!!port&&eula&&!pending&&!loading&&(loader==='vanilla'||(mode==='pack'?!!pack:!!loaderVersion));
  return <form className="mc-create" onSubmit={async e=>{e.preventDefault();if(!canCreate)return;await onCreate({name:name.trim(),version:game,loader,loader_version:loader!=='vanilla'&&mode==='custom'?loaderVersion:null,port:Number(port),memory_mb:Number(memory),mods:loader!=='vanilla'&&mode==='custom'?mods.map(ref):[],pack:loader!=='vanilla'&&mode==='pack'&&pack?ref(pack):null,accept_eula:eula,white_list:whiteList});}}>
    <h3>Новий Minecraft-сервер</h3>
    <label>Назва<input maxLength={64} required value={name} onChange={e=>setName(e.target.value)} placeholder="Survival"/></label>
    <label className="check"><input type="checkbox" checked={support} onChange={e=>{setSupport(e.target.checked);setLoader(e.target.checked?'fabric':'vanilla');setMode('custom');setMods([]);setPack(null);}}/>Підтримка модів</label>
    {support&&<><label>Тип сервера<select value={loader} onChange={e=>setLoader(e.target.value as Loader)}><option value="fabric">Fabric</option><option value="forge">Forge</option></select></label><label>Режим<select value={mode} onChange={e=>setMode(e.target.value as 'custom'|'pack')}><option value="custom">Власна збірка</option><option value="pack">Готовий Modpack</option></select></label></>}
    <label>Версія Minecraft<select value={game} onChange={e=>setGame(e.target.value)} required><option value="">Оберіть версію</option>{options.versions.map(v=><option key={v}>{v}</option>)}</select></label>
    {support&&mode==='custom'&&<label>Версія {loaderNames[loader]}<select value={loaderVersion} onChange={e=>setLoaderVersion(e.target.value)} required><option value="">{loading?'Завантаження…':'Оберіть версію'}</option>{loaders.map(v=><option key={v}>{v}</option>)}</select></label>}
    {error&&<p role="alert" className="error">{error}</p>}
    {support&&mode==='custom'&&!loading&&!loaders.length&&<p className="notice">Для обраної версії немає підтримуваних версій завантажувача.</p>}
    {support&&game&&(mode==='pack'||loaderVersion)&&<Catalog key={`${game}/${loader}/${mode}`} game={game} loader={loader} kind={mode==='pack'?'modpack':'mod'} curseforge={options.curseforge} onPick={p=>mode==='pack'?setPack(p):setMods(old=>[...old.filter(x=>x.provider!==p.provider||x.project_id!==p.project_id),p])}/>}
    {mode==='custom'&&mods.length>0&&<div className="mc-modlist"><strong>Обрані моди ({mods.length})</strong>{mods.map(m=><div key={`${m.provider}/${m.project_id}`} className="mc-line"><span>{m.name} · {m.versionName}</span><button type="button" className="secondary" onClick={()=>setMods(old=>old.filter(x=>x!==m))}>Прибрати</button></div>)}</div>}
    {mode==='pack'&&pack&&<div className="mc-line"><span>{pack.name} · {pack.versionName}</span><button type="button" className="secondary" onClick={()=>setPack(null)}>Прибрати</button></div>}
    <label>Доступний TCP-порт<select value={port} onChange={e=>setPort(e.target.value)} required><option value="">Немає доступних портів</option>{options.ports.map(p=><option key={p}>{p}</option>)}</select></label>
    <label>Максимум Java heap<select value={memory} onChange={e=>setMemory(e.target.value)}><option value="1024">1 GB</option><option value="2048">2 GB</option><option value="3072">3 GB</option><option value="4096">4 GB</option></select></label>
    <p className="notice">Потрібна Java встановиться автоматично, якщо пакет доступний в Ubuntu. Моди — сторонній код; обирайте перевірених авторів.</p>
    <label className="check"><input type="checkbox" checked={whiteList} onChange={e=>setWhiteList(e.target.checked)}/>Увімкнути whitelist (після запуску додайте гравців у налаштуваннях)</label>
    <label className="check"><input type="checkbox" checked={eula} onChange={e=>setEula(e.target.checked)}/>Приймаю <a href="https://www.minecraft.net/eula" target="_blank" rel="noreferrer">Minecraft EULA</a></label>
    <button disabled={!canCreate}>{pending?'Створення…':'Створити та запустити'}</button>
  </form>;
}

export default function MinecraftManager({enabled}:{enabled:boolean}){
  const [rows,setRows]=useState<Instance[]>([]),[selected,setSelected]=useState<string|null>(null),[creating,setCreating]=useState(false),[options,setOptions]=useState<Options|null>(null),[pending,setPending]=useState(false),[error,setError]=useState('');
  const generation=useRef(0),optionsGeneration=useRef(0),mounted=useRef(false);
  async function refresh(){const n=++generation.current;try{const data=await request<Instance[]>('');if(mounted.current&&n===generation.current){setRows(data);setSelected(old=>data.some(x=>x.id===old)?old:data[0]?.id||null);}}catch(e){if(mounted.current&&n===generation.current)setError(textError(e));}}
  async function refreshOptions(){const n=++optionsGeneration.current;try{const data=await request<Options>('/options');if(mounted.current&&n===optionsGeneration.current)setOptions(data);}catch(e){if(mounted.current&&n===optionsGeneration.current)setError(textError(e));}}
  useEffect(()=>{mounted.current=true;void refresh();const t=setInterval(refresh,3000);return()=>{mounted.current=false;generation.current++;optionsGeneration.current++;clearInterval(t);};},[]);
  useEffect(()=>{if(creating&&enabled)void refreshOptions();},[creating,enabled,rows.map(r=>`${r.id}:${r.spec.port}`).join(',')]);
  const current=rows.find(x=>x.id===selected);
  async function create(s:Spec){setPending(true);setError('');try{const r=await request<{id:string}>('',s);await refresh();setSelected(r.id);setCreating(false);return true;}catch(e){setError(textError(e));await refreshOptions();return false;}finally{setPending(false);}}
  async function action(row:Instance,verb:'start'|'stop'|'delete'){
    let body:unknown={};if(verb==='delete'){const name=window.prompt(`Видалити сервер «${row.spec.name}» разом зі світом, модами та конфігураціями? Введіть точну назву для підтвердження.`);if(name===null)return;if(name!==row.spec.name){setError('Назва не збігається');return;}body={name};}
    setPending(true);setError('');try{await request(`/${encodeURIComponent(row.id)}/${verb}`,body);await refresh();}catch(e){setError(textError(e));}finally{setPending(false);}
  }
  return <section className="panel mc-manager"><div className="mc-line"><div><h2>Minecraft-сервери</h2><p>{rows.filter(x=>x.active).length} активних / {rows.length} створених</p></div><button type="button" disabled={!enabled||pending} onClick={()=>{setCreating(true);setOptions(null);if(creating)void refreshOptions();}}>+ Створити сервер</button></div>
    {!enabled&&<p className="notice">Шаблон Minecraft вимкнено в Engine. Зупинка та видалення наявних серверів залишаються доступними.</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="mc-server-list">{rows.map(r=><button type="button" key={r.id} className={'tile '+(r.id===selected&&!creating?'selected':'')} onClick={()=>{setSelected(r.id);setCreating(false);}}><span className={'dot '+(r.active?'on':'')}/><strong>{r.spec.name}</strong><small>{loaderNames[r.spec.loader]} · {r.spec.version} · :{r.spec.port}</small><small>{r.busy?'Виконується':r.active?'Активний':r.status==='failed'?'Помилка':'Зупинений'}</small></button>)}</div>
    {creating&&enabled?<><button type="button" className="secondary" onClick={()=>setCreating(false)}>Скасувати</button>{options?<><p>Доступно {options.ports.length} портів · Ліміт {options.limit} нових серверів</p><CreateForm options={options} onCreate={create} pending={pending}/></>:<><p>Завантаження параметрів…</p><button className="secondary" type="button" onClick={refreshOptions}>Оновити параметри</button></>}</>:current?<div className="mc-details"><h3>{current.spec.name}</h3><p>{loaderNames[current.spec.loader]} {current.loader_version||current.spec.loader_version||''} · Minecraft {current.spec.version} · TCP {current.spec.port}</p><p>Java {current.java_major||'—'} · Heap {current.spec.memory_mb} MB</p><p><code>/var/lib/adaptive-workloads/{current.slot}/data/</code></p>
      <div className="actions"><button disabled={!enabled||pending||current.busy||current.active} onClick={()=>action(current,'start')}>{current.ready?'Запустити':'Повторити розгортання'}</button><button className="secondary" disabled={pending||current.busy||!current.active} onClick={()=>action(current,'stop')}>Зупинити</button><button className="mc-delete" disabled={pending||current.busy} onClick={()=>action(current,'delete')}>Видалити</button></div>
      <MinecraftAdmin key={current.id} row={current} request={request}>
      {current.firewall&&<p>Firewall: {({added:'Правило створено',existing:'Правило вже існує',external:'Зовнішнє правило (не видаляється AdaptiveDeploy)',disabled:'Автоматичне керування вимкнено',removed:'Видалено',absent:'Правила немає'} as Record<string,string>)[current.firewall]||current.firewall}</p>}
      <h3>Встановлені моди ({current.mods_installed.length})</h3>{current.mods_installed.length?<div className="mc-modlist">{current.mods_installed.map(m=><div key={m}>{m}</div>)}</div>:<p>Моди не знайдено.</p>}
      <h3>Остання операція</h3><p>{statuses[current.status]||current.status}{current.duration_seconds!==undefined?` · ${current.duration_seconds} с`:''}</p>{current.steps.map((s,i)=><div className="step" key={i}><span>{s.name}</span><span>{statuses[s.status]||s.status}</span></div>)}{current.error&&<p role="alert" className="error">{current.error}</p>}
      </MinecraftAdmin>
    </div>:<p>Створіть перший Minecraft-сервер.</p>}
  </section>;
}
