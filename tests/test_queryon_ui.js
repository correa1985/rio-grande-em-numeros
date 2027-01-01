const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");
const path = require("node:path");
const script=fs.readFileSync(path.join(__dirname,"../site/queryon.js"),"utf8");
const html=fs.readFileSync(path.join(__dirname,"../site/index.html"),"utf8");
function element(value=""){
  return { value,children:[],innerHTML:"",textContent:"",disabled:false,replaceChildren(...children){this.children=children;this.value=children[0]?.value??"";},append(...children){this.children.push(...children);}, click(){this.clicked=true;} };
}
function makeRow(id,numero,ano,orgao,situacao,objeto,detalhe={},extra={}){
  return {id,numero:String(numero),ano,orgao,situacao,objeto,detalhe:{coletado_em:"2027-01-01T10:00:00Z",...detalhe},...extra};
}
const data={tentativa_em:"2027-01-01T10:00:00Z",grupos:{
  "contratos:55600":{status:"erro",rows:[makeRow("a",12,2026,"55600","Vigente","Reforma da praça Tamandaré",{valor_inicial:1000,valor_atual:1000,cnpj:"11222333000181"},{tipo:"C"}),makeRow("b",13,2027,"55600","Vigente","Compra de material")]},
  "licitacoes:55601":{status:"ok",rows:[makeRow("c",9,2026,"55601","Encerrada","Serviços Tamandaré",{modalidade:"Pregão",fase:"Homologada"},{tipo:"PCE"})]},
  "obras:55600":{status:"erro",rows:[makeRow("d",42,2025,"55600","Em execução","Praça Tamandaré",{execucao_fisica_estimada:55.08,execucao_fisica_metodo:"estimativa_medicoes"},{contrato:"Contrato 12/2025",valor_inicial:10000}),makeRow("e",50,null,"55600","Em execução","Sem ano")]},
  "desconhecido:55600":{status:"ok",rows:[makeRow("f",51,2026,"55600","Vigente","Não deve aparecer")]}
},catalogo:{}};
async function boot(source=data){
  const fields={qKind:element("todos")};const get=id=>fields[id]??=element();let listener,blob,downloads=[],fetches=0;
  const glossary={};const context={glossary,document:{getElementById:get,querySelector(){return{addEventListener(type,f){listener=f;}}},createElement(type){const el=element();if(type==="a"){el.click=function(){downloads.push(this.download);};}return el;}},
    fetch:async()=>{fetches++;return{ok:true,json:async()=>source};},Option:function(text,value){this.text=text;this.value=value;},
    Intl,Date,URL:class extends URL{static createObjectURL(b){blob=b;return "blob:csv";}static revokeObjectURL(){}},Blob,console};
  vm.runInNewContext(script,context);await listener();
  const select=(id,value)=>{get(id).value=value;get(id).onchange()};const search=(v)=>{get("qSearch").value=v;get("qSearch").oninput()};
  return{get,select,search,glossary,getBlob:()=>blob,downloads,fetchCount:()=>fetches,activate:listener};
}
test("Todos é padrão; mistura os registros e os detalhes por categoria",async()=>{
  assert.match(html,/<select id="qKind"><option value="todos" selected>Todos<\/option>/);
  const b=await boot(),g=b.get;
  assert.equal(g("qCount").textContent,"5 registros encontrados");
  assert.match(g("qList").innerHTML,/Contrato · Prefeitura/);
  assert.match(g("qList").innerHTML,/Licitação · Câmara Municipal/);
  assert.match(g("qList").innerHTML,/Obra pública · Prefeitura/);
  assert.match(g("qList").innerHTML,/Execução física \(estimada\)/);
  assert.match(g("qList").innerHTML,/55,08%/);
  assert.match(g("qList").innerHTML,/Fim da vigência/);
  assert.match(g("qList").innerHTML,/Modalidade/);
  assert.match(g("qKpis").innerHTML,/2 contratos · 1 licitação · 2 obras públicas/);
  assert.equal((g("qStatus").textContent.match(/Prefeitura/g)||[]).length,1);
  assert.match(g("qSources").innerHTML,/Obras públicas · Prefeitura/);
  assert.ok(g("qYear").children.some(x=>x.text==="Ano não informado"));
  await b.activate();assert.equal(b.fetchCount(),1);
});
test("Busca é mantida ao trocar categoria, com facetas dinâmicas",async()=>{
  const b=await boot(),g=b.get;
  b.search("Tamandare");
  assert.equal(g("qCount").textContent,"3 registros encontrados");
  assert.deepEqual(g("qYear").children.map(x=>x.value),["","2026","2025"]);
  b.select("qYear","2026");b.select("qKind","obras");
  assert.equal(g("qSearch").value,"Tamandare");
  assert.equal(g("qYear").value,"");
  assert.deepEqual(g("qYear").children.map(x=>x.value),["","2025"]);
  assert.equal(g("qCount").textContent,"1 registro encontrado");
  b.select("qKind","licitacoes");
  assert.equal(g("qSearch").value,"Tamandare");
  assert.equal(g("qCount").textContent,"1 registro encontrado");
  assert.match(g("qList").innerHTML,/Homologada/);
  b.select("qKind","todos");
  assert.equal(g("qCount").textContent,"3 registros encontrados");
  b.search("semresultado");
  assert.match(g("qList").innerHTML,/Nenhum registro encontrado/);
  assert.equal(g("qExport").disabled,true);
  g("qClear").onclick();
  assert.equal(g("qKind").value,"todos");assert.equal(g("qSearch").value,"");assert.equal(g("qCount").textContent,"5 registros encontrados");
});
test("CSV unificado contém categoria, todos os resultados e links",async()=>{
  const b=await boot();b.search("Tamandaré");b.get("qExport").onclick();
  const csv=await b.getBlob().text();
  assert.match(csv,/consulta;orgao;/);assert.match(csv,/^"Contrato";/m);assert.match(csv,/^"Licitação";/m);assert.match(csv,/^"Obra pública";/m);assert.match(csv,/link_contrato;link_licitacao/);
  assert.equal(b.downloads[0],"rio-grande-todos.csv");
  assert.equal(csv.split("\n").length,4);
});
test("Pesquisa número/ano e CNPJ formatado",async()=>{
  const b=await boot();b.search("12/2026");assert.equal(b.get("qCount").textContent,"1 registro encontrado");b.search("11.222.333/0001-81");assert.equal(b.get("qCount").textContent,"1 registro encontrado");
});
test("Paginação conjunta limita a 20 cartões e exporta todos os resultados",async()=>{
  const source={...data,grupos:{"contratos:55600":{status:"ok",rows:Array.from({length:25},(_,i)=>makeRow(String(i),i,2026,"55600","Vigente","Contrato"))}}};
  const b=await boot(source),g=b.get;
  assert.equal((g("qList").innerHTML.match(/class="sup-entry"/g)||[]).length,20);
  assert.equal(g("qPages").children[1].textContent,"1 / 2");g("qPages").children[2].onclick();
  assert.equal((g("qList").innerHTML.match(/class="sup-entry"/g)||[]).length,5);
  g("qExport").onclick();assert.equal((await b.getBlob().text()).split("\n").length,26);
});

test("Os indicadores, campos e filtros possuem explicações específicas no glossário",async()=>{
  const b=await boot(),g=b.get;
  for(const topic of ["q_total","q_detalhes","q_valor_inicial","q_valor_atual","q_vigencia","q_modalidade","q_fase","q_abertura","q_fisica_estimada","q_financeira","q_termino_obra","q_situacao","q_objeto","q_coleta"]){
    assert.match(g("qKpis").innerHTML+g("qList").innerHTML,new RegExp('data-topic="'+topic+'"'));
    assert.equal(b.glossary[topic].length,2);
  }
  for(const topic of ["q_consulta","q_ano","q_orgao","q_situacao","q_busca","q_historico","q_fontes","q_catalogo"]){
    assert.ok(html.includes('data-topic="'+topic+'"')||html.includes('data-help-static="'+topic+'"'));
    assert.ok(b.glossary[topic]);
  }
  assert.match(g("qScope").textContent,/desde 2019/);
  assert.match(g("qScope").textContent,/histórica.*pendente/);
  assert.match(g("qSources").innerHTML,/histórico desde 2019 pendente/);
});
