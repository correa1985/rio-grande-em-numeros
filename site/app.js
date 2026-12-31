"use strict";
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const number=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const compact=v=>v==null?'—':(Math.abs(v)>=1e9?'R$ '+number.format(v/1e9)+' bi':Math.abs(v)>=1e6?'R$ '+number.format(v/1e6)+' mi':fmt.format(v));
const pct=v=>v==null?'—':number.format(v)+'%';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data,shownHistory=[];
const stageNames={empenhada:'Empenhada',liquidada:'Liquidada',paga:'Paga'};
function options(id,arr,preferred){const el=$(id);el.innerHTML=arr.map(([v,t])=>'<option value="'+esc(v)+'">'+esc(t)+'</option>').join('');if(arr.some(x=>String(x[0])===String(preferred)))el.value=preferred;}
const kpi=(label,v,note='',warning=false)=>'<div class="kpi '+(warning?'warning':'')+'"><div class="label">'+esc(label)+'</div><strong title="'+esc(typeof v==='number'?fmt.format(v):v)+'">'+esc(typeof v==='number'?compact(v):v)+'</strong><small>'+esc(note)+'</small></div>';
function bar(label,value,max,klass='',detail='',tooltip=fmt.format(value)){const width=max>0?Math.max(0,Math.min(100,value/max*100)):0;return '<div class="bar-row"><div class="bar-label"><span>'+esc(label)+'</span><b title="'+esc(tooltip)+'">'+esc(detail||compact(value))+'</b></div><div class="track" aria-hidden="true"><div class="fill '+klass+'" style="width:'+width+'%"></div></div></div>';}
function timeline(){
 const y=Number($('year').value), b=Number($('period').value), r=data.rreo[y+'-'+b];
 if(!r)return;
 $('periodDesc').textContent='Janeiro a '+['','fevereiro','abril','junho','agosto','outubro','dezembro'][b]+' de '+y+' · RREO, Anexo 14';
 $('overviewKpis').innerHTML=kpi('Receitas realizadas',r.receita,'Arrecadação acumulada')+kpi('Despesas empenhadas',r.empenhada,'Compromissos do exercício')+kpi('Despesas liquidadas',r.liquidada,'Obrigações verificadas')+kpi('Despesas pagas',r.paga,'Desembolsos do exercício');
 const max=Math.max(r.receita,r.empenhada,r.liquidada,r.paga);
 $('comparison').innerHTML=bar('Receita',r.receita,max)+bar('Empenhada',r.empenhada,max,'blue')+bar('Liquidada',r.liquidada,max,'blue')+bar('Paga',r.paga,max,'blue');
 $('compareNote').textContent='Receita menos despesa liquidada: '+fmt.format(r.receita_menos_liquidada)+'. Esta diferença não representa saldo em caixa.';
 $('execution').innerHTML=bar('Arrecadado / previsão atualizada',r.receita,r.previsao,'',pct(100*r.receita/r.previsao))+bar('Empenhado / dotação atualizada',r.empenhada,r.dotacao,'blue',pct(100*r.empenhada/r.dotacao))+bar('Liquidado / dotação atualizada',r.liquidada,r.dotacao,'blue',pct(100*r.liquidada/r.dotacao))+'<p>Previsão: '+fmt.format(r.previsao)+'<br>Dotação: '+fmt.format(r.dotacao)+'</p>';
 shownHistory=Object.values(data.rreo).filter(x=>x.bimestre===b).sort((a,b)=>a.ano-b.ano);
 const top=Math.max(...shownHistory.flatMap(x=>[x.receita,x.liquidada]));
 $('history').innerHTML=shownHistory.map(x=>'<div class="history-row"><b>'+x.ano+'</b>'+[['Receita',x.receita,''],['Liquidada',x.liquidada,'blue']].map(([n,v,cls])=>'<div class="hist-line"><span>'+n+'</span><div class="track"><div class="fill '+cls+'" style="width:'+v/top*100+'%"></div></div><strong>'+compact(v)+'</strong></div>').join('')+'</div>').join('');
}
function yearChanged(){let y=Number($('year').value);const periods=Object.values(data.rreo).filter(x=>x.ano===y).sort((a,b)=>b.bimestre-a.bimestre);options('period',periods.map(x=>[x.bimestre,x.bimestre+'º bimestre']),periods[0]?.bimestre);timeline()}
function annual(){const a=data.dca[$('annualYear').value];if(!a){$('annualKpis').textContent='Sem dados anuais validados.';return}const stage=$('stage').value;
 $('annualKpis').innerHTML=kpi('Receita bruta realizada',a.receita_bruta,'Sem intraorçamentárias')+kpi('Deduções',a.deducoes,'Fundeb e outras deduções')+kpi('Receita líquida',a.receita_liquida,'Receita bruta menos deduções')+kpi('Despesa '+stageNames[stage].toLowerCase(),a[stage],'Sem intraorçamentárias');
 $('revenue').innerHTML=a.receitas.map(x=>bar(x.nome,x.valor,a.receita_bruta,'',compact(x.valor)+' · '+pct(100*x.valor/a.receita_bruta))).join('');
 $('expenseDesc').textContent=stageNames[stage]+' · funções orçamentárias';
 $('expenses').innerHTML=[...a.funcoes].sort((a,b)=>b[stage]-a[stage]).map(x=>bar(x.nome,x[stage],a[stage],'blue',compact(x[stage])+' · '+pct(100*x[stage]/a[stage]))).join('');
}
function fiscal(){let f=data.rgf[$('fiscalPeriod').value];if(!f){$('fiscalKpis').textContent='Sem relatório fiscal validado.';return}const above=f.pessoal_pct>f.limite_pct;
 $('fiscalKpis').innerHTML=kpi('Despesa total com pessoal',f.pessoal,'12 meses encerrados no período')+kpi('Pessoal / RCL ajustada',pct(f.pessoal_pct),above?'Acima do limite máximo':'Conforme limite máximo',above)+kpi('RCL ajustada',f.rcl_ajustada,'Base de cálculo do limite')+(f.divida_liquida!=null?kpi('Dívida consolidada líquida',f.divida_liquida,'Valor líquido, não dívida bruta'):'');
 const max=Math.max(65,f.pessoal_pct,f.limite_pct);
 $('fiscalLimits').innerHTML=bar('Pessoal / RCL ajustada',f.pessoal_pct,max,above?'orange':'',pct(f.pessoal_pct),pct(f.pessoal_pct))+bar('Limite de alerta',f.alerta_pct,max,'blue',pct(f.alerta_pct),pct(f.alerta_pct))+bar('Limite prudencial',f.prudencial_pct,max,'blue',pct(f.prudencial_pct),pct(f.prudencial_pct))+bar('Limite máximo',f.limite_pct,max,'blue',pct(f.limite_pct),pct(f.limite_pct));
}
document.querySelectorAll('nav button').forEach(btn=>btn.addEventListener('click',()=>{document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b===btn));document.querySelectorAll('.panel').forEach(p=>p.hidden=p.id!==btn.dataset.tab)}));
$('year').addEventListener('change',yearChanged);$('period').addEventListener('change',timeline);$('annualYear').addEventListener('change',annual);$('stage').addEventListener('change',annual);$('fiscalPeriod').addEventListener('change',fiscal);
$('export').addEventListener('click',()=>{const cols=['ano','bimestre','receita','previsao','dotacao','empenhada','liquidada','paga'];const csv=[cols.join(';'),...shownHistory.map(r=>cols.map(k=>String(r[k]).replace('.',',')).join(';'))].join('\n');const u=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='rio-grande-rreo.csv';a.click();URL.revokeObjectURL(u)});
fetch('data/dashboard.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Dados indisponíveis');return r.json()}).then(d=>{data=d;
 $('updated').textContent='Última coleta: '+new Date(d.atualizado_em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
 const years=[...new Set(Object.values(d.rreo).map(x=>x.ano))].sort((a,b)=>b-a);if(!years.length)throw Error('Nenhum RREO validado');
 options('year',years.map(y=>[y,y]),years[0]);yearChanged();
 const ay=Object.keys(d.dca).sort().reverse();options('annualYear',ay.map(y=>[y,y]),ay[0]);annual();
 const fq=Object.entries(d.rgf).sort((a,b)=>b[0].localeCompare(a[0]));options('fiscalPeriod',fq.map(([k,f])=>[k,f.ano+' · '+f.quadrimestre+'º quadrimestre']),fq[0]?.[0]);fiscal();
 if(d.avisos?.length){$('error').hidden=false;$('error').textContent='Alguns relatórios não puderam ser validados na última coleta. As últimas versões válidas permanecem disponíveis.'}
}).catch(e=>{$('error').hidden=false;$('error').textContent='Não foi possível carregar o painel: '+e.message;$('updated').textContent='Dados indisponíveis'});
