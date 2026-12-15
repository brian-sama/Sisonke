const {getTableConfig}=require('drizzle-orm/pg-core');
const {is,Table}=require('drizzle-orm');
const {client:sql}=require('./dist/db');
(async()=>{
const rows=await sql`select table_name,column_name from information_schema.columns where table_schema='public'`;
for(const t of Object.values(require('./dist/db/schema'))){
 if(!is(t,Table))continue;
 const {name,columns}=getTableConfig(t);
 const miss=columns.filter(c=>!rows.find(r=>r.table_name===name&&r.column_name===c.name));
 if(miss.length){console.log('Missing',name,miss.map(c=>c.name).join(','));process.exitCode=1}
}
await sql.end();
})();
