import express from 'express';import helmet from 'helmet';import {rateLimit} from 'express-rate-limit';import http from 'node:http';import {randomBytes} from 'node:crypto';import {chmodSync,unlinkSync} from 'node:fs';import {resolve} from 'node:path';import {pool} from './db.js';import {checkPassword,tokenHash} from './auth.js';
const app=express();const origin=process.env.PUBLIC_ORIGIN||'https://adaptive.bandura.monster';const cookie='__Host-adaptive';const socket='/run/adaptive-web/web.sock';const engine='/run/adaptive-engine/engine.sock';
app.disable('x-powered-by');app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'"],imgSrc:["'self'","data:"],connectSrc:["'self'"],objectSrc:["'none'"],frameAncestors:["'none'"],formAction:["'self'"],baseUri:["'none'"]}}}));
app.use('/api',(_,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
app.use('/api',(req,res,next)=>{if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.get('origin')!==origin){res.status(403).json({detail:'Origin rejected'});return;}next();});
app.use(express.json({limit:'32kb',strict:true}));
const options={httpOnly:true,secure:true,sameSite:'strict' as const,path:'/'};
function session(req:express.Request){const match=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);return match&&/^[a-f0-9]{64}$/.test(match)?match:null;}
const limiter=rateLimit({windowMs:15*60*1000,limit:10,keyGenerator:()=> 'administrator',standardHeaders:'draft-8',legacyHeaders:false,message:{detail:'Too many login attempts; try later'}});
app.post('/api/login',limiter,async(req,res)=>{const {login,password}=req.body||{};if(typeof login!=='string'||typeof password!=='string'||login.length>50||password.length>128){res.status(400).json({detail:'Invalid credentials'});return;}
 const {rows}=await pool.query('SELECT login,password_hash FROM administrator WHERE id=1');const user=rows[0];const valid=await checkPassword(password,user?.password_hash||'00'.repeat(16)+':'+'00'.repeat(64));if(!user||user.login!==login||!valid){res.status(401).json({detail:'Invalid credentials'});return;}
 const token=randomBytes(32).toString('hex');await pool.query('DELETE FROM sessions WHERE expires_at<=now()');const old=session(req);if(old)await pool.query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash(old)]);await pool.query("INSERT INTO sessions(token_hash,expires_at) VALUES($1,now()+interval '8 hours')",[tokenHash(token)]);res.cookie(cookie,token,{...options,maxAge:8*60*60*1000}).json({login});});
app.use('/api',async(req,res,next)=>{const token=session(req);if(!token){res.status(401).json({detail:'Authentication required'});return;}const {rows}=await pool.query('SELECT administrator.login FROM sessions CROSS JOIN administrator WHERE token_hash=$1 AND expires_at>now() AND administrator.id=1',[tokenHash(token)]);if(!rows[0]){res.status(401).json({detail:'Authentication required'});return;}res.locals.login=rows[0].login;next();});
app.get('/api/me',(_,res)=>res.json({login:res.locals.login}));
app.post('/api/logout',async(req,res)=>{const token=session(req);if(token)await pool.query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash(token)]);res.clearCookie(cookie,options).json({ok:true});});
function callEngine(method:string,path:string,body?:unknown):Promise<{status:number,data:unknown}>{return new Promise((ok,fail)=>{const content=body===undefined?undefined:JSON.stringify(body);const request=http.request({socketPath:engine,path,method,headers:content?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(content)}:{}},response=>{const chunks:Buffer[]=[];let size=0;response.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>(path==='/minecraft/instances'?12*1024*1024:512*1024)){response.destroy();fail(Error('Response too large'));}else chunks.push(chunk);});response.on('error',fail);response.on('end',()=>{try{ok({status:response.statusCode||502,data:JSON.parse(Buffer.concat(chunks).toString())});}catch(e){fail(e);}});});request.setTimeout(15000,()=>request.destroy(Error('Engine timeout')));request.on('error',fail);request.end(content);});}
async function proxy(res:express.Response,method:string,path:string,body?:unknown){try{const r=await callEngine(method,path,body);res.status(r.status).json(r.data);}catch{res.status(502).json({detail:'Engine unavailable'});}}

// Exact authenticated routes only. Reconstruct query strings instead of forwarding arbitrary paths.
app.get('/api/minecraft/instances',(_,res)=>proxy(res,'GET','/minecraft/instances'));
app.get('/api/minecraft/instances/:route',(req,res)=>{
 const route=req.params.route;
 if(!['options','loaders','search','versions','pack-search','pack-versions'].includes(route)){res.sendStatus(404);return;}
 const params=new URLSearchParams();
 for(const k of ['version','loader','provider','kind','q','project','index']){const v=req.query[k];if(typeof v==='string'&&v.length<=100)params.set(k,v);}
 return proxy(res,'GET',`/minecraft/instances/${route}?${params.toString()}`);
});
app.post('/api/minecraft/instances',(req,res)=>proxy(res,'POST','/minecraft/instances',req.body));
// Multipart uploads bypass the JSON proxy and are streamed to Engine.
app.post('/api/minecraft/instances/custom',(req,res)=>{
 const type=req.get('content-type')||'',length=req.get('content-length')||'';
 if(!/^multipart\/form-data(?:;|$)/i.test(type)){res.status(415).json({detail:'Expected multipart/form-data'});return;}
 if(!/^\d{1,10}$/.test(length)){res.status(411).json({detail:'Content-Length required'});return;}
 if(Number(length)<=0||Number(length)>513*1024*1024){res.status(413).json({detail:'Ліміт завантаження: 512 МіБ модів.'});return;}
 const upstream=http.request({socketPath:engine,path:'/minecraft/instances/custom',method:'POST',headers:{'Content-Type':type,'Content-Length':length}},response=>{
  const chunks:Buffer[]=[];let size=0;
  response.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>32768){response.destroy();if(!res.headersSent&&!res.destroyed)res.status(502).json({detail:'Invalid upload response'});}else chunks.push(chunk);});
  response.on('end',()=>{if(res.headersSent||res.destroyed)return;try{res.status(response.statusCode||502).json(JSON.parse(Buffer.concat(chunks).toString()));}catch{res.status(502).json({detail:'Invalid upload response'});}});
  response.on('error',()=>{if(!res.headersSent&&!res.destroyed)res.status(502).json({detail:'Upload interrupted'});});
 });
 upstream.setTimeout(600000,()=>upstream.destroy(Error('Engine upload timeout')));
 upstream.on('error',()=>{if(!res.headersSent&&!res.destroyed)res.status(502).json({detail:'Engine upload unavailable'});});
 req.on('aborted',()=>upstream.destroy());req.on('error',()=>upstream.destroy());res.on('close',()=>upstream.destroy());
 req.pipe(upstream);
});

// Stream binary ZIPs separately from the bounded JSON proxy. Never buffer the whole archive.
app.get('/api/minecraft/instances/:id/mods.zip',(req,res)=>{
 const id=req.params.id;
 if(!/^[a-f0-9]{32}$/.test(id)){res.sendStatus(404);return;}
 const upstream=http.request({socketPath:engine,path:`/minecraft/instances/${id}/mods.zip`,method:'GET'},response=>{
  const status=response.statusCode||502;
  if(status!==200){
   const chunks:Buffer[]=[];let size=0;
   response.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>32768){response.destroy();if(!res.headersSent)res.status(502).json({detail:'Invalid archive response'});}else chunks.push(chunk);});
   response.on('end',()=>{if(res.headersSent||res.destroyed)return;let detail='Mods download unavailable';try{const body=JSON.parse(Buffer.concat(chunks).toString());if(typeof body.detail==='string')detail=body.detail;}catch{}res.status(status).json({detail});});
  }else if(response.headers['content-type']?.split(';')[0]==='application/zip'){
   res.status(200).set({'Content-Type':'application/zip','Content-Disposition':`attachment; filename="minecraft-${id.slice(0,8)}-mods.zip"`,'X-Accel-Buffering':'no','Cache-Control':'no-store'});
   res.flushHeaders();response.pipe(res);
  }else{response.destroy();res.status(502).json({detail:'Invalid archive response'});}
  response.on('error',()=>{if(res.destroyed)return;if(res.headersSent)res.destroy();else res.status(502).json({detail:'Mods download interrupted'});});
  res.on('close',()=>response.destroy());
 });
 upstream.setTimeout(30000,()=>upstream.destroy(Error('Engine timeout')));
 upstream.on('error',()=>{if(res.destroyed)return;if(res.headersSent)res.destroy();else res.status(502).json({detail:'Engine unavailable'});});
 res.on('close',()=>upstream.destroy());
 upstream.end();
});
app.get('/api/minecraft/instances/:id/:view',(req,res)=>{
 const {id,view}=req.params;
 if(!/^[a-f0-9]{32}$/.test(id)||!['logs','settings'].includes(view)){res.sendStatus(404);return;}
 return proxy(res,'GET',`/minecraft/instances/${id}/${view}`);
});
app.post('/api/minecraft/instances/:id/:action',(req,res)=>{
 const {id,action}=req.params;
 if(!/^[a-f0-9]{32}$/.test(id)||!['start','stop','delete','command','settings'].includes(action)){res.sendStatus(404);return;}
 return proxy(res,'POST',`/minecraft/instances/${id}/${action}`,req.body);
});

app.get('/api/services',(_,res)=>proxy(res,'GET','/services'));app.get('/api/jobs',(_,res)=>proxy(res,'GET','/jobs'));app.post('/api/deploy',(req,res)=>{if(!['telegram','website'].includes(req.body?.slot)){res.sendStatus(404);return;}return proxy(res,'POST','/deploy',req.body);});
app.post('/api/services/:slot/:action',(req,res)=>{const {slot,action}=req.params;if(!['telegram','website'].includes(slot)||!['start','stop'].includes(action)){res.sendStatus(404);return;}return proxy(res,'POST',`/services/${slot}/${action}`);});
app.use('/api',(_,res)=>res.status(404).json({detail:'Not found'}));app.use(express.static(resolve('dist'),{index:'index.html',dotfiles:'deny'}));
app.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{void err;res.status(500).json({detail:'Request failed'});});
process.umask(0o007);try{unlinkSync(socket);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
app.listen(socket,()=>{chmodSync(socket,0o660);console.log('Adaptive client ready');});
