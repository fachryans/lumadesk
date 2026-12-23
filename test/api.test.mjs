import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, unlink, rmdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('protected technician and public reporting flow',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'solis-test-'));
  const child=spawn(process.execPath,['server.mjs'],{cwd:process.cwd(),env:{...process.env,PORT:'32187',HOST:'127.0.0.1',TECH_PASSWORD:'test-password',DATA_DIR:dir},stdio:['ignore','pipe','pipe']});
  try{
    await new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('error',reject);child.once('exit',code=>reject(Error('Server exited '+code)))});
    const call=(p,method='GET',data,cookie)=>fetch('http://127.0.0.1:32187/api/'+p,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});
    assert.equal((await call('tickets')).status,401);
    const created=await call('tickets','POST',{title:'Test',description:'Printer offline'});
    assert.equal(created.status,201);const ticket=await created.json();
    const login=await call('login','POST',{username:'admin',password:'test-password'});
    const cookie=login.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('tickets/'+ticket.id,'PATCH',{status:'assigned',message:'Kami bantu'},cookie)).status,200);
    const room=await (await call('rooms/'+ticket.room)).json();
    assert.equal(room.status,'assigned');assert.equal(room.messages[0].role,'tech');
    assert.equal((await call('rooms/'+ticket.room,'POST',{message:'Terima kasih'})).status,200);
    assert.equal((await call('events','POST',{title:'Visit',date:'2026-12-23'},cookie)).status,201);
  }finally{
    child.kill();await new Promise(resolve=>child.exitCode!==null?resolve():child.once('exit',resolve));
    await unlink(path.join(dir,'db.json')).catch(()=>{});await rmdir(dir).catch(()=>{});
  }
});
