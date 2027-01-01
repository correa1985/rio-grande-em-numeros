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
  // Reutiliza o glossário e o diálogo de ajuda do painel principal.
  const qGlossary={
    q_overview:["Reúne os contratos, os procedimentos de licitação e as obras informados ao TCE-RS. São registros diferentes; uma obra pode estar vinculada a um contrato e a uma licitação.","Pesquise uma praça ou empresa em Todos para encontrar os registros relacionados. Não some valores de categorias diferentes: podem representar a mesma contratação."],
    q_consulta:["Escolhe a categoria de registros consultada. Contratos são instrumentos formalizados; licitações são procedimentos de contratação; obras são registros de acompanhamento da execução.","Todos pesquisa as três bases de uma vez. O mesmo empreendimento pode aparecer nas três categorias."],
    q_ano:["Filtra pelo ano do contrato ou da licitação. Para obras, o ano corresponde ao início da execução informado na lista da fonte.","Um contrato de 2023 pode continuar vigente em 2026. Um ano sem resultados não significa necessariamente ausência de contratações."],
    q_orgao:["Órgão municipal responsável pelo registro enviado ao TCE-RS, como Prefeitura, Câmara Municipal ou PREVIRG.","Uma licitação da Câmara aparece no órgão Câmara Municipal, mesmo que a empresa também tenha contratos com a Prefeitura."],
    q_situacao:["Situação administrativa informada na fonte. Os termos variam entre contratos, licitações e obras e podem estar desatualizados.","Vigente indica situação contratual; homologada indica uma fase da licitação; em execução indica situação da obra. Nenhuma dessas situações, isoladamente, comprova pagamento."],
    q_busca:["Pesquisa o objeto, as referências dos processos, o número e o ano, e o nome ou CNPJ de empresas quando disponíveis nos dados coletados.","Digite Tamandaré, saúde, um número como 8/2025 ou um CNPJ. A pesquisa ignora diferenças de maiúsculas e acentos."],
    q_total:["Quantidade de registros que atendem aos filtros selecionados, e não quantidade de despesas nem de empreendimentos únicos.","Uma licitação, o contrato resultante e sua obra são três registros possíveis da mesma contratação."],
    q_detalhes:["Quantidade de registros com dados individuais coletados e não marcados como desatualizados. As listas e os detalhes são consultados separadamente.","Um registro pode ter título e link oficial, mas ainda não ter valor ou datas importados. A coleta de detalhes antigos ocorre progressivamente."],
    q_contrato:["Instrumento firmado pelo órgão público para aquisição, serviço, obra ou outra obrigação. O número e o ano identificam o registro na fonte em conjunto com o órgão e o tipo.","Contrato 8/2025 é a referência do instrumento. Seu valor contratual não é o montante pago."],
    q_licitacao:["Procedimento de contratação informado ao tribunal, que pode incluir modalidades de competição ou processos de contratação direta.","Uma licitação pode resultar em um ou mais contratos, ou não resultar em contratação. O número e o ano identificam o procedimento no órgão, junto aos demais identificadores."],
    q_obra:["Registro de acompanhamento de obra ou serviço de engenharia informado ao LicitaCon Obras. Pode estar associado a um contrato e a uma licitação.","A obra pode ter medições, aditivos, prazos e situação de execução próprios. O registro não é uma vistoria independente do portal."],
    q_objeto:["Descrição do que o órgão pretende contratar ou executar, conforme o cadastro oficial.","Construção de uma UBS é o objeto da contratação; não informa, sozinho, os serviços medidos nem o que foi pago."],
    q_registro_meta:["Identifica a categoria, o órgão responsável e, quando disponível, a data de atualização registrada na fonte.","A data de atualização da fonte corresponde à alteração informada pelo sistema de origem, não ao dia em que o portal baixou o registro."],
    q_vinculos:["Referências de contratos, licitações e empresas vinculadas ao registro, quando disponíveis. O CNPJ identifica a pessoa jurídica; não republicamos CPF.","Uma obra pode mostrar o número do contrato, a licitação de origem e a empresa responsável. A ausência de um campo não prova que o vínculo não exista."],
    q_valor_inicial:["Valor original do instrumento ou da obra, antes das alterações contratuais posteriores.","Um contrato inicialmente firmado por R$ 100 mil tem esse valor inicial mesmo que receba aditivos depois. Não representa pagamento."],
    q_valor_atual:["Valor contratual atualizado informado pela fonte, que pode considerar acréscimos, supressões, reajustes e outras alterações aplicáveis.","Se um contrato de R$ 100 mil recebe acréscimo de R$ 20 mil, o valor atualizado pode chegar a R$ 120 mil. Não é o valor pago."],
    q_valor_medido:["Total monetário das medições da obra informado pelo TCE-RS. Mede serviços registrados nas medições, não necessariamente dinheiro efetivamente pago.","Medições de R$ 30 mil em uma obra de R$ 100 mil indicam serviços medidos nesse valor; para conferir pagamentos, consulte as despesas na etapa paga."],
    q_vigencia:["Data informada para o encerramento da vigência do contrato. Pode ser alterada posteriormente por prorrogação ou outro evento.","Um contrato vigente até dezembro pode ter pagamentos ou obrigações remanescentes depois da data. Não confunda vigência com conclusão física."],
    q_termino_obra:["Data de término da execução informada na lista oficial da obra. É uma referência de prazo e pode ser anterior às alterações mais recentes.","Uma obra com prazo vencido pode ainda estar em execução. Verifique os registros e aditivos oficiais antes de concluir que houve atraso."],
    q_modalidade:["Forma ou procedimento de contratação informado no cadastro da licitação, como pregão, concorrência, dispensa ou inexigibilidade.","A modalidade indica como o procedimento é conduzido. Não determina, sozinha, se houve irregularidade."],
    q_fase:["Etapa do procedimento registrada na fonte, como abertura, julgamento ou homologação, conforme o caso.","Uma licitação homologada não significa necessariamente que todos os contratos foram assinados ou pagos."],
    q_abertura:["Data informada para abertura do procedimento de licitação na fonte.","É uma referência do andamento do processo, não a data do pagamento ou da assinatura do contrato."],
    q_resultado:["Resultado informado na fonte, quando disponível, como o desfecho do procedimento.","O resultado de uma licitação pode indicar seu encerramento ou outra situação; confira o processo oficial para saber quais foram os fornecedores selecionados."],
    q_fisica_oficial:["Percentual de execução física informado pelo TCE-RS. Se o campo está zerado sem evidência que permita tratá-lo como aferido, o portal indica Não aferida.","0% na fonte pode ocorrer mesmo em obras já executadas. O portal não transforma esse zero em uma afirmação de que a obra não começou."],
    q_fisica_estimada:["Indicador estimado ponderado pelo valor das medições realizadas por quantidade a preços iniciais, dividido pelo valor inicial ajustado por acréscimos e supressões. Exclui reajustes e reequilíbrios.","R$ 30 mil em serviços medidos a preços iniciais, sobre R$ 100 mil de escopo contratual ajustado, resulta em 30% estimados. Não é vistoria nem aferição física oficial."],
    q_financeira:["Percentual financeiro informado no LicitaCon Obras, relativo aos valores medidos e ao valor contratual atualizado.","Uma obra com R$ 40 mil medidos e R$ 100 mil atualizados pode ter 40% de execução financeira. Não equivale ao percentual físico nem comprova que R$ 40 mil foram pagos."],
    q_coleta:["Data da coleta individual no portal. Quando o detalhe está desatualizado ou pendente, a informação disponível pode ser anterior à alteração na fonte.","A consulta pode falhar temporariamente e o portal preservar os dados da última coleta válida. Use o link oficial para conferir a informação atual."],
    q_fontes:["Mostra, por categoria e órgão, a situação das últimas consultas, a data da última lista válida e a quantidade de registros importados.","Coleta parcial significa que algum acesso à fonte falhou; os registros anteriores válidos são mantidos. Não significa que todos os dados foram atualizados."],
    q_catalogo:["Catálogo de Dados Abertos do TCE-RS (CKAN). Mostra informações sobre os conjuntos de dados e suas datas de metadados.","Uma alteração no catálogo não comprova que as despesas ou os contratos do município foram atualizados."],
    q_historico:["Contratos e licitações são pesquisados desde 2019, conforme a disponibilidade e a coleta de cada órgão; obras seguem a cobertura histórica do LicitaCon Obras.","A lista histórica pode existir antes de seus detalhes individuais. Se uma consulta falhar, o portal mantém a lista válida anterior e tenta novamente."]
  };
  if(typeof glossary!=="undefined")Object.assign(glossary,qGlossary);
  function qHelp(label,topic,value="",context=""){
    return '<button type="button" class="info-btn" aria-label="Entenda: '+esc(label)+'" aria-haspopup="dialog" data-topic="'+esc(topic)+'" data-label="'+esc(label)+'" data-value="'+esc(value)+'" data-context="'+esc(context)+'" title="Toque para entender">?</button>';
  }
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
  function stat(label,val,desc="",topic="q_total"){return '<div class="kpi"><div class="kpi-head"><div class="label">'+esc(label)+'</div>'+qHelp(label,topic,val,desc)+'</div><strong>'+esc(val)+'</strong><small>'+esc(desc)+'</small></div>';}
  function field(label,val,topic){return '<div><span class="q-field-head"><small>'+esc(label)+'</small>'+qHelp(label,topic,val)+'</span><strong>'+esc(val)+'</strong></div>';}
  function row(r){
    const k=r.consulta,d=detail(r), title=k==="obras"?(d.nome||"Obra "+r.numero):((tipo[r.tipo]||d.modalidade||r.tipo||labels[k])+" "+r.numero+"/"+r.ano);
    let fields=[],meta=[];
    if(k==="contratos"){const pending="Aguardando coleta",hasDetail=!!d.coletado_em;fields=[field("Valor inicial",hasDetail?fmt(d.valor_inicial):pending,"q_valor_inicial"),field("Valor atualizado",hasDetail?fmt(d.valor_atual):pending,"q_valor_atual"),field("Fim da vigência",hasDetail?date(d.termino):pending,"q_vigencia")];if(d.licitacao)meta.push("Licitação: "+d.licitacao);}
    if(k==="licitacoes"){fields=[field("Modalidade",d.modalidade||r.tipo||"Não informado","q_modalidade"),field("Fase",d.fase||r.fase||"Não informado","q_fase"),field("Abertura",date(d.abertura),"q_abertura")];}
    if(k==="obras"){fields=[field("Valor inicial",fmt(r.valor_inicial),"q_valor_inicial"),field("Valor atualizado",fmt(d.valor_atual),"q_valor_atual"),field("Valor medido",fmt(d.valor_medido),"q_valor_medido"),field(d.execucao_fisica_metodo==="estimativa_medicoes"?"Execução física (estimada)":"Execução física (TCE)",d.execucao_fisica_metodo==="estimativa_medicoes"?pct(d.execucao_fisica_estimada):d.execucao_fisica_metodo==="oficial"?pct(d.execucao_fisica):"Não aferida",d.execucao_fisica_metodo==="estimativa_medicoes"?"q_fisica_estimada":"q_fisica_oficial"),field("Execução financeira",pct(d.execucao_financeira),"q_financeira"),field("Término (informado)",date(r.termino),"q_termino_obra")];if(r.contrato)meta.push(r.contrato);if(r.licitacao)meta.push(r.licitacao);}
    if(k==="licitacoes"&&d.resultado)fields.push(field("Resultado",d.resultado,"q_resultado"));
    const company=d.empresa||r.empresa,cnpj=d.cnpj||r.cnpj;if(company)meta.push(company+(cnpj?" · CNPJ "+cnpj:""));
    const progressNote=k==="obras"?(d.execucao_fisica_metodo==="estimativa_medicoes"?"Estimativa ponderada pelo valor dos serviços medidos por quantidade, a preços iniciais; não é uma aferição física oficial.":d.execucao_fisica_metodo==="oficial"?"Percentual físico informado pelo TCE-RS.":"Percentual físico não aferido na fonte; zero isolado não comprova ausência de execução."):"";
    const details=d.coletado_em?((d.desatualizado?"Detalhe anterior à última alteração: ":"Detalhe coletado em ")+date(d.coletado_em)):"Detalhe individual ainda não coletado. Consulte o registro oficial enquanto a coleta é concluída.";
    const refTopic={contratos:"q_contrato",licitacoes:"q_licitacao",obras:"q_obra"}[k];
    const recordMeta=kindLabel[k]+" · "+(names[r.orgao]||r.orgao)+(r.atualizado_fonte?" · Atualização na fonte: "+r.atualizado_fonte:"");
    return '<div class="sup-entry"><div class="sup-row-head"><b class="with-help">'+esc(title)+qHelp(kindLabel[k],refTopic,title)+'</b><strong class="with-help">'+esc(r.situacao||"Situação não informada")+qHelp("Situação","q_situacao",r.situacao||"Não informada")+'</strong></div><div class="sup-meta with-help">'+esc(recordMeta)+qHelp("Tipo, órgão e atualização na fonte","q_registro_meta",recordMeta)+'</div><h4 class="with-help">'+esc(r.objeto||"Objeto não informado")+qHelp("Objeto","q_objeto",r.objeto||"Não informado")+'</h4>'+(meta.length?'<div class="sup-meta with-help">'+esc(meta.join(" · "))+qHelp("Referências e contratado","q_vinculos",meta.join(" · "))+'</div>':'')+'<div class="sup-values">'+fields.join("")+'</div>'+(progressNote?'<div class="sup-meta">'+esc(progressNote)+'</div>':'')+'<div class="sup-meta with-help">'+esc(details)+qHelp('Coleta do detalhe','q_coleta',details)+'</div><div class="sup-links">'+[safeLink(r.link,"Registro oficial"),safeLink(d.link_contrato,"Contrato oficial"),safeLink(d.link_licitacao,"Licitação oficial")].filter(Boolean).join(" · ")+'</div></div>';
  }
  function render(){
    if(!data)return;
    const k=$q("qKind").value,groups=groupList(),rows=rowList(groups);updateFacets(rows);
    filtered=rows.filter(r=>matches(r)).sort((a,b)=>(b.ano||0)-(a.ano||0)||Number(b.numero)-Number(a.numero)||a.consulta.localeCompare(b.consulta)||a.id.localeCompare(b.id));
    const valid=filtered.filter(r=>r.detalhe&&!r.detalhe.desatualizado).length;
    const errors=groups.filter(([,g])=>g.status!=="ok");
    const historicPending=groups.some(([key,g])=>!key.startsWith("obras:")&&g.ano_minimo!==2019);
    $q("qScope").textContent=(k==="todos"?"Contratos e licitações desde 2019; obras de todos os exercícios disponíveis.":k==="obras"?"Todas as obras disponibilizadas pela fonte, incluindo exercícios anteriores.":"Registros de 2019 em diante, inclusive retificações de exercícios anteriores.")+" Os filtros se ajustam aos registros disponíveis."+(historicPending?" A coleta histórica de um ou mais órgãos ainda está pendente.":"");
    $q("qStatus").textContent=(errors.length?"Coleta parcial: "+[...new Set(errors.map(([key])=>names[key.split(":")[1]]||key.split(":")[1]))].join(", ")+". Bases anteriores preservadas. ":"")+"Última tentativa: "+date(data.tentativa_em)+".";
    const countDesc=k==="todos"?Object.keys(kindLabel).map(kind=>{const n=filtered.filter(r=>r.consulta===kind).length;return n.toLocaleString("pt-BR")+" "+(n===1?kindLabel[kind]:labels[kind]).toLowerCase();}).join(" · "):"Registros após filtros";
    $q("qKpis").innerHTML=stat(labels[k],filtered.length.toLocaleString("pt-BR"),countDesc)+stat("Com detalhe atualizado",valid.toLocaleString("pt-BR"),valid===filtered.length?"Todos os detalhes disponíveis":"Coleta progressiva","q_detalhes");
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
    $q("qSources").innerHTML=groups.map(([key,g])=>'<div class="sup-entry"><b>'+esc(labels[key.split(":")[0]]+" · "+(names[key.split(":")[1]]||key.split(":")[1]))+'</b><div class="sup-meta">'+esc((g.status==="ok"?"Coleta válida":"Falha na última tentativa")+" · "+(g.rows||[]).length+" registros · última lista válida: "+date(g.coletado_em)+(!key.startsWith("obras:")?(g.ano_minimo===2019?" · histórico desde 2019 consultado":" · histórico desde 2019 pendente"):"")+(g.modo?" · consulta "+g.modo:""))+'</div></div>').join("");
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
