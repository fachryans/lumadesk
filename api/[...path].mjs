import {randomUUID,randomInt,createHmac,timingSafeEqual} from 'node:crypto';
import {configured,rows,append,update} from '../lib/sheets.mjs';

const clean=(v,n=500)=>typeof v==='string'?v.trim().slice(0,n):'';
const now=()=>new Date().toISOString();
const secret=()=>process.env.SESSION_SECRET||'';
const ready=()=>secret().length>=32 && Boolean(process.env.TECH_PASSWORD);
const sign=s=>createHmac('sha256',secret()).update(s).digest('base64url');
function equal(a,b) {
  const x=Buffer.from(String(a)),y=Buffer.from(String(b));
  return x.length===y.length && timingSafeEqual(x,y);
}
function auth(req) {
  if(!ready()) return false;
  const value=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('luma_session='))?.slice(13);
  if(!value) return false;
  const [expiry,mac]=value.split('.');
  return Boolean(expiry && mac && Number(expiry)>Date.now() && equal(sign(expiry),mac));
}
function cookie(res,value,age) {
  res.setHeader('Set-Cookie','luma_session='+value+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+age);
}
const attempts=new Map();
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const send=(status,data)=>res.status(status).json(data);
  try {
    const url=new URL(req.url,'https://localhost');
    const p=decodeURIComponent(url.pathname).replace(/^\/api\//,'').replace(/\/$/,'');
    const method=req.method;
    if(method!=='GET' && req.headers.origin) {
      let origin; try { origin=new URL(req.headers.origin).host; } catch { return send(403,{error:'Origin tidak valid.'}); }
      if(origin!==req.headers.host) return send(403,{error:'Origin tidak diizinkan.'});
    }
    let b=req.body||{};
    if(typeof b==='string') {try{b=JSON.parse(b)}catch{return send(400,{error:'JSON tidak valid.'})}}
    if(!b || typeof b!=='object' || Array.isArray(b)) return send(400,{error:'Permintaan tidak valid.'});
    if(p==='auth' && method==='GET') return send(200,{required:true,authenticated:auth(req)});
    if(p==='login' && method==='POST') {
      if(!ready()) return send(503,{error:'Login teknisi belum dikonfigurasi.'});
      const ip=String(req.headers['x-forwarded-for']||'unknown').split(',')[0].trim();
      const entry=attempts.get(ip)||{count:0,until:Date.now()+60000};
      if(entry.until<Date.now()){entry.count=0;entry.until=Date.now()+60000}
      if(entry.count>=10) return send(429,{error:'Terlalu banyak percobaan.'});
      if(!equal(b.username||'',process.env.TECH_USERNAME||'admin') || !equal(b.password||'',process.env.TECH_PASSWORD)) {
        entry.count++;attempts.set(ip,entry);return send(401,{error:'Username atau password salah.'});
      }
      attempts.delete(ip);
      const expiry=String(Date.now()+8*3600000);
      cookie(res,expiry+'.'+sign(expiry),28800);return send(200,{ok:true});
    }
    if(p==='logout' && method==='POST') {cookie(res,'',0);return send(200,{ok:true});}
    const room=p.match(/^rooms\/(lumabot-[a-f0-9-]{36})$/);
    const publicAccess=(p==='tickets' && method==='POST') || (room && ['GET','POST'].includes(method));
    if(!publicAccess && !auth(req)) return send(401,{error:'Login teknisi diperlukan.'});
    if(!configured()) return send(503,{error:'Database belum dikonfigurasi.'});
    if(p==='tickets' && method==='GET') {
      const [tickets,messages]=await Promise.all([rows('Tickets'),rows('Messages')]);
      return send(200,tickets.map(({_row,...t})=>({...t,messages:messages.filter(m=>m.ticketId===t.id).map(({text,role,date})=>({text,role,date}))})).reverse());
    }
    if(p==='tickets' && method==='POST') {
      const title=clean(b.title,120),description=clean(b.description,3000);
      if(!title||!description) return send(400,{error:'Nama dan deskripsi wajib diisi.'});
      const date=now();
      const t={id:String(randomInt(100000000000,999999999999)),room:'lumabot-'+randomUUID(),title,description,technician:'',status:'open',created:date,updated:date};
      await append('Tickets',t);return send(201,t);
    }
    if(room) {
      const t=(await rows('Tickets')).find(t=>t.room===room[1]);
      if(!t) return send(404,{error:'Room tidak ditemukan.'});
      if(method==='POST') {
        const text=clean(b.message,3000);
        if(!text) return send(400,{error:'Pesan wajib diisi.'});
        await append('Messages',{ticketId:t.id,text,role:'user',date:now()});
      }
      const messages=(await rows('Messages')).filter(m=>m.ticketId===t.id).map(({text,role,date})=>({text,role,date}));
      return send(200,{id:t.id,status:t.status,messages});
    }
    const ticket=p.match(/^tickets\/(\d+)$/);
    if(ticket && method==='PATCH') {
      const t=(await rows('Tickets')).find(x=>x.id===ticket[1]);
      if(!t) return send(404,{error:'Tiket tidak ditemukan.'});
      if(b.status && !['open','assigned','close'].includes(b.status)) return send(400,{error:'Status tidak valid.'});
      if(b.status) t.status=b.status;
      if(typeof b.technician==='string') t.technician=clean(b.technician,80);
      t.updated=now();
      await update('Tickets',t._row,t);
      const text=clean(b.message,3000);
      if(text) await append('Messages',{ticketId:t.id,text,role:'tech',date:now()});
      const {_row,...result}=t;return send(200,result);
    }
    if(p==='events' && method==='GET') return send(200,(await rows('Events')).map(({_row,...r})=>r));
    if(p==='events' && method==='POST') {
      if(!clean(b.title,120)||!/^\d{4}-\d{2}-\d{2}$/.test(b.date||'')) return send(400,{error:'Judul dan tanggal wajib diisi.'});
      const r={id:randomUUID(),title:clean(b.title,120),date:b.date,type:['Event','Task','Out of Office','Appointment Slot'].includes(b.type)?b.type:'Event'};
      await append('Events',r);return send(201,r);
    }
    if(p==='forms' && method==='GET') return send(200,(await rows('Forms')).map(({_row,...r})=>r).reverse());
    if(p==='forms' && method==='POST') {
      if(!clean(b.restaurant)||!clean(b.requester)||!clean(b.phone)||!clean(b.date)) return send(400,{error:'Lengkapi semua kolom.'});
      const r={id:randomUUID(),restaurant:clean(b.restaurant),requester:clean(b.requester),pic:clean(b.pic),phone:clean(b.phone,80),date:clean(b.date,20),status:'processing',created:now()};
      await append('Forms',r);return send(201,r);
    }
    return send(404,{error:'Endpoint tidak ditemukan.'});
  } catch {
    return send(503,{error:'Layanan database sementara tidak tersedia.'});
  }
}
