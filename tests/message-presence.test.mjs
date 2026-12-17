import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {messageRoute} from '../src/messages.mjs';
test('contacts expose only approved other staff and count unique verified online accounts including self',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec("CREATE TABLE staff_accounts(id TEXT PRIMARY KEY,username TEXT,name TEXT,role TEXT,designation TEXT,counsellor_scope TEXT,status TEXT,removed_at TEXT); CREATE TABLE staff_sessions(account_id TEXT,expires_at INTEGER,last_seen_at INTEGER)");
 const add=db.prepare("INSERT INTO staff_accounts VALUES(?,?,?,?,?,?,?,?)");
 for(const [id,status,removed] of [['self','approved',null],['online','approved',null],['stale','approved',null],['expired','approved',null],['future','approved',null],['pending','pending',null],['revoked','revoked',null],['removed','approved','yes']])add.run(id,id==='stale'?'amansi':id,id,'Doctor','Doctor',null,status,removed);
 const now=Date.now(),session=db.prepare('INSERT INTO staff_sessions VALUES(?,?,?)');
 for(const [id,expiry,seen] of [['self',600000,-1000],['online',600000,-1000],['online',600000,-2000],['stale',600000,-180000],['expired',-1000,-1000],['future',600000,60000],['pending',600000,-1000],['revoked',600000,-1000],['removed',600000,-1000]])session.run(id,now+expiry,now+seen);
 const env={DB:{prepare(sql){return {bind(...args){return {async all(){return {results:db.prepare(sql).all(...args)}}}}}}}};
 const response=await messageRoute(env,'messages/contacts',{}, {id:'self',status:'approved'},()=>true,120000);
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.onlineCount,2);assert.equal(data.selfOnline,true);
 assert.deepEqual(data.contacts.map(p=>[p.id,p.online]),[['expired',false],['future',false],['online',true],['stale',false]]);
 assert.ok(data.contacts.every(p=>!('last_seen_at' in p)&&!('expires_at' in p)&&!('username' in p)));
 assert.deepEqual(data.contacts.filter(p=>p.developer).map(p=>p.id),['stale']);
 assert.equal((await messageRoute(env,'messages/contacts',{},null,()=>true)).status,401);
 }finally{db.close()}
});
