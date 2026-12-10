import React,{useEffect,useRef,useState} from 'react';
import MinecraftAdmin from './MinecraftAdmin';

type Loader='vanilla'|'fabric'|'forge'|'neoforge';
type Provider='modrinth'|'curseforge';
type Ref={provider:Provider;project_id:string;version_id:string};
type Option={id:string;name:string};
type Spec={name:string;version:string;loader:Loader;loader_version:string|null;port:number;memory_mb:number;mods:Ref[];pack:Ref|null;accept_eula:boolean;white_list?:boolean;custom_upload?:boolean};
export type Instance={id:string;slot:string;spec:Spec;ready:boolean;active:boolean;busy:boolean;status:string;action?:string;error?:string;java_major?:number;loader_version?:string;mods_installed:string[];steps:{name:string;status:string}[];duration_seconds?:number;firewall?:string;compatibility_warnings?:string[]};
type Options={versions:string[];ports:number[];curseforge:boolean;limit:number;max_heap_mb?:number};
const base='/minecraft/instances';
const statuses:Record<string,string>={queued:'У черзі',running:'Виконується',succeeded:'Успішно',failed:'Помилка',interrupted:'Перервано',executed:'Виконано',skipped:'Пропущено',verified:'Перевірено'};
const loaderNames={vanilla:'Vanilla',fabric:'Fabric',forge:'Forge',neoforge:'NeoForge'};
function textError(e:unknown){return e instanceof Error?e.message:'Помилка запиту';}
async function request<T>(path:string,body?:unknown):Promise<T>{
  const r=await fetch('/api'+base+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!r.ok){const data=await r.json().catch(()=>({}));throw Error(typeof data.detail==='string'?data.detail:`HTTP ${r.status}`);}
  return r.json() as Promise<T>;
}
function query(params:Record<string,string>){return '?'+new URLSearchParams(params).toString();}
type PackLoader=Exclude<Loader,'vanilla'>;
type PackRelease={id:string;name:string;compatibility:{loader:PackLoader;game:string}[];channel:string};
type PackPage={releases:PackRelease[];next_index:number|null};
type PackSelection={project:Option;provider:Provider;loader:PackLoader;game:string;release:PackRelease};

function PackCatalog({options,onPick,pending}:{options:Options;onPick:(p:PackSelection|null)=>void;pending:boolean}){
  const [provider,setProvider]=useState<Provider>('modrinth');
  const [q,setQ]=useState(''),[results,setResults]=useState<Option[]>([]),[project,setProject]=useState<Option|null>(null);
  const [releases,setReleases]=useState<PackRelease[]>([]),[next,setNext]=useState<number|null>(null);
  const [loader,setLoader]=useState<PackLoader|''>(''),[game,setGame]=useState(''),[releaseId,setReleaseId]=useState('');
  const [loading,setLoading]=useState(false),[searched,setSearched]=useState(false),[error,setError]=useState('');
  const seq=useRef(0);
  useEffect(()=>()=>{seq.current++;},[]);
  function clearSelection(){onPick(null);setProject(null);setReleases([]);setNext(null);setLoader('');setGame('');setReleaseId('');}
  function reset(){seq.current++;clearSelection();setResults([]);setLoading(false);setSearched(false);setError('');}
  async function search(){
    const n=++seq.current;clearSelection();setResults([]);setSearched(false);setError('');setLoading(true);
    try{const rows=await request<Option[]>('/pack-search'+query({provider,q:q.trim()}));if(n===seq.current){setResults(rows);setSearched(true);}}
    catch(e){if(n===seq.current)setError(textError(e));}finally{if(n===seq.current)setLoading(false);}
  }
  async function page(p:Option,index:number){
    const n=++seq.current;setLoading(true);setError('');onPick(null);setReleaseId('');
    if(index===0){setProject(p);setReleases([]);setNext(null);setLoader('');setGame('');}
    try{
      const x=await request<PackPage>('/pack-versions'+query({provider,project:p.id,index:String(index)}));
      if(n===seq.current){setReleases(old=>index===0?x.releases:[...new Map([...old,...x.releases].map(r=>[r.id,r])).values()]);setNext(x.next_index);}
    }catch(e){if(n===seq.current)setError(textError(e));}finally{if(n===seq.current)setLoading(false);}
  }
  const usable=releases.filter(r=>r.compatibility.some(c=>options.versions.includes(c.game)));
  const loaders=(['forge','fabric','neoforge'] as const).filter(l=>usable.some(r=>r.compatibility.some(c=>c.loader===l&&options.versions.includes(c.game))));
  const games=options.versions.filter(g=>usable.some(r=>r.compatibility.some(c=>c.loader===loader&&c.game===g)));
  const files=usable.filter(r=>r.compatibility.some(c=>c.loader===loader&&c.game===game));
  function chooseFile(id:string){setReleaseId(id);const r=files.find(v=>v.id===id);onPick(r&&project&&loader&&game?{project,provider,loader,game,release:r}:null);}
  return <div className="mc-catalog"><h3>Готові збірки</h3>
    <label>Платформа<select disabled={pending} value={provider} onChange={e=>{reset();setProvider(e.target.value as Provider);}}><option value="modrinth">Modrinth</option><option value="curseforge" disabled={!options.curseforge}>CurseForge{!options.curseforge?' (потрібен API-ключ)':''}</option></select></label>
    <label>Назва збірки<input disabled={pending} value={q} maxLength={100} onChange={e=>{reset();setQ(e.target.value);}} placeholder="All the Mods 10, Better MC…" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!loading&&!pending)void search();}}}/></label>
    <button type="button" className="secondary" disabled={loading||pending} onClick={search}>{loading&&!project?'Завантаження…':'Знайти збірку'}</button>
    {error&&<p role="alert" className="error">{error}</p>}
    {searched&&!results.length&&<p>Збірок не знайдено.</p>}
    <div className="mc-results">{results.map(p=><button type="button" disabled={pending} key={p.id} className={'secondary '+(project?.id===p.id?'mc-selected':'')} onClick={()=>page(p,0)}>{p.name}</button>)}</div>
    {project&&<>
      <h3>{project.name}</h3>
      {loading&&<p>Завантаження доступних версій…</p>}
      {!loading&&!usable.length&&<p className="notice">На цій сторінці немає серверних файлів для підтримуваних версій Minecraft і завантажувачів.</p>}
      {next!==null&&<button type="button" className="secondary" disabled={loading||pending} onClick={()=>page(project,next)}>Завантажити більше версій</button>}
      {error&&next===null&&<button type="button" className="secondary" disabled={loading||pending} onClick={()=>page(project,0)}>Повторити завантаження версій</button>}
      {loaders.length>0&&<label>Завантажувач модів<select value={loader} required disabled={loading||pending} onChange={e=>{onPick(null);setLoader(e.target.value as PackLoader|'');setGame('');setReleaseId('');}}><option value="">Оберіть завантажувач</option>{loaders.map(l=><option key={l} value={l}>{loaderNames[l]}</option>)}</select></label>}
      {loader&&<label>Версія Minecraft<select value={game} required disabled={loading||pending} onChange={e=>{onPick(null);setGame(e.target.value);setReleaseId('');}}><option value="">Оберіть версію гри</option>{games.map(g=><option key={g} value={g}>{g}</option>)}</select></label>}
      {game&&<label>Версія збірки<select value={releaseId} required disabled={loading||pending} onChange={e=>chooseFile(e.target.value)}><option value="">Оберіть реліз збірки</option>{files.map(r=><option key={r.id} value={r.id}>{r.name}{r.channel&&r.channel!=='release'?` (${r.channel})`:''}</option>)}</select></label>}
      <p className="notice">Точна версія завантажувача визначається з маніфесту збірки. Сумісність окремих файлів та контрольні суми перевіряються під час встановлення.</p>
      {provider==='curseforge'&&<p>Показуються доступні файли з опублікованим серверним пакетом.</p>}
    </>}
  </div>;
}

type UploadProgress=(text:string)=>void;
function uploadCustom(spec:Spec,files:File[],progress:UploadProgress):Promise<{id:string}>{
  return new Promise((resolve,reject)=>{
    const body=new FormData();body.append('spec',JSON.stringify(spec));for(const file of files)body.append('files',file,file.name);
    const xhr=new XMLHttpRequest();xhr.open('POST','/api'+base+'/custom');xhr.responseType='json';xhr.timeout=900000;
    xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(`Завантаження: ${Math.round(e.loaded/e.total*100)}%`);};
    xhr.upload.onload=()=>progress('Підготовка завдання розгортання…');
    xhr.onload=()=>{if(xhr.status>=200&&xhr.status<300&&typeof xhr.response?.id==='string')resolve(xhr.response);else reject(Error(typeof xhr.response?.detail==='string'?xhr.response.detail:xhr.status===413?'Перевищено ліміт завантаження.':`Помилка завантаження (HTTP ${xhr.status})`));};
    xhr.onerror=()=>reject(Error('Не вдалося завантажити моди: перевірте з’єднання.'));
    xhr.ontimeout=()=>reject(Error('Перевищено час очікування. Перевірте список серверів перед повторною спробою.'));
    xhr.onabort=()=>reject(Error('Завантаження перервано.'));
    progress('Підготовка завантаження…');xhr.send(body);
  });
}
const MIB=1024*1024;
function CustomFiles({files,onChange,pending}:{files:File[];onChange:(files:File[])=>void;pending:boolean}){
  const [error,setError]=useState('');
  function add(incoming:File[]){
    if(pending)return;
    const combined=[...files];const names=new Set(files.map(f=>f.name.toLowerCase()));
    for(const f of incoming){
      if(!/^[A-Za-z0-9_+][A-Za-z0-9_.+()\[\] ,@!\-]{0,199}\.jar$/i.test(f.name)||f.name.includes('..')||!f.size||f.size>128*MIB){setError(`${f.name}: потрібен непорожній JAR до 128 МіБ із коректною назвою.`);return;}
      if(names.has(f.name.toLowerCase())){setError(`Повторювана назва: ${f.name}. Приберіть попередній файл.`);return;}
      names.add(f.name.toLowerCase());combined.push(f);
    }
    if(combined.length>500||combined.reduce((sum,f)=>sum+f.size,0)>512*MIB){setError('Максимум 500 JAR-файлів, сумарно до 512 МіБ.');return;}
    setError('');onChange(combined);
  }
  return <section className="mc-catalog"><h3>Власна збірка</h3>
    <div className="mc-upload-zone" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(Array.from(e.dataTransfer.files));}}>
      <label>Перетягніть або оберіть JAR-файли<input type="file" multiple accept=".jar,application/java-archive" disabled={pending} onChange={e=>{add(Array.from(e.currentTarget.files||[]));e.currentTarget.value='';}}/></label>
      <small>До 500 файлів · 128 МіБ на файл · 512 МіБ загалом</small>
    </div>
    {error&&<p role="alert" className="error">{error}</p>}
    <p>Обрано {files.length} · {(files.reduce((sum,f)=>sum+f.size,0)/MIB).toFixed(1)} МіБ</p>
    {!!files.length&&<><details className="mc-mods-details"><summary>Обрані моди ({files.length})</summary><div className="mc-modlist">{files.map(f=><div key={f.name} className="mc-line"><span>{f.name} · {(f.size/MIB).toFixed(1)} МіБ</span><button type="button" className="secondary" disabled={pending} onClick={()=>{setError('');onChange(files.filter(x=>x!==f));}}>Прибрати</button></div>)}</div></details><button type="button" className="secondary" disabled={pending} onClick={()=>{setError('');onChange([]);}}>Очистити список</button></>}
    <p className="notice">Після завантаження Engine перевірить структуру JAR та ClamAV. Невідповідності метаданих показуються як попередження; остаточну сумісність визначає завантажувач під час запуску. Деякі моди можуть не завантажитися. Використовуйте лише довірені моди з усіма потрібними залежностями.</p>
  </section>;
}
function CreateForm({options,onCreate,pending,submitError}:{options:Options;onCreate:(s:Spec,files?:File[],progress?:UploadProgress)=>Promise<boolean>;pending:boolean;submitError:string}){
  const [name,setName]=useState(''),[support,setSupport]=useState(false),[game,setGame]=useState(options.versions[0]||''),[port,setPort]=useState(String(options.ports[0]||'')),[memory,setMemory]=useState('2048'),[eula,setEula]=useState(false),[whiteList,setWhiteList]=useState(true),[pack,setPack]=useState<PackSelection|null>(null);
  const [mode,setMode]=useState<'pack'|'custom'>('pack'),[files,setFiles]=useState<File[]>([]),[customLoader,setCustomLoader]=useState<PackLoader>('fabric'),[loaderVersion,setLoaderVersion]=useState(''),[loaderVersions,setLoaderVersions]=useState<string[]>([]),[loaderError,setLoaderError]=useState(''),[loading,setLoading]=useState(false),[progress,setProgress]=useState('');
  const custom=support&&mode==='custom';
  useEffect(()=>{if(!options.ports.includes(Number(port)))setPort(String(options.ports[0]||''));},[options.ports.join(','),port]);
  useEffect(()=>{
    setLoaderVersion('');setLoaderVersions([]);setLoaderError('');
    if(!custom||!game){setLoading(false);return;}
    let live=true;setLoading(true);
    request<string[]>('/loaders'+query({loader:customLoader,version:game})).then(x=>{if(live){setLoaderVersions(x);setLoaderVersion(x[0]||'');}}).catch(e=>{if(live)setLoaderError(textError(e));}).finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[custom,game,customLoader]);
  const maxHeap=options.max_heap_mb??4096;
  const heaps=[...new Set([1024,2048,3072,4096,6144,8192,10240,12288,16384,maxHeap])].filter(m=>m<=maxHeap).sort((a,b)=>a-b);
  useEffect(()=>{if(!heaps.includes(Number(memory)))setMemory(String(heaps[0]||1024));},[maxHeap,memory]);
  const canCreate=Number(memory)<=maxHeap&&!!name.trim()&&!!port&&options.ports.includes(Number(port))&&eula&&!pending&&(custom?files.length>0&&options.versions.includes(game)&&!loading&&loaderVersions.includes(loaderVersion):support?!!pack&&options.versions.includes(pack.game):options.versions.includes(game));
  return <form className="mc-create" onSubmit={async e=>{e.preventDefault();if(!canCreate)return;try{await onCreate({name:name.trim(),version:support&&!custom&&pack?pack.game:game,loader:custom?customLoader:support&&pack?pack.loader:'vanilla',loader_version:custom?loaderVersion:null,port:Number(port),memory_mb:Number(memory),mods:[],pack:support&&!custom&&pack?{provider:pack.provider,project_id:pack.project.id,version_id:pack.release.id}:null,accept_eula:eula,white_list:whiteList,custom_upload:custom},custom?files:undefined,setProgress);}finally{setProgress('');}}}>
    <h3>Новий Minecraft-сервер</h3>
    <label className="check"><input type="checkbox" disabled={pending} checked={support} onChange={e=>{setSupport(e.target.checked);setPack(null);setMode('pack');setFiles([]);}}/>Підтримка модів</label>
    {support?<>
      <label>Режим<select value={mode} disabled={pending} onChange={e=>{setMode(e.target.value as 'pack'|'custom');setPack(null);setFiles([]);}}><option value="pack">Готова збірка (Modpack)</option><option value="custom">Власна збірка (JAR-файли)</option></select></label>
      {custom?<><CustomFiles files={files} onChange={setFiles} pending={pending}/><label>Завантажувач модів<select value={customLoader} disabled={pending} onChange={e=>{setLoaderVersion('');setLoaderVersions([]);setCustomLoader(e.target.value as PackLoader);}}><option value="fabric">Fabric</option><option value="forge">Forge</option><option value="neoforge">NeoForge</option></select></label>
      <label>Версія Minecraft<select value={game} disabled={pending} onChange={e=>{setLoaderVersion('');setLoaderVersions([]);setGame(e.target.value);}} required><option value="">Оберіть версію</option>{options.versions.map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Версія {loaderNames[customLoader]}<select value={loaderVersion} disabled={pending||loading} onChange={e=>setLoaderVersion(e.target.value)} required><option value="">{loading?'Завантаження…':'Оберіть версію'}</option>{loaderVersions.map(v=><option key={v}>{v}</option>)}</select></label>
      {loaderError&&<p className="error" role="alert">{loaderError}</p>}{!loading&&!loaderError&&!loaderVersions.length&&<p className="notice">Немає доступних версій цього завантажувача для вибраної гри.</p>}</>:<><PackCatalog options={options} onPick={setPack} pending={pending}/>{pack&&<p>{pack.project.name} · {loaderNames[pack.loader]} · Minecraft {pack.game} · {pack.release.name}</p>}</>}
    </>:<label>Версія Minecraft<select value={game} disabled={pending} onChange={e=>setGame(e.target.value)} required><option value="">Оберіть версію</option>{options.versions.map(v=><option key={v}>{v}</option>)}</select></label>}
    <label>Назва<input maxLength={64} required value={name} disabled={pending} onChange={e=>setName(e.target.value)} placeholder="Survival"/></label>
    <label>Доступний TCP-порт<select value={port} disabled={pending} onChange={e=>setPort(e.target.value)} required><option value="">Немає доступних портів</option>{options.ports.map(p=><option key={p}>{p}</option>)}</select></label>
    <label>Максимум Java heap<select value={memory} disabled={pending} onChange={e=>setMemory(e.target.value)}>{heaps.map(m=><option key={m} value={m}>{m/1024} GB</option>)}</select></label>
    {support&&<p className="notice">Великі збірки можуть потребувати більше за поточний ліміт {maxHeap/1024} GB Java heap.</p>}
    <p className="notice">Потрібна Java встановиться автоматично, якщо пакет доступний в Ubuntu. Моди — сторонній код; обирайте перевірених авторів.</p>
    <label className="check"><input type="checkbox" checked={whiteList} disabled={pending} onChange={e=>setWhiteList(e.target.checked)}/>Увімкнути whitelist (після запуску додайте гравців у налаштуваннях)</label>
    <label className="check"><input type="checkbox" checked={eula} disabled={pending} onChange={e=>setEula(e.target.checked)}/>Приймаю <a href="https://www.minecraft.net/eula" target="_blank" rel="noreferrer">Minecraft EULA</a></label>
    {progress&&<p role="status">{progress}</p>}
    {submitError&&<p className="error" role="alert">{submitError}</p>}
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
  async function create(s:Spec,files?:File[],progress?:UploadProgress){setPending(true);setError('');try{const r=files?await uploadCustom(s,files,progress||(()=>{})):await request<{id:string}>('',s);await refresh();setSelected(r.id);setCreating(false);return true;}catch(e){setError(textError(e));await refreshOptions();return false;}finally{setPending(false);}}
  async function action(row:Instance,verb:'start'|'stop'|'delete'){
    let body:unknown={};if(verb==='delete'){const name=window.prompt(`Видалити сервер «${row.spec.name}» разом зі світом, модами та конфігураціями? Введіть точну назву для підтвердження.`);if(name===null)return;if(name!==row.spec.name){setError('Назва не збігається');return;}body={name};}
    setPending(true);setError('');try{await request(`/${encodeURIComponent(row.id)}/${verb}`,body);await refresh();}catch(e){setError(textError(e));}finally{setPending(false);}
  }
  return <section className="panel mc-manager"><div className="mc-line"><div><h2>Minecraft-сервери</h2><p>{rows.filter(x=>x.active).length} активних / {rows.length} створених</p></div><button type="button" disabled={!enabled||pending} onClick={()=>{setCreating(true);setOptions(null);if(creating)void refreshOptions();}}>+ Створити сервер</button></div>
    {!enabled&&<p className="notice">Шаблон Minecraft вимкнено в Engine. Зупинка та видалення наявних серверів залишаються доступними.</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="mc-server-list">{rows.map(r=><button type="button" key={r.id} className={'tile '+(r.id===selected&&!creating?'selected':'')} disabled={pending} onClick={()=>{setSelected(r.id);setCreating(false);}}><span className={'dot '+(r.active?'on':'')}/><strong>{r.spec.name}</strong><small>{loaderNames[r.spec.loader]} · {r.spec.version} · :{r.spec.port}</small><small>{r.busy?'Виконується':r.active?'Активний':r.status==='failed'?'Помилка':'Зупинений'}</small></button>)}</div>
    {creating&&enabled?<><button type="button" className="secondary" disabled={pending} onClick={()=>setCreating(false)}>Скасувати</button>{options?<><p>Доступно {options.ports.length} портів · Ліміт {options.limit} нових серверів</p><CreateForm options={options} onCreate={create} pending={pending} submitError={error}/></>:<><p>Завантаження параметрів…</p><button className="secondary" type="button" onClick={refreshOptions}>Оновити параметри</button></>}</>:current?<div className="mc-details"><h3>{current.spec.name}</h3><p>{loaderNames[current.spec.loader]} {current.loader_version||current.spec.loader_version||''} · Minecraft {current.spec.version} · TCP {current.spec.port}</p><p>Java {current.java_major||'—'} · Heap {current.spec.memory_mb} MB</p><p><code>/var/lib/adaptive-workloads/{current.slot}/data/</code></p>
      <div className="actions"><button disabled={!enabled||pending||current.busy||current.active} onClick={()=>action(current,'start')}>{current.ready?'Запустити':'Повторити розгортання'}</button><button className="secondary" disabled={pending||current.busy||!current.active} onClick={()=>action(current,'stop')}>Зупинити</button><button className="mc-delete" disabled={pending||current.busy} onClick={()=>action(current,'delete')}>Видалити</button></div>
      <MinecraftAdmin key={current.id} row={current} request={request}>
      {current.firewall&&<p>Firewall: {({added:'Правило створено',existing:'Правило вже існує',external:'Зовнішнє правило (не видаляється AdaptiveDeploy)',disabled:'Автоматичне керування вимкнено',removed:'Видалено',absent:'Правила немає'} as Record<string,string>)[current.firewall]||current.firewall}</p>}
      <div className="mc-mods-panel">
        <div className="mc-line"><h3>Встановлені моди ({current.mods_installed.length})</h3>{current.ready&&!current.busy&&current.mods_installed.length>0&&<a className="mc-mods-download" href={`/api${base}/${encodeURIComponent(current.id)}/mods.zip`} download>Завантажити моди (.zip)</a>}</div>
        {current.mods_installed.length>0?<details key={current.id} className="mc-mods-details"><summary>Список модів ({current.mods_installed.length})</summary><div className="mc-modlist">{current.mods_installed.map(m=><div key={m}>{m}</div>)}</div></details>:<p>Моди не знайдено.</p>}
      </div>
      {!!current.compatibility_warnings?.length&&<details className="mc-compatibility-warnings" key={current.id}>
        <summary>⚠ Попередження про сумісність ({current.compatibility_warnings.length})</summary>
        <p>Метадані не підтверджують сумісність окремих JAR. Це не результат антивірусної перевірки. Спроба запуску продовжується лише після успішної перевірки безпеки; завантажувач може відхилити або пропустити несумісні моди. Деталі запуску — у вкладці «Консоль».</p>
        <div className="mc-modlist">{current.compatibility_warnings.map((message,index)=><div key={index}>{message}</div>)}</div>
      </details>}
      <h3>Остання операція</h3><p>{statuses[current.status]||current.status}{current.duration_seconds!==undefined?` · ${current.duration_seconds} с`:''}</p>{current.steps.map((s,i)=><div className="step" key={i}><span>{s.name}</span><span>{statuses[s.status]||s.status}</span></div>)}{current.error&&<p role="alert" className="error">{current.error}</p>}
      </MinecraftAdmin>
    </div>:<p>Створіть перший Minecraft-сервер.</p>}
  </section>;
}
