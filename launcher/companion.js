const $=s=>document.querySelector(s);
function api(name,...args){return window.su35[name](...args).then(r=>{if(!r?.ok)throw new Error(r?.error||'Ошибка');return r.data})}
function bytes(n){return n<1024?n+' B':(n/1024).toFixed(1)+' KB'}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function refresh(){
  try{
    const d=await api('getCompanionData');
    $('#build').textContent=d.build?.name||'—';
    $('#version').textContent=d.build?d.build.version+' · '+d.build.loader:'Сборка не выбрана';
    $('#status').textContent=d.running.length?'Minecraft запущен':'Minecraft не запущен';
    $('#pid').textContent=d.running.length?d.running.map(x=>'PID '+x.pid).join(' · '):'Ожидание запуска Minecraft';
    $('#screen-count').textContent=d.screenshots.length;
    $('#log-view').textContent=d.logs.map(x=>'===== '+x.name+' =====\n'+(x.content||'Журнал пока пуст')).join('\n\n');
    $('#console-view').textContent='StickClient Companion · обновлено '+new Date().toLocaleTimeString()+'\nСборка: '+(d.build?.name||'—')+'\nПроцессов Minecraft: '+d.running.length+'\nСкриншоты: '+d.screenshots.length+'\nПапка логов: '+d.logsDir;
    $('#screen-list').innerHTML=d.screenshots.length?d.screenshots.map(x=>'<div class="screen"><b>'+escapeHtml(x.name)+'</b><small>'+new Date(x.modifiedAt).toLocaleString()+' · '+bytes(x.size)+'</small></div>').join(''):'<p>Пока нет скриншотов. Сделай снимок клавишей F2 в Minecraft.</p>';
  }catch(e){$('#console-view').textContent='Ошибка: '+e.message}
}
document.addEventListener('click',async e=>{
  const t=e.target.closest('[data-tab],[data-open]');
  if(!t)return;
  if(t.dataset.tab){
    document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b===t));
    document.querySelectorAll('.pane').forEach(p=>p.classList.toggle('hidden',p.id!==t.dataset.tab));
  }
  if(t.dataset.open){try{await api('openCompanionFolder',t.dataset.open)}catch(err){$('#console-view').textContent=err.message}}
});
$('#refresh').addEventListener('click',refresh);
refresh();
setInterval(refresh,1800);