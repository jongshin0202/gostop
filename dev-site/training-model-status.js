/* Read-only expert Training status page; development session only. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
let release=null;
const show=(label,value)=>{
 const dt=document.createElement('dt'),dd=document.createElement('dd');
 dt.textContent=label;dd.textContent=String(value);$('details').append(dt,dd);
};
$('check').addEventListener('click',async()=>{
 release=null;$('download').disabled=true;$('details').replaceChildren();
 $('check').disabled=true;$('status').textContent='Checking authenticated Training state…';
 try{
  const api=globalThis.GoStopTrainingCloud;
  if(!api?.releaseSnapshot||!api?.state)throw Error('Open this page on the development game URL.');
  const state=await api.state();
  show('Completed games',state.completedGames??'Not reported');
  show('Games since activation',state.gamesSinceLiveUpdate??'Not reported');
  show('Active version',state.developmentModelVersion??'None');
  show('Last activation',state.lastDevelopmentModelUpdateAt||'None');
  const result=await api.releaseSnapshot();
  release=result.snapshot;
  for(const key of ['card','special','opening','goStop'])
   show(key+' trained examples',release.models[key].examples);
  show('Snapshot SHA-256',release.sha256);
  const pending=release.pendingUnactivatedWeights;
  $('status').textContent=pending?'Activated model found; newer draft training is pending.':'Activated weights verified for release-snapshot review.';
  $('note').textContent=pending?'Download reflects the last activated version, not unactivated draft changes. Do not deploy it until reviewed.':'Snapshot can be checked for integrity and strategy safety before promotion.';
  $('download').disabled=false;
 }catch(error){
  $('status').textContent='Cannot verify a release snapshot.';
  $('note').textContent=String(error.message||error).replace(/^Error:\s*/,'')+
   ' Sign into the authorized Training account on this exact development domain and try again.';
 }finally{$('check').disabled=false;}
});
$('downloadDiagnostics').addEventListener('click',()=>{
 const read=(key,max)=>{try{const rows=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(rows)?rows.slice(-max):[];}catch(_){return [];}};
 const report={schema:'gostop-dev-diagnostics/v1',exportedAt:new Date().toISOString(),
  goStop:read('gostop-dev-go-decision-trace-v1',50),presentation:read('gostop-dev-presentation-trace-v1',100)};
 if(!report.goStop.length&&!report.presentation.length){
  $('diagnosticsNote').textContent='No diagnostic events on this device yet.';return;
 }
 const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='gostop-dev-diagnostics.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 $('diagnosticsNote').textContent='Diagnostic export created.';
});
$('download').addEventListener('click',()=>{
 if(!release)return;
 const blob=new Blob([JSON.stringify(release,null,2)+'\n'],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='gostop-training-activated-v'+release.version+'.json';
 document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
});
})();
