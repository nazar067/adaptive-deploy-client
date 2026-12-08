import React,{useEffect,useRef,useState} from 'react';
import type {Instance} from './MinecraftManager';

type Request = <T>(path:string,body?:unknown)=>Promise<T>;
type LogLine={time:number;message:string};
type FieldSchema={kind:'boolean'|'integer'|'select'|'text';min?:number;max?:number;maxLength?:number;options?:string[]};
type ServerSettings={values:Record<string,string|null>;schema:Record<string,FieldSchema>;whitelist:string[];active:boolean};
const labels:Record<string,string>={'white-list':'Білий список','enforce-whitelist':'Застосовувати білий список при його перезавантаженні','view-distance':'Дистанція прорисовки (чанки)','simulation-distance':'Дистанція симуляції (чанки)','difficulty':'Складність','gamemode':'Режим гри','max-players':'Максимум гравців','motd':'Опис сервера (MOTD)','hardcore':'Hardcore','pvp':'PvP','allow-flight':'Дозволити політ','spawn-protection':'Захист спавну','force-gamemode':'Примусовий режим гри','player-idle-timeout':'Таймаут неактивного гравця (хв)','pause-when-empty-seconds':'Пауза без гравців (с)','level-seed':'Seed світу','level-type':'Тип світу','generate-structures':'Генерація структур','enable-status':'Показувати статус сервера'};
const first=['white-list','enforce-whitelist','difficulty','gamemode','max-players','view-distance','simulation-distance','motd','hardcore','pvp','allow-flight','spawn-protection','force-gamemode','player-idle-timeout','pause-when-empty-seconds'];
const errorText=(e:unknown)=>e instanceof Error?e.message:'Помилка запиту';
const base=(row:Instance)=>`/${encodeURIComponent(row.id)}`;

function Console({row,request}:{row:Instance;request:Request}){
  const [lines,setLines]=useState<LogLine[]>([]),[command,setCommand]=useState(''),[sending,setSending]=useState(false),[error,setError]=useState(''),[logError,setLogError]=useState(''),[follow,setFollow]=useState(true),[notice,setNotice]=useState('');
  const box=useRef<HTMLPreElement>(null);
  useEffect(()=>{
    let live=true;let timer:ReturnType<typeof setTimeout>|undefined;
    async function poll(){
      try{const data=await request<{lines:LogLine[]}>(base(row)+'/logs');if(live){setLines(data.lines);setLogError('');}}
      catch(e){if(live)setLogError(errorText(e));}
      finally{if(live)timer=setTimeout(poll,2000);}
    }
    void poll();return()=>{live=false;if(timer)clearTimeout(timer);};
  },[row.id,request]);
  useEffect(()=>{if(follow&&box.current)box.current.scrollTop=box.current.scrollHeight;},[lines,follow]);
  async function send(){if(!command.trim()||sending||!row.active||row.busy)return;setSending(true);setError('');setNotice('');try{await request(base(row)+'/command',{command});setCommand('');setNotice('Команду передано. Результат з’явиться в журналі.');}catch(e){setError(errorText(e));}finally{setSending(false);}}
  return <section className="mc-admin-section"><div className="mc-line"><h3>Консоль Minecraft</h3><label className="check"><input type="checkbox" checked={follow} onChange={e=>setFollow(e.target.checked)}/>Автопрокрутка</label></div>
    <p>Останні 120 записів build/run journal, оновлення кожні 2 секунди. Команди передаються безпосередньо в Minecraft, не в Linux shell.</p>
    {logError&&<p role="alert" className="error">{logError}</p>}
    <pre ref={box} className="mc-console" tabIndex={0}>{lines.length?lines.map(x=>`${new Date(x.time).toLocaleTimeString()} ${x.message}`).join('\n'):'Записів поки немає.'}</pre>
    <form className="mc-command" onSubmit={e=>{e.preventDefault();void send();}}><input aria-label="Команда Minecraft" placeholder="list, whitelist add PlayerName, say Hello…" maxLength={1023} value={command} onChange={e=>setCommand(e.target.value)} disabled={!row.active||row.busy||sending}/><button disabled={!row.active||row.busy||sending||!command.trim()}>Надіслати</button></form>
    {!row.active&&<p className="notice">Для надсилання команд сервер повинен працювати.</p>}{error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </section>;
}

function Settings({row,request}:{row:Instance;request:Request}){
  const [data,setData]=useState<ServerSettings|null>(null),[draft,setDraft]=useState<Record<string,string>>({}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[pending,setPending]=useState(false),[player,setPlayer]=useState(''),[filter,setFilter]=useState('');
  const mounted=useRef(false),seq=useRef(0);
  async function load(reset=true){const n=++seq.current;try{const result=await request<ServerSettings>(base(row)+'/settings');if(mounted.current&&n===seq.current){setData(result);if(reset)setDraft({});setError('');}}catch(e){if(mounted.current&&n===seq.current)setError(errorText(e));}}
  useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false;seq.current++;};},[row.id,row.ready]);
  const disabled=row.active||row.busy||pending||!row.ready;
  async function save(){setPending(true);setError('');setNotice('');try{await request(base(row)+'/settings',{values:draft});await load();setNotice('Збережено. Параметри буде використано під час наступного запуску.');}catch(e){setError(errorText(e));}finally{setPending(false);}}
  async function whitelist(command:string){setPending(true);setError('');setNotice('');try{await request(base(row)+'/command',{command});setNotice('Команду передано. Перевірте результат у консолі та оновіть список.');setPlayer('');await new Promise(resolve=>setTimeout(resolve,750));if(mounted.current)await load(false);}catch(e){setError(errorText(e));}finally{setPending(false);}}
  function edit(key:string,value:string){setDraft(old=>{const next={...old};if(value===data?.values[key])delete next[key];else next[key]=value;return next;});}
  if(!row.ready)return <p className="notice">Налаштування доступні після успішного розгортання.</p>;
  const keys=data?Object.keys(data.values).filter(k=>data.schema[k]&&data.values[k]!==null).sort((a,b)=>{const ia=first.indexOf(a),ib=first.indexOf(b);return (ia<0?999:ia)-(ib<0?999:ib)||a.localeCompare(b);}):[];
  const visible=(key:string)=>(labels[key]||'').toLowerCase().includes(filter.toLowerCase())||key.toLowerCase().includes(filter.toLowerCase());
  return <section className="mc-admin-section"><div className="mc-line"><h3>Налаштування Minecraft</h3><button className="secondary" disabled={pending} onClick={()=>{if(!Object.keys(draft).length||window.confirm('Відкинути незбережені зміни?'))void load();}}>Оновити</button></div>
    {error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {data&&<><h3>Whitelist</h3><p>Поточний файл whitelist.json. Для додавання та видалення гравців сервер має бути запущений.</p>
    <div className="mc-line"><button className="secondary" disabled={!row.active||row.busy||pending} onClick={()=>whitelist('whitelist on')}>Увімкнути</button><button className="secondary" disabled={!row.active||row.busy||pending} onClick={()=>whitelist('whitelist off')}>Вимкнути</button></div>
    <form className="mc-command" onSubmit={e=>{e.preventDefault();if(/^[A-Za-z0-9_]{1,16}$/.test(player))void whitelist('whitelist add '+player);}}><input aria-label="Ім’я гравця" placeholder="Minecraft username" value={player} maxLength={16} onChange={e=>setPlayer(e.target.value)} disabled={!row.active||row.busy||pending}/><button disabled={!row.active||row.busy||pending||!(/^[A-Za-z0-9_]{1,16}$/.test(player))}>Додати гравця</button></form>
    <div className="mc-modlist">{data.whitelist.length?data.whitelist.map(name=><div className="mc-line" key={name}><span>{name}</span><button className="secondary" disabled={!row.active||row.busy||pending} onClick={()=>whitelist('whitelist remove '+name)}>Прибрати</button></div>):<p>Список порожній.</p>}</div>
    <h3>server.properties</h3><p className="notice">{row.active?'Зупиніть сервер, щоб змінити файл налаштувань. Whitelist можна змінювати в реальному часі кнопками вище.':'Після збереження запустіть сервер. Параметри світу можуть не змінити вже згенеровані чанки.'}</p>
    <label>Пошук параметра<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="view-distance, складність…"/></label>
    <form onSubmit={e=>{e.preventDefault();void save();}}><div className="mc-settings-grid">{keys.filter(visible).map(key=>{const f=data.schema[key],value=draft[key]??data.values[key]??'';return <label key={key}>{labels[key]||key}<small>{key}</small>{f.kind==='boolean'?<select disabled={disabled} value={value} onChange={e=>edit(key,e.target.value)}><option value="true">Так</option><option value="false">Ні</option></select>:f.kind==='select'?<select disabled={disabled} value={value} onChange={e=>edit(key,e.target.value)}>{!f.options?.includes(value)&&<option value={value}>{value}</option>}{f.options?.map(v=><option key={v}>{v}</option>)}</select>:<input disabled={disabled} type={f.kind==='integer'?'number':'text'} min={f.min} max={f.max} maxLength={f.maxLength} value={value} onChange={e=>edit(key,e.target.value)}/>}</label>;})}</div><button disabled={disabled||Object.keys(draft).length===0}>Зберегти зміни ({Object.keys(draft).length})</button></form>
    <details className="mc-readonly"><summary>Захищені та невідомі параметри (лише перегляд)</summary><p>Порт, IP, авторизація, службові інтерфейси, шляхи та невідомі параметри не редагуються через клієнт. Потенційні секрети приховано.</p>{Object.entries(data.values).filter(([k])=>!data.schema[k]&&visible(k)).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=><div className="step" key={k}><code>{k}</code><span>{v===null?'Приховано':v||'—'}</span></div>)}</details>
    </>}
  </section>;
}

export default function MinecraftAdmin({row,request,children}:{row:Instance;request:Request;children:React.ReactNode}){
  const [tab,setTab]=useState<'overview'|'console'|'settings'>('overview');
  return <><nav className="mc-tabs" aria-label="Керування Minecraft">{(['overview','console','settings'] as const).map((t,i)=><button type="button" className={tab===t?'':'secondary'} aria-pressed={tab===t} key={t} onClick={()=>setTab(t)}>{['Огляд','Консоль','Налаштування'][i]}</button>)}</nav>{tab==='overview'?children:tab==='console'?<Console row={row} request={request}/>:<Settings row={row} request={request}/>}</>;
}
