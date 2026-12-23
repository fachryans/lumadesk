import { createSign } from 'node:crypto';

const columns = {
  Tickets: ['id','room','title','description','technician','status','created','updated'],
  Messages: ['ticketId','text','role','date'],
  Events: ['id','title','date','type'],
  Forms: ['id','restaurant','requester','pic','phone','date','status','created']
};
let cached;
export const configured = () => Boolean(process.env.GOOGLE_SHEET_ID && process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
const b64 = v => Buffer.from(v).toString('base64url');
async function token() {
  if (cached && cached.expires > Date.now()+60000) return cached.value;
  if (!configured()) throw Error('Database belum dikonfigurasi.');
  const account = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now()/1000);
  const claims = b64(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+b64(JSON.stringify({iss:account.client_email,scope:'https://www.googleapis.com/auth/spreadsheets',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600}));
  const signature = createSign('RSA-SHA256').update(claims).sign(account.private_key).toString('base64url');
  const response = await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:claims+'.'+signature})});
  if (!response.ok) throw Error('Autentikasi Google gagal.');
  const result = await response.json();
  cached = {value:result.access_token,expires:Date.now()+result.expires_in*1000};
  return cached.value;
}
async function request(suffix,method='GET',body) {
  const access = await token();
  const response = await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(process.env.GOOGLE_SHEET_ID)+suffix,{method,headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if (!response.ok) throw Error('Akses spreadsheet gagal ('+response.status+').');
  return response.json();
}
function range(name) {
  if (!columns[name]) throw Error('Tab tidak valid.');
  return name+'!A:'+String.fromCharCode(64+columns[name].length);
}
export async function rows(name) {
  const data = await request('/values/'+encodeURIComponent(range(name))+'?valueRenderOption=UNFORMATTED_VALUE');
  const values = data.values||[];
  if ((values[0]||[]).join('|')!==columns[name].join('|')) throw Error('Header tab '+name+' tidak sesuai.');
  return values.slice(1).map((row,i)=>({...Object.fromEntries(columns[name].map((key,j)=>[key,String(row[j]??'')])),_row:i+2})).filter(r=>r[columns[name][0]]);
}
export async function append(name,record) {
  await request('/values/'+encodeURIComponent(range(name))+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS','POST',{values:[columns[name].map(k=>record[k]??'')]});
}
export async function update(name,row,record) {
  if (!columns[name] || !Number.isInteger(row) || row<2) throw Error('Baris tidak valid.');
  const r=name+'!A'+row+':'+String.fromCharCode(64+columns[name].length)+row;
  await request('/values/'+encodeURIComponent(r)+'?valueInputOption=RAW','PUT',{values:[columns[name].map(k=>record[k]??'')]});
}
