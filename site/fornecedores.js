"use strict";
(()=>{
const ids=['supOrg','supArea','supSub','supSecret','supGroup','supElement','supRubric','supProgram','supProject'];
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const money=c=>fmt.format(c/100);
const stages=['Empenhada','Liquidada','Paga'];
const stageKeys=['empenhada','liquidada','paga'];
const month=m=>new Date(2020,m-1,1).toLocaleDateString('pt-BR',{month:'long'});
const cnpj=s=>s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');
const date=s=>s?s.split('-').reverse().join('/'):'Não informada';
const num=n=>new Intl.NumberFormat('pt-BR').format(n);
const sum=(rs,i)=>rs.reduce((a,r)=>a+r[i],0);
let index,cache=new Map(),d,loadToken=0,selected=null,rankPage=0,diaryPage=0,recordPage=0,detailPage=0,shown=[];
const PAGE=12;
Object.assign(glossary,{
 sup_total:['É a soma dos gastos do recorte escolhido nos registros oficiais, incluindo pessoas físicas, folha e outras despesas.','Ao escolher Educação e Materiais, soma todas as despesas desta combinação. A etapa selecionada define se o valor é empenhado, liquidado ou pago.'],
 sup_pj:['Parcela dos gastos que pertence a credores com CNPJ válido e que não são folha de pessoal.','Se você está vendo R$ 100 de compras, dos quais R$ 90 estão vinculados a CNPJs, R$ 90 aparecem na listagem individual.'],
 sup_coverage:['É a proporção do total do recorte representada pelos credores com CNPJ exibidos, antes da busca pelo nome.','Se a despesa total é R$ 100 e R$ 80 têm detalhamento de CNPJ, a cobertura é 80%. Pode variar por área e etapa; anulações podem produzir valores negativos.'],
 sup_count:['Número de CNPJs diferentes encontrados na lista, sem contar uma empresa várias vezes.','Se uma empresa recebeu dez empenhos, ela é contada como um credor.'],
 sup_creditor:['Quem está registrado como destinatário da despesa: empresa, associação, órgão público ou outra pessoa jurídica. A presença no ranking não implica irregularidade.','Uma empresa que vende merenda e uma entidade que recebe transferência podem aparecer. O valor é a soma dos empenhos na etapa e no filtro escolhidos.'],
 sup_history:['Mostra o total do mesmo CNPJ em cada exercício, em todas as áreas, com o mesmo recorte da base.','O ano incompleto não é diretamente comparável com um ano encerrado.'],
 sup_commitment:['O empenho é o registro oficial de um compromisso de gasto. Pode ter pagamentos ou anulações em várias datas. O registro é agrupado por empenho e classificação, não é uma nota fiscal.','Uma compra de R$ 100 mil pode ter sido paga em duas parcelas; o painel soma as operações da mesma classificação no ano.'],
 sup_sub:['Mostra para qual finalidade o gasto foi classificado dentro da área.','Na Educação, por exemplo, pode ser Ensino Fundamental ou Educação Infantil.'],
});
const info=(title,topic,value='',context='')=>helpButton(title,topic,value,context);
const setOptions=(id,arr,preferred='')=>options(id,[['','Todos'],...arr],preferred);
const opts=list=>list.map((r,i)=>[i,Array.isArray(r)?r[1]:r]).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'));
function codeOpts(list){return [...new Map(list.map(x=>[x[0],x[1]])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'))}
// Values are scoped to a year; codes (rather than indexes) identify areas,
// subfunctions and expense groups, even if the source contains synonyms.
function facetValue(r,offset,i){
 if(i>=5){const positions=offset===0?[8,9,10,11]:[15,6,16,7];return d.versao>=2&&r[positions[i-5]]!=null?String(r[positions[i-5]]):''}
 const x=r[i+offset];
 switch(ids[i]){
  case 'supArea':return String(d.areas[x][0]);
  case 'supSub':return String(d.subfuncoes[x][0]);
  case 'supGroup':return String(d.grupos[x][0]);
  default:return String(x);
 }
}
function filterValues(){return ids.map(id=>$(id).value)}
function matched(r,offset,values=filterValues()){
 return values.every((v,i)=>v===''||facetValue(r,offset,i)===v);
}
const namedDiary=r=>r[0]===-1&&Number.isInteger(r[18])&&typeof d.beneficiarios_diarias?.[r[18]]==='string';
const diaryName=r=>d.beneficiarios_diarias[r[18]];
const selectedDiary=()=>typeof selected==='string'&&selected.startsWith('pf:');
function fields(r){
 const [doc,name]=namedDiary(r)?['',diaryName(r)]:r[0]===-1?['','Sem identificação individual']:d.empresas[r[0]];
 return [name,doc,d.rubricas[r[6]][1],d.projetos[r[7]],r[8],d.areas[r[2]][1],d.subfuncoes[r[3]][1],d.secretarias[r[4]],d.grupos[r[5]][1]];
}
function classifications(r){return [d.elementos?.[r[15]]?.[1]||'Não informado',d.programas?.[r[16]]?.[1]||'Não informado',(r[17]||[]).map(i=>d.assuntos?.[i]).filter(Boolean)]}
function searchTerms(){
 const q=norm($('supQuery').value),item=norm($('supItem').value),digits=q.replace(/\D/g,'');
 return {q,item,digits,isDoc:digits.length>=3&&/^[\d.\/\-\s]+$/.test(q)};
}
function textMatches(r,{q,item,digits,isDoc}){
 if(q){if(namedDiary(r)){if(isDoc||!norm(diaryName(r)).includes(q))return false}else{if(r[0]===-1)return false;const [doc,name]=d.empresas[r[0]];if(!norm(name).includes(q)&&!(isDoc&&doc.includes(digits)))return false}}
 if(item){const [el,prog,topics]=classifications(r);if(!norm([d.rubricas[r[6]][1],d.projetos[r[7]],r[8],el,prog,...topics].join(' ')).includes(item))return false}
 return true;
}
function codedIndexOpts(list){return (list||[]).map(([code,label],i)=>[i,label+(code?' · '+code:'')]).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'))}
function catalogs(){
 return [d.fontes.map((f,i)=>[i,f.nome]),codeOpts(d.areas),codeOpts(d.subfuncoes),opts(d.secretarias),codeOpts(d.grupos),
  d.versao>=2?opts(d.elementos):[],d.versao>=2?codedIndexOpts(d.rubricas):[],d.versao>=2?codedIndexOpts(d.programas):[],d.versao>=2?opts(d.projetos):[]];
}
function refreshFacets(overrides={}){
 const values=ids.map(id=>String(overrides[id]??$(id).value)),s=Number($('supStage').value),terms=searchTerms();
 const sets=ids.map(()=>new Set()),all=catalogs();
 // One pass: a row contributes to a facet if it matches all the OTHER
 // active facets. This lets users change any filter without clearing others.
 function add(r,offset){
  const keys=ids.map((_,i)=>facetValue(r,offset,i));
  let mismatched=-1;
  for(let i=0;i<ids.length;i++){
   if(values[i]!==''&&values[i]!==keys[i]){
    if(mismatched!==-1)return;
    mismatched=i;
   }
  }
  if(mismatched===-1)keys.forEach((key,i)=>sets[i].add(key));
  else sets[mismatched].add(keys[mismatched]);
 }
 // The official aggregate includes non-PJ expenses. Apply text searches
 // to published individual records; otherwise do not hide other categories.
 if(!terms.q&&!terms.item)for(const r of d.totais){if(r[5+s]!==0)add(r,0)}
 for(const r of d.registros){if(r[12+s]!==0&&textMatches(r,terms))add(r,1)}
 for(const r of [...(d.anonimos||[]),...(d.diarias||[])]){if(r[12+s]!==0&&textMatches(r,terms))add(r,1)}
 let invalid=false;
 ids.forEach((id,i)=>{
  const catalog=all[i],value=values[i],available=sets[i],arr=catalog.filter(([v])=>available.has(String(v)));
  if(value!==''&&!available.has(value)){
   // Never silently stop filtering when a search or stage changes.
   const previous=catalog.find(([v])=>String(v)===value);
   if(previous){arr.push([previous[0],previous[1]+' (sem registros neste recorte)']);invalid=true}
  }
  setOptions(id,arr,value);$(id).disabled=i>=5&&!(d.versao>=2);
 });
 const hint=$('supFacetHint');
 if(hint)hint.textContent=invalid?'Alguns filtros selecionados não têm registros nesta combinação. Altere-os ou toque em Limpar filtros.':d.versao>=2?'Os filtros se ajustam automaticamente às outras seleções e à etapa da despesa.':'O detalhamento desta base ainda está em atualização.';
}
function clearFilters(){ids.forEach(id=>$(id).value='');$('supQuery').value='';$('supItem').value='';selected=null;rankPage=diaryPage=recordPage=detailPage=0; $('supRecordScope').value='todos';}
function pageControls(id,total,page,set){
 const pages=Math.max(1,Math.ceil(total/PAGE)),box=$(id);
 box.innerHTML=pages>1?'<button class="btn" data-back '+(page<=0?'disabled':'')+'>Anterior</button><span>Página '+(page+1)+' de '+pages+'</span><button class="btn" data-next '+(page>=pages-1?'disabled':'')+'>Próxima</button>':'';
 box.querySelector('[data-back]')?.addEventListener('click',()=>set(page-1));box.querySelector('[data-next]')?.addEventListener('click',()=>set(page+1));
}
function row(label,meta,v,max,attr,extra=''){
 return '<button type="button" class="sup-row '+extra+'" '+attr+'><span class="sup-row-head"><b>'+esc(label)+'</b><strong>'+esc(money(v))+'</strong></span><span class="sup-meta">'+esc(meta)+'</span><span class="track" aria-hidden="true"><span class="fill" style="display:block;width:'+Math.max(0,Math.min(100,max>0?v/max*100:0))+'%"></span></span></button>';
}
function card(label,value,note,topic){return '<article class="kpi"><div class="label">'+esc(label)+info(label,topic,value)+'</div><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></article>';}
function renderDetails(ts,s,total){
 const box=$('supDetails'),group=$('supDetailGroup').value,facets={elemento:5,rubrica:6,programa:7,acao:8},i=facets[group]??8;
 if(!(d.versao>=2)){box.innerHTML='<p>Detalhamento ainda indisponível para este exercício.</p>';$('supDetailPages').innerHTML='';return}
 const labels=new Map(catalogs()[i].map(([v,label])=>[String(v),label]));
 const sums=new Map();for(const r of ts){const key=facetValue(r,0,i);sums.set(key,(sums.get(key)||0)+r[5+s])}
 const items=[...sums].filter(([,v])=>v!==0).sort((a,b)=>b[1]-a[1]);detailPage=Math.min(detailPage,Math.max(0,Math.ceil(items.length/PAGE)-1));
 box.innerHTML=items.length?items.slice(detailPage*PAGE,(detailPage+1)*PAGE).map(([key,v])=>row(labels.get(key)||'Não informado',total>0?pct(v/total*100)+' do recorte':'Valor no recorte',v,total,'data-detail-id="'+ids[i]+'" data-detail-value="'+esc(key)+'"')).join(''):'<p>Sem despesas nesta combinação.</p>';
 pageControls('supDetailPages',items.length,detailPage,p=>{detailPage=p;update()});
}
function update(){
 if(!d)return;
 refreshFacets();
 const s=Number($('supStage').value),values=filterValues(),terms=searchTerms();
 const ts=d.totais.filter(r=>matched(r,0,values)),total=sum(ts,5+s);
 const eligible=d.registros.filter(r=>matched(r,1,values)),corp=sum(eligible,12+s);
 const base=eligible.filter(r=>r[12+s]!==0&&textMatches(r,terms));
 const anon=(d.anonimos||[]).filter(r=>r[12+s]!==0&&matched(r,1,values)&&textMatches(r,terms));
 const daily=(d.diarias||[]).filter(r=>r[12+s]!==0&&matched(r,1,values)&&textMatches(r,terms));
 const scope=$('supRecordScope').value;
 shown=(selectedDiary()?daily.filter(r=>'pf:'+r[18]===selected):selected!==null?base.filter(r=>d.empresas[r[0]][0]===selected):scope==='pj'?base:scope==='pf'?daily:scope==='anon'?anon:[...base,...daily,...anon]).sort((a,b)=>b[12+s]-a[12+s]||String(a[8]).localeCompare(String(b[8])));
 renderDetails(ts,s,total);
 const by=new Map();for(const r of base)by.set(r[0],(by.get(r[0])||0)+r[12+s]);const ranked=[...by].sort((a,b)=>b[1]-a[1]);
 $('supKpis').innerHTML=card('Despesa total no recorte',money(total),stages[s]+' · todos os credores','sup_total')+card('Valor dos credores com CNPJ',money(corp),'Antes da busca por nome ou compra','sup_pj')+card('Cobertura dos registros PJ',total>0?pct(corp/total*100):'—','Parte do valor total detalhada por CNPJ','sup_coverage')+card('Credores com CNPJ encontrados',num(ranked.length),'CNPJs distintos após os filtros','sup_count');
 const subs=new Map();for(const r of ts){const [code,label]=d.subfuncoes[r[2]],v=subs.get(code)||[label,0];v[1]+=r[5+s];subs.set(code,v)}
 const subRows=[...subs].filter(x=>x[1][1]!==0).sort((a,b)=>b[1][1]-a[1][1]);
 $('supSubrows').innerHTML=subRows.length?subRows.map(([code,[label,v]])=>row(label,code+' · '+(total>0?pct(v/total*100):'—')+' do recorte',v,total,'data-set-sub="'+esc(code)+'"')).join(''):'<p>Sem despesas nessa combinação de filtros.</p>';
 rankPage=Math.min(rankPage,Math.max(0,Math.ceil(ranked.length/PAGE)-1));
 $('supRanking').innerHTML=ranked.length?ranked.slice(rankPage*PAGE,(rankPage+1)*PAGE).map(([id,v],i)=>row((rankPage*PAGE+i+1)+'. '+d.empresas[id][1],'CNPJ '+cnpj(d.empresas[id][0])+' · Ver empenhos e histórico',v,Math.max(0,ranked[0][1]),'data-select-cnpj="'+esc(d.empresas[id][0])+'"',selected===d.empresas[id][0]?'selected':'')).join(''):'<p>Nenhum credor PJ encontrado. Consulte beneficiários de diárias e os demais registros.</p>';
 pageControls('supRankPages',ranked.length,rankPage,p=>{rankPage=p;update()});
 const byDiary=new Map();for(const r of daily)byDiary.set(r[18],(byDiary.get(r[18])||0)+r[12+s]);
 const rankedDiary=[...byDiary].filter(([,v])=>v!==0).sort((a,b)=>b[1]-a[1]);diaryPage=Math.min(diaryPage,Math.max(0,Math.ceil(rankedDiary.length/PAGE)-1));
 $('supDiarySummary').textContent=rankedDiary.length?num(rankedDiary.length)+' beneficiários identificados · '+stages[s].toLowerCase()+': '+money(sum(daily,12+s))+' · Toque no nome para consultar os registros.':(d.versao>=3?'Nenhum beneficiário identificado neste recorte.':'A identificação de diárias ainda não foi atualizada neste exercício.');
 $('supDiaryRanking').innerHTML=rankedDiary.slice(diaryPage*PAGE,(diaryPage+1)*PAGE).map(([id,v])=>row(d.beneficiarios_diarias[id],'Pessoa física · CPF não publicado',v,Math.max(0,rankedDiary[0][1]),'data-select-pf="'+id+'"',selected==='pf:'+id?'selected':'')).join('');
 pageControls('supDiaryPages',rankedDiary.length,diaryPage,p=>{diaryPage=p;update()});
 $('supHistoryCard').hidden=selected===null||selectedDiary();$('supUnselect').hidden=selected===null;
 if(selected!==null&&!selectedDiary()){
  const name=d.empresas.find(e=>e[0]===selected)?.[1]||cnpj(selected);$('supHistoryName').textContent=name+' · todas as áreas e tipos de gasto, '+stages[s].toLowerCase();
  const hist=index.historico[selected]||{},max=Math.max(0,...Object.values(hist).map(v=>v[s]));
  $('supHistory').innerHTML=index.anos.slice().reverse().map(y=>hist[y.ano]?row(String(y.ano)+(y.mes<12?' · parcial':''),'Remessa até '+month(y.mes),hist[y.ano][s],max,'data-hist-year="'+y.ano+'"'):('<div class="sup-meta">'+y.ano+' · sem registro PJ exibido</div>')).join('');
 }
 $('supCount').textContent=num(shown.length)+' registros · '+stages[s].toLowerCase()+': '+money(sum(shown,12+s))+(selectedDiary()?' · '+(d.beneficiarios_diarias[Number(selected.slice(3))]||'Beneficiário de diárias'):selected?' · CNPJ '+cnpj(selected):'');
 recordPage=Math.min(recordPage,Math.max(0,Math.ceil(shown.length/PAGE)-1));
 $('supRecords').innerHTML=shown.length?shown.slice(recordPage*PAGE,(recordPage+1)*PAGE).map(r=>{
  const [name,doc,rub,proj,nr,area,sub,sec,g]=fields(r),[element,program,topics]=classifications(r);
  const refs=r[10].map(([n,y,i])=>i>=0?'<a href="'+esc(d.links[i])+'" rel="noopener noreferrer" target="_blank">Contrato '+esc(n+'/'+y)+' (TCE-RS)</a>':'<span>Contrato '+esc(n+'/'+y)+' · referência informada</span>');
  const lic=r[11].map(([n,y,mod])=>'<span>Licitação '+esc(n+'/'+y+(mod?' · '+mod:''))+'</span>');
  const ref=nr?'Empenho '+esc(nr+'/'+d.ano)+' · '+esc(date(r[9])):'Agregado por classificação (sem dados pessoais)';
  const detail=d.versao>=2?'<br>Elemento: '+esc(element)+'<br>Programa: '+esc(program):'';
  const history=d.versao>=2?'<div class="sup-meta"><b>Assuntos identificados no histórico:</b> '+esc(topics.length?topics.join(' · '):'Não classificados')+' · <a href="'+esc(d.fontes[r[1]].url)+'" target="_blank" rel="noopener noreferrer">Fonte oficial</a></div>':'';
  return '<div class="sup-entry"><div class="sup-row-head"><b>'+esc(rub)+'</b><strong>'+esc(money(r[12+s]))+'</strong></div><h4>'+esc(name)+'</h4><div class="sup-meta">'+(doc?'CNPJ '+esc(cnpj(doc))+' · ':namedDiary(r)?'Pessoa física · CPF não publicado · ':'')+ref+'<br>'+esc(d.fontes[r[1]].nome+' · '+sec)+'<br>'+esc(area+' / '+sub+' · '+g)+detail+'<br>Ação: '+esc(proj||'Não informada')+'</div>'+history+'<div class="sup-values">'+stages.map((label,i)=>'<div class="'+(i===s?'current':'')+'"><small>'+label.toLowerCase()+info(label,stageKeys[i],money(r[12+i]))+'</small><strong>'+esc(money(r[12+i]))+'</strong></div>').join('')+'</div>'+(refs.length||lic.length?'<div class="sup-links">'+[...refs,...lic].join(' · ')+'</div>':'')+'</div>';
 }).join(''):'<p>Não há registros que correspondam à busca. A folha permanece apenas nos totais.</p>';
 pageControls('supRecordPages',shown.length,recordPage,p=>{recordPage=p;update();$('supRecordsCard').scrollIntoView({block:'start',behavior:'smooth'})});
}
async function getJson(path){const res=await fetch(path,{cache:'no-cache'});if(!res.ok)throw Error('Arquivo indisponível');return res.json()}
async function load(year,desired={},carry=false){
 const token=++loadToken;$('supStatus').hidden=false;$('supStatus').textContent='Carregando registros oficiais…';$('supBody').hidden=true;
 try{
  if(!index)index=await getJson('fornecedores-indice.json');if(token!==loadToken)return;
  const ys=index.anos.slice().reverse(),y=Number(year)||ys.find(x=>x.mes===12)?.ano||ys[0].ano;
  options('supYear',ys.map(x=>[x.ano,x.ano+(x.mes<12?' · parcial':'')]),y);
  if(!ys.some(x=>x.ano===y)){await load(null);$('supStatus').hidden=false;$('supStatus').textContent='Não há empenhos para '+y+'. Exibindo o último exercício encerrado disponível.';return}
  if(!cache.has(y))cache.set(y,await getJson('fornecedores-'+y+'.json'));if(token!==loadToken)return;
  d=cache.get(y);const keep=carry&&!selectedDiary()?selected:null;
  catalogs().forEach((arr,i)=>setOptions(ids[i],arr));
  clearFilters();selected=keep;
  if(desired.area!=null&&d.areas.some(x=>x[0]===String(desired.area).padStart(2,'0')))$('supArea').value=String(desired.area).padStart(2,'0');
  if(desired.group!=null&&d.grupos.some(x=>x[0]===desired.group))$('supGroup').value=desired.group;
  if(desired.stage!=null&&desired.stage>=0)$('supStage').value=String(desired.stage);
  const partial=d.fontes.some(f=>f.mes<12);
  $('supScope').innerHTML='<b>'+esc(y+(partial?' · Dados parciais':' · Remessa de dezembro'))+'</b> — '+d.fontes.map(f=>esc(f.nome+': até '+month(f.mes))).join(' · ')+'<br>Coleta: '+esc(new Date(d.coletado_em).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}))+'.';
  $('supSources').innerHTML=d.fontes.map(f=>'<a href="'+esc(f.url)+'" target="_blank" rel="noopener noreferrer">'+esc(f.nome)+' (CSV oficial)</a>').join(' · ');
  $('supCredHelp').innerHTML=info('Credores com CNPJ','sup_creditor');$('supHistHelp').innerHTML=info('Histórico do credor','sup_history');$('supEmpHelp').innerHTML=info('Empenhos','sup_commitment');$('supSubHelp').innerHTML=info('Finalidade do gasto','sup_sub');
  $('supStatus').hidden=true;$('supBody').hidden=false;update();
 }catch(e){if(token===loadToken){$('supStatus').hidden=false;$('supStatus').textContent=e.message+' Selecione a aba novamente para tentar carregar.';}}
}
document.querySelector('button[data-tab="suppliers"]').addEventListener('click',()=>{if(!d||$('supBody').hidden)load($('supYear').value);});
$('supYear').addEventListener('change',()=>load($('supYear').value,{},true));
$('supClear').addEventListener('click',()=>{if(!d){load();return}clearFilters();update()});
[...ids,'supStage'].forEach(id=>$(id).addEventListener('change',()=>{rankPage=diaryPage=recordPage=detailPage=0;if(id!=='supStage')selected=null;update()}));
let timer;['supQuery','supItem'].forEach(id=>$(id).addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{rankPage=diaryPage=recordPage=detailPage=0;selected=null;update()},140)}));
$('supDetailGroup').addEventListener('change',()=>{detailPage=0;update()});
$('supDetails').addEventListener('click',e=>{const b=e.target.closest('[data-detail-id]');if(b&&ids.includes(b.dataset.detailId)){refreshFacets({[b.dataset.detailId]:b.dataset.detailValue});selected=null;rankPage=diaryPage=recordPage=detailPage=0;update()}});
$('supRecordScope').addEventListener('change',()=>{selected=null;recordPage=0;update()});
$('supUnselect').addEventListener('click',()=>{selected=null;recordPage=0;update()});
$('supSubrows').addEventListener('click',e=>{const b=e.target.closest('[data-set-sub]');if(b){refreshFacets({supSub:b.dataset.setSub});selected=null;rankPage=diaryPage=recordPage=detailPage=0;update()}});
$('supDiaryRanking').addEventListener('click',e=>{const b=e.target.closest('[data-select-pf]');if(b){selected='pf:'+b.dataset.selectPf;$('supRecordScope').value='todos';recordPage=0;update();$('supRecordsCard').scrollIntoView({block:'start',behavior:'smooth'})}});
$('supRanking').addEventListener('click',e=>{const b=e.target.closest('[data-select-cnpj]');if(b){selected=b.dataset.selectCnpj;$('supRecordScope').value='todos';recordPage=0;update();$('supHistoryCard').scrollIntoView({block:'start',behavior:'smooth'})}});
$('supHistory').addEventListener('click',e=>{const b=e.target.closest('[data-hist-year]');if(b)load(b.dataset.histYear,{},true)});
document.addEventListener('click',e=>{const b=e.target.closest('[data-sup-year]');if(!b)return;document.querySelector('button[data-tab="suppliers"]').click();load(b.dataset.supYear,{area:b.dataset.supArea,group:b.dataset.supGroup,stage:stageKeys.indexOf(b.dataset.supStage)});$('suppliers').scrollIntoView({block:'start',behavior:'smooth'});});
$('supExport').addEventListener('click',()=>{
 const csvCell=v=>{let t=String(v??'');if(/^[=+\-@\t\r]/.test(t)&&!/^-?\d+(,\d+)?$/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
 const header=['Ano','Órgão','Secretaria','Área','Subfunção','Tipo','Elemento','CNPJ','Credor','Rubrica','Programa','Ação','Empenho','Data inicial','Empenhado','Liquidado','Pago','Assuntos do histórico','Referências contrato','Licitação','Links TCE'];
 const decimal=v=>(v/100).toFixed(2).replace('.',',');
 const lines=[header,...shown.map(r=>{const [name,doc,rub,proj,nr,area,sub,sec,g]=fields(r),[el,prog,topics]=classifications(r);return [d.ano,d.fontes[r[1]].nome,sec,area,sub,g,el,doc,name,rub,prog,proj,nr,r[9],...r.slice(12,15).map(decimal),topics.join(' | '),r[10].map(([n,y])=>n+'/'+y).join(' | '),r[11].map(([n,y,m])=>n+'/'+y+' '+m).join(' | '),r[10].filter(c=>c[2]>=0).map(c=>d.links[c[2]]).join(' | ')]})];
 const u=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(x=>x.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='rio-grande-empenhos-'+d.ano+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);
});
})();
