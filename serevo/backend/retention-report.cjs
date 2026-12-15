// Aggregate inventory only. The age buckets are for review and never trigger deletion.
const url=process.env.DATABASE_URL;
if(!url)throw Error('Set DATABASE_URL to the database being reviewed');
const client=require('postgres')(url,{max:1});
(async()=>{
try{
const [summary]=await client.begin('read only',async sql=>sql`
 SELECT count(*) AS sessions,
 count(*) FILTER(WHERE user_id IS NULL AND device_id IS NOT NULL AND device_id !~ '^[a-f0-9]{64}$') AS possible_legacy_guest,
 count(*) FILTER(WHERE NOT storage_consent) AS without_session_consent,
 count(*) FILTER(WHERE coalesce(updated_at,created_at)<now()-interval '90 days') AS inactive_over_90_days,
 count(*) FILTER(WHERE escalated_case_id IS NOT NULL) AS linked_to_support,
 (SELECT count(*) FROM chatbot_messages WHERE is_encrypted IS NOT TRUE) AS unencrypted_messages,
 (SELECT count(*) FROM counselor_cases WHERE status NOT IN ('closed','resolved')) AS open_support,
 (SELECT count(*) FROM users WHERE is_guest AND guest_proof_hash IS NULL) AS guests_without_proof
 FROM chatbot_sessions`);
console.log(JSON.stringify(summary));
}finally{await client.end()}
})().catch(e=>{console.error('Retention inventory failed',e.code);process.exitCode=1});
