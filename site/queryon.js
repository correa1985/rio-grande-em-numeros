/* Consulta independente de contratos, licitações e obras (Queryon TCE-RS). */
(() => {
  const $q=id=>document.getElementById(id);
  const names={"55600":"Prefeitura","55601":"Câmara Municipal","88224":"PREVIRG"};
  const labels={todos:"Todos os registros",contratos:"Contratos",licitacoes:"Licitações",obras:"Obras públicas"};
  const kindLabel={contratos:"Contrato",licitacoes:"Licitação",obras:"Obra pública"};
  const tipo={C:"Contrato",V:"Convênio",ARP:"Ata de registro de preços",N:"Nota de empenho",F:"Termo de fomento",T:"Termo de colaboração",PCE:"Pregão eletrônico"};
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
  const date=s=>s?new Date(s.length===10?s+"T12:00:00-03:00":s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",...(s.length===10?{dateStyle:"short"}:{dateStyle:"short",timeStyle:"short"})}):"Não informado";
  const fmt=v=>Number.isFinite(v)?money.format(v):"Não informado";
  const pct=v=>Number.isFinite(v)?v.toLocaleString("pt-BR",{maximumFractionDigits:2})+"%":"Não informado";
  const safeLink=(v,label)=>{try{const u=new URL(v);if(u.protocol==="https:"&&u.hostname==="portal.tce.rs.gov.br"&&u.pathname==="/aplicprod/f")return '<a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';}catch(_){}return "";};
  let data,loading=false,page=0,filtered=[];
  const PAGE=20, facets=[["qYear","ano"],["qOrg","orgao"],["qSituation","situacao"]];
  function detail(r){return r.detalhe||{};}
  function groupList(){
    const selected=$q("qKind").value;
    return Object.entries(data.grupos||{}).filter(([key])=>{
      const kind=key.split(":")[0];
      return Object.hasOwn(kindLabel,kind)&&(selected==="todos"||kind===selected);
    });
  }
  function rowList(groups){return groups.flatMap(([key,g])=>(g.rows||[]).map(r=>({...r,consulta:key.split(":")[0]})));}
  function searchMatches(r){
    const search=norm($q("qSearch").value).trim(),d=detail(r);
    if(!search)return true;
    const reference=r.ano!=null?r.numero+"/"+r.ano:"";
    if(norm([r.numero,r.ano,reference,r.objeto,r.tipo,tipo[r.tipo],kindLabel[r.consulta],r.situacao,r.contrato,r.licitacao,r.empresa,r.cnpj,d.empresa,d.cnpj,d.modalidade,d.licitacao,d.nome].join(" ")).includes(search))return true;
    const digits=search.replace(/\D/g,"");
    return /^\d[\d./ -]+$/.test(search)&&!!digits&&String(d.cnpj||r.cnpj||"").includes(digits);
  }
  function facetValue(r,key){return String(r[key]??(key==="ano"?"sem-ano":""));}
  function matches(r){return searchMatches(r)&&facets.every(([id,key])=>!$q(id).value||facetValue(r,key)===$q(id).value);}
  function updateFacets(rows){
    const searched=rows.filter(searchMatches), selected={};
    // Preserve compatible selections, resolving invalid combinations before
    // rebuilding options. This keeps the search and other valid filters when
    // a category changes, without leaving stale values in another select.
    let candidates=searched;
    for(const [id,key] of facets){
      const previous=$q(id).value, compatible=previous?candidates.filter(r=>facetValue(r,key)===previous):[];
      selected[id]=compatible.length?previous:"";
      if(selected[id])candidates=compatible;
    }
    for(const [id,key] of facets){
      const el=$q(id);
      const opts=[...new Set(searched.filter(r=>facets.every(([other,otherKey])=>id===other||!selected[other]||facetValue(r,otherKey)===selected[other])).map(r=>facetValue(r,key)).filter(Boolean))];
      opts.sort((a,b)=>key==="ano"?a==="sem-ano"?1:b==="sem-ano"?-1:b.localeCompare(a):a.localeCompare(b,"pt-BR"));
      el.replaceChildren(new Option(id==="qSituation"?"Todas":"Todos",""),...opts.map(v=>new Option(key==="orgao"?(names[v]||v):v==="sem-ano"?"Ano não informado":v,v)));
      el.value=opts.includes(selected[id])?selected[id]:"";
    }
  }
  function stat(label,val,desc=""){return '<div class="kpi"><div class="label">'+esc(label)+'</div><strong>'+esc(val)+'</strong><small>'+esc(desc)+'</small></div>';}
  function field(label,val){return '<div><small>'+esc(label)+'</small><strong>'+esc(val)+'</strong></div>';}
  function row(r){
    const k=r.consulta,d=detail(r), title=k==="obras"?(d.nome||"Obra "+r.numero):((tipo[r.tipo]||d.modalidade||r.tipo||labels[k])+" "+r.numero+"/"+r.ano);
    let fields=[],meta=[];
    if(k==="contratos"){const pending="Aguardando coleta",hasDetail=!!d.coletado_em;fields=[field("Valor inicial",hasDetail?fmt(d.valor_inicial):pending),field("Valor atualizado",hasDetail?fmt(d.valor_atual):pending),field("Fim da vigência",hasDetail?date(d.termino):pending)];if(d.licitacao)meta.push("Licitação: "+d.licitacao);}
    if(k==="licitacoes"){fields=[field("Modalidade",d.modalidade||r.tipo||"Não informado"),field("Fase",d.fase||r.fase||"Não informado"),field("Abertura",date(d.abertura))];if(d.resultado)meta.push("Resultado: "+d.resultado);}
    if(k==="obras"){fields=[field("Valor inicial",fmt(r.valor_inicial)),field("Valor atualizado",fmt(d.valor_atual)),field("Valor medido",fmt(d.valor_medido)),field(d.execucao_fisica_metodo==="estimativa_medicoes"?"Execução física (estimada)":"Execução física (TCE)",d.execucao_fisica_metodo==="estimativa_medicoes"?pct(d.execucao_fisica_estimada):d.execucao_fisica_metodo==="oficial"?pct(d.execucao_fisica):"Não aferida"),field("Execução financeira",pct(d.execucao_financeira)),field("Término (informado)",date(r.termino))];if(r.contrato)meta.push(r.contrato);if(r.licitacao)meta.push(r.licitacao);}
    const company=d.empresa||r.empresa,cnpj=d.cnpj||r.cnpj;if(company)meta.push(company+(cnpj?" · CNPJ "+cnpj:""));
    const progressNote=k==="obras"?(d.execucao_fisica_metodo==="estimativa_medicoes"?"Estimativa ponderada pelo valor dos serviços medidos por quantidade, a preços iniciais; não é uma aferição física oficial.":d.execucao_fisica_metodo==="oficial"?"Percentual físico informado pelo TCE-RS.":"Percentual físico não aferido na fonte; zero isolado não comprova ausência de execução."):"";
    const details=d.coletado_em?((d.desatualizado?"Detalhe anterior à última alteração: ":"Detalhe coletado em ")+date(d.coletado_em)):"Detalhe individual ainda não coletado. Consulte o registro oficial enquanto a coleta é concluída.";
    return '<div class="sup-entry"><div class="sup-row-head"><b>'+esc(title)+'</b><strong>'+esc(r.situacao||"Situação não informada")+'</strong></div><div class="sup-meta">'+esc(kindLabel[k]+" · "+(names[r.orgao]||r.orgao)+(r.atualizado_fonte?" · Atualização na fonte: "+r.atualizado_fonte:""))+'</div><h4>'+esc(r.objeto||"Objeto não informado")+'</h4>'+(meta.length?'<div class="sup-meta">'+esc(meta.join(" · "))+'</div>':'')+'<div class="sup-values">'+fields.join("")+'</div>'+(progressNote?'<div class="sup-meta">'+esc(progressNote)+'</div>':'')+'<div class="sup-meta">'+esc(details)+'</div><div class="sup-links">'+[safeLink(r.link,"Registro oficial"),safeLink(d.link_contrato,"Contrato oficial"),safeLink(d.link_licitacao,"Licitação oficial")].filter(Boolean).join(" · ")+'</div></div>';
  }
  function render(){
    if(!data)return;
    const k=$q("qKind").value,groups=groupList(),rows=rowList(groups);updateFacets(rows);
    filtered=rows.filter(r=>matches(r)).sort((a,b)=>(b.ano||0)-(a.ano||0)||Number(b.numero)-Number(a.numero)||a.consulta.localeCompare(b.consulta)||a.id.localeCompare(b.id));
    const valid=filtered.filter(r=>r.detalhe&&!r.detalhe.desatualizado).length;
    const errors=groups.filter(([,g])=>g.status!=="ok");
    $q("qScope").textContent=(k==="todos"?"Contratos e licitações desde 2026; obras de todos os exercícios disponíveis.":k==="obras"?"Todas as obras disponibilizadas pela fonte, incluindo exercícios anteriores.":"Registros de 2026 em diante, inclusive retificações de exercícios anteriores.")+" Os filtros se ajustam aos registros disponíveis.";
    $q("qStatus").textContent=(errors.length?"Coleta parcial: "+[...new Set(errors.map(([key])=>names[key.split(":")[1]]||key.split(":")[1]))].join(", ")+". Bases anteriores preservadas. ":"")+"Última tentativa: "+date(data.tentativa_em)+".";
    const countDesc=k==="todos"?Object.keys(kindLabel).map(kind=>{const n=filtered.filter(r=>r.consulta===kind).length;return n.toLocaleString("pt-BR")+" "+(n===1?kindLabel[kind]:labels[kind]).toLowerCase();}).join(" · "):"Registros após filtros";
    $q("qKpis").innerHTML=stat(labels[k],filtered.length.toLocaleString("pt-BR"),countDesc)+stat("Com detalhe atualizado",valid.toLocaleString("pt-BR"),valid===filtered.length?"Todos os detalhes disponíveis":"Coleta progressiva");
    $q("qHeading").textContent=labels[k];$q("qCount").textContent=filtered.length.toLocaleString("pt-BR")+(filtered.length===1?" registro encontrado":" registros encontrados");
    const pages=Math.max(1,Math.ceil(filtered.length/PAGE));page=Math.min(page,pages-1);
    $q("qList").innerHTML=filtered.slice(page*PAGE,(page+1)*PAGE).map(row).join("")||'<p>Nenhum registro encontrado para os filtros selecionados.</p>';
    $q("qPages").replaceChildren();
    if(pages>1){
      const prev=document.createElement("button"),next=document.createElement("button"),counter=document.createElement("span");
      prev.className=next.className="btn";prev.textContent="Anterior";next.textContent="Próxima";counter.textContent=(page+1)+" / "+pages;
      prev.disabled=page===0;next.disabled=page>=pages-1;prev.onclick=()=>{page--;render();};next.onclick=()=>{page++;render();};$q("qPages").append(prev,counter,next);
    }
    $q("qExport").disabled=!filtered.length;
    $q("qSources").innerHTML=groups.map(([key,g])=>'<div class="sup-entry"><b>'+esc(labels[key.split(":")[0]]+" · "+(names[key.split(":")[1]]||key.split(":")[1]))+'</b><div class="sup-meta">'+esc((g.status==="ok"?"Coleta válida":"Falha na última tentativa")+" · "+(g.rows||[]).length+" registros · última lista válida: "+date(g.coletado_em)+(g.modo?" · consulta "+g.modo:""))+'</div></div>').join("");
    $q("qCatalog").innerHTML=Object.entries(data.catalogo||{}).sort().map(([slug,c])=>'<div class="sup-entry"><a target="_blank" rel="noopener noreferrer" href="https://dados.tce.rs.gov.br/dataset/'+esc(encodeURIComponent(slug))+'">'+esc(slug.replaceAll("-"," "))+'</a><div class="sup-meta">'+esc(c.status==="ok"?"Metadados alterados em: "+(c.metadados_alterados_em||"Não informado"):c.status==="sem_catalogo"?"Conjunto ainda não localizado no catálogo":"Consulta indisponível; metadados anteriores preservados")+'</div></div>').join("");
  }
  function clear(){$q("qKind").value="todos";for(const [id] of facets)$q(id).value="";$q("qSearch").value="";page=0;render();}
  $q("qClear").onclick=clear;$q("qKind").onchange=()=>{page=0;render();};
  for(const [id] of facets)$q(id).onchange=()=>{page=0;render();};
  $q("qSearch").oninput=()=>{page=0;render();};
  $q("qExport").onclick=()=>{
    const columns=["consulta","orgao","ano","numero","tipo","situacao","objeto","empresa","cnpj","valor_inicial","valor_atual","valor_medido","execucao_fisica","execucao_fisica_fonte","execucao_fisica_estimada","execucao_fisica_metodo","valor_base_execucao_fisica","valor_medido_precos_iniciais","medicoes_realizadas_quantidade","execucao_financeira","detalhe_coletado_em","detalhe_desatualizado","link","link_contrato","link_licitacao"];
    const cell=v=>'"'+String(v??"").replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
    const rows=filtered.map(r=>{const d=detail(r);return {...r,...d,consulta:kindLabel[r.consulta],orgao:names[r.orgao]||r.orgao,detalhe_coletado_em:d.coletado_em,detalhe_desatualizado:d.desatualizado??false};});
    const csv=[columns.join(";"),...rows.map(r=>columns.map(c=>cell(r[c])).join(";"))].join("\n");
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));a.download="rio-grande-"+$q("qKind").value+".csv";a.click();URL.revokeObjectURL(a.href);
  };
  document.querySelector('button[data-tab="procurement"]').addEventListener("click",async()=>{
    if(data||loading)return;loading=true;$q("qStatus").textContent="Carregando base Queryon…";
    try{const r=await fetch("data/queryon.json",{cache:"no-store"});if(!r.ok)throw Error();data=await r.json();render();}
    catch(_){$q("qStatus").textContent="Base Queryon ainda indisponível. Tente novamente após a próxima coleta.";data=null;}
    finally{loading=false;}
  });
})();
