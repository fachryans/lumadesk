import http from 'node:http';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, 'public');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
const dbFile = path.join(dataDir, 'db.json');
const password=process.env.TECH_PASSWORD||'';
const username=process.env.TECH_USERNAME||'admin';
if((process.env.NODE_ENV==='production'||(process.env.HOST && !['127.0.0.1','localhost','::1'].includes(process.env.HOST)))&&!password)
  throw Error('Set TECH_PASSWORD before exposing the server outside localhost.');
const sessions=new Map(), attempts=new Map();
const digest=s=>createHash('sha256').update(s).digest();
function authenticated(req){
  if(!password)return true;
  const token=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('solis_session='))?.slice(14);
  const until=sessions.get(token);return !!until && until>Date.now();
}
const names = ['Pauh Piaman Pekanbaru','Palace SMG','Rose Garden Resto','Pondok Selera Sunda','Masalah Printer Kasir','Amen Express','Dragon Cafe','Restoran Baso','Dapur Nusantara','Kopi Senja','Warung Solo','Rasa Kita'];
function seed() {
  return {
    tickets: names.map((title, i) => ({
      id: String(7352-i), room: 'demo-'+randomUUID(), title,
      technician: ['RUDI','HERI','ERICK'][i%3], status: ['close','assigned','close','open'][i%4],
      created: new Date(Date.now()-i*86400000).toISOString(),
      updated: new Date(Date.now()-i*86400000+1800000).toISOString(),
      description: 'Contoh laporan kendala sistem kasir.', messages: []
    })),
    events: [], forms: []
  };
}
await mkdir(dataDir, {recursive:true});
let db;
try { db = JSON.parse(await readFile(dbFile, 'utf8')); }
catch (e) { if(e.code !== 'ENOENT') throw e; db = seed(); await writeFile(dbFile, JSON.stringify(db,null,2)); }
let saves = Promise.resolve();
function save() {
  const snapshot = JSON.stringify(db,null,2);
  saves = saves.then(async()=>{ await writeFile(dbFile+'.tmp',snapshot); await rename(dbFile+'.tmp',dbFile); });
  return saves;
}
function json(res, code, value) {
  res.writeHead(code, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
async function body(req) {
  let s='';
  for await (const chunk of req) { s+=chunk; if(s.length>3000000) throw Error('Payload terlalu besar'); }
  return JSON.parse(s || '{}');
}
const clean = (v,n=500) => typeof v === 'string' ? v.trim().slice(0,n) : '';
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.ico':'image/x-icon'};
const server = http.createServer(async (req,res)=>{
  try {
    const url = new URL(req.url,'http://localhost');
    const p = decodeURIComponent(url.pathname);
    if(p.startsWith('/api/')) {
      if(p==='/api/auth' && req.method==='GET') return json(res,200,{authenticated:authenticated(req),required:!!password});
      if(p==='/api/login' && req.method==='POST') {
        const ip=req.socket.remoteAddress, a=attempts.get(ip)||{count:0,until:Date.now()+60000};
        if(a.until<Date.now()){a.count=0;a.until=Date.now()+60000}
        if(a.count>=10)return json(res,429,{error:'Terlalu banyak percobaan. Coba lagi nanti.'});
        const b=await body(req);
        const validUser=timingSafeEqual(digest(String(b.username||'')),digest(username));
        const validPassword=timingSafeEqual(digest(String(b.password||'')),digest(password||'demo123'));
        if(!validUser||!validPassword){a.count++;attempts.set(ip,a);return json(res,401,{error:'Username atau password salah.'})}
        const token=randomUUID();sessions.set(token,Date.now()+8*3600000);attempts.delete(ip);
        res.setHeader('Set-Cookie','solis_session='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'+(req.headers['x-forwarded-proto']==='https'?'; Secure':''));
        return json(res,200,{ok:true});
      }
      if(p==='/api/logout' && req.method==='POST') {
        const token=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('solis_session='))?.slice(14);
        sessions.delete(token);res.setHeader('Set-Cookie','solis_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return json(res,200,{ok:true});
      }
      const publicRoute=(p==='/api/tickets'&&req.method==='POST')||/^\/api\/rooms\/(?:solisbot|lumabot)-[a-f0-9-]+$/.test(p);
      if(!publicRoute&&!authenticated(req))return json(res,401,{error:'Login teknisi diperlukan.'});
      const roomMatch=p.match(/^\/api\/rooms\/((?:solisbot|lumabot)-[a-f0-9-]+)$/);
      if(roomMatch && (req.method==='GET' || req.method==='POST')) {
        const t=db.tickets.find(x=>x.room===roomMatch[1]);
        if(!t) return json(res,404,{error:'Room tidak ditemukan.'});
        if(req.method==='POST') {
          const b=await body(req), message=clean(b.message,3000);
          if(!message) return json(res,400,{error:'Pesan wajib diisi.'});
          t.messages.push({text:message,role:'user',date:new Date().toISOString()});
          t.updated=new Date().toISOString(); await save();
        }
        return json(res,200,{id:t.id,status:t.status,messages:t.messages});
      }
      if(p==='/api/tickets' && req.method==='GET') return json(res,200,db.tickets);
      if(p==='/api/tickets' && req.method==='POST') {
        const b=await body(req), title=clean(b.title,120), description=clean(b.description,3000);
        if(!title || !description) return json(res,400,{error:'Nama dan deskripsi wajib diisi.'});
        const now=new Date().toISOString();
        const id=String(Math.max(7352,...db.tickets.map(t=>Number(t.id)||0))+1);
        const ticket={id,room:'lumabot-'+randomUUID(),title,description,technician:'',status:'open',created:now,updated:now,messages:[]};
        db.tickets.unshift(ticket); await save(); return json(res,201,ticket);
      }
      const match=p.match(/^\/api\/tickets\/([^/]+)$/);
      if(match && req.method==='PATCH') {
        const t=db.tickets.find(x=>x.id===match[1]); if(!t) return json(res,404,{error:'Tiket tidak ditemukan.'});
        const b=await body(req);
        if(b.status && !['open','assigned','close'].includes(b.status)) return json(res,400,{error:'Status tidak valid.'});
        if(b.status) t.status=b.status;
        if(typeof b.technician==='string') t.technician=clean(b.technician,80);
        if(clean(b.message,3000)) t.messages.push({text:clean(b.message,3000),role:'tech',date:new Date().toISOString()});
        t.updated=new Date().toISOString(); await save(); return json(res,200,t);
      }
      if(p==='/api/events' && req.method==='GET') return json(res,200,db.events);
      if(p==='/api/events' && req.method==='POST') {
        const b=await body(req); if(!clean(b.title) || !/^\d{4}-\d{2}-\d{2}$/.test(b.date||'')) return json(res,400,{error:'Judul dan tanggal wajib diisi.'});
        const event={id:randomUUID(),title:clean(b.title,120),date:b.date,type:['Event','Task','Out of Office','Appointment Slot'].includes(b.type)?b.type:'Event'};
        db.events.push(event); await save(); return json(res,201,event);
      }
      if(p==='/api/forms' && req.method==='GET') return json(res,200,db.forms);
      if(p==='/api/forms' && req.method==='POST') {
        const b=await body(req); if(!clean(b.restaurant)||!clean(b.requester)||!clean(b.phone)||!clean(b.date)) return json(res,400,{error:'Lengkapi semua kolom.'});
        const form={id:randomUUID(),restaurant:clean(b.restaurant),requester:clean(b.requester),pic:clean(b.pic),phone:clean(b.phone),date:clean(b.date),status:'processing',created:new Date().toISOString()};
        db.forms.unshift(form); await save(); return json(res,201,form);
      }
      return json(res,404,{error:'Endpoint tidak ditemukan.'});
    }
    if(req.method!=='GET' && req.method!=='HEAD') { res.writeHead(405); return res.end(); }
    const file=path.resolve(publicDir,'.'+p);
    if(!file.startsWith(publicDir+path.sep) && file!==publicDir) { res.writeHead(403); return res.end(); }
    let content, ext=path.extname(file);
    try { content=await readFile(file); }
    catch { if(ext) {res.writeHead(404); return res.end();} content=await readFile(path.join(publicDir,'index.html')); ext='.html'; }
    res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream'}); res.end(req.method==='HEAD'?undefined:content);
  } catch(e) { if(!res.headersSent) json(res,400,{error:e.message||'Permintaan gagal.'}); else res.end(); }
});
const port=Number(process.env.PORT||3000);
server.listen(port,process.env.HOST||'127.0.0.1',()=>console.log('LumaDesk: http://localhost:'+port));
