"use strict";
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const number=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const compact=v=>v==null?'—':(Math.abs(v)>=1e9?'R$ '+number.format(v/1e9)+' bi':Math.abs(v)>=1e6?'R$ '+number.format(v/1e6)+' mi':fmt.format(v));
const pct=v=>v==null?'—':number.format(v)+'%';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data,shownHistory=[];
/* Guia em linguagem simples: as explicações não alteram os dados de origem. */
const glossary={
 receita:['Receita realizada é o dinheiro que o município registrou como arrecadado no período, como impostos e repasses do Estado e da União.','Exemplo: quando alguém paga o IPTU, esse dinheiro entra na arrecadação. A receita não é o dinheiro que sobrou na conta bancária.'],
 empenhada:['É o dinheiro que a prefeitura já comprometeu para uma despesa. O empenho reserva parte do orçamento, mesmo que o serviço ainda não tenha sido feito.','Exemplo: a prefeitura reserva R$ 10 mil para comprar merenda. Isso não quer dizer que já pagou os R$ 10 mil.'],
 liquidada:['É o valor das despesas que já foram conferidas e reconhecidas como devidas. O bem foi entregue, o serviço prestado ou a obrigação foi comprovada.','Exemplo: a merenda chegou às escolas e a nota foi conferida. Agora a prefeitura deve pagar ao fornecedor.'],
 paga:['É o valor que efetivamente saiu dos cofres públicos para pagar as obrigações do período, no recorte do relatório.','Exemplo: a prefeitura transferiu o dinheiro ao fornecedor da merenda. Despesa empenhada, liquidada e paga são etapas do mesmo gasto; não devem ser somadas.'],
 bruto:['É tudo o que o município arrecadou antes de descontar as deduções que aparecem na declaração anual. Neste painel, não entram as operações entre órgãos do próprio município.','Exemplo: se o município arrecadou R$ 100 e há R$ 10 de deduções, a receita bruta é R$ 100.'],
 deducoes:['São valores retirados da receita bruta no cálculo oficial, como parcelas destinadas ao Fundeb (fundo da educação básica) e outras deduções.','Exemplo: de R$ 100 arrecadados, R$ 10 são deduções. Isso não significa que houve desperdício ou que esse dinheiro desapareceu.'],
 liquida:['É a arrecadação depois de retirar as deduções informadas na declaração anual. Não é o lucro da prefeitura.','Exemplo: R$ 100 de receita bruta menos R$ 10 de deduções = R$ 90 de receita líquida, antes dos demais gastos.'],
 diferenca:['É a arrecadação do período menos as despesas reconhecidas como devidas (liquidadas), no mesmo relatório.','Se o resultado for positivo, a receita foi maior que a despesa liquidada; se negativo, foi menor. Isso não é saldo bancário, lucro ou dinheiro disponível para gastar.'],
 previsao:['É quanto o município esperava arrecadar no ano, considerando as atualizações da previsão.','Exemplo: se a previsão é R$ 100 e já entraram R$ 75, foram arrecadados 75% do previsto.'],
 dotacao:['É o valor autorizado no orçamento para despesas, considerando as mudanças aprovadas durante o exercício.','Exemplo: se o orçamento autorizou R$ 100 para uma área, isso permite gastar até esse valor dentro das regras; não significa que o dinheiro já foi gasto.'],
 exec_receita:['Compara o dinheiro arrecadado até o período com toda a receita prevista no ano.','Exemplo: 75% significa que, de cada R$ 100 previstos, R$ 75 já foram arrecadados. Pode passar de 100% quando entra mais dinheiro que o previsto.'],
 exec_empenhada:['Compara o que já foi reservado para despesas com o total autorizado no orçamento.','Exemplo: 60% significa que, de cada R$ 100 autorizados, R$ 60 já foram comprometidos. Ainda não significa pagamento.'],
 exec_liquidada:['Compara o valor das obrigações já conferidas com o total autorizado no orçamento.','Exemplo: 50% significa que, de cada R$ 100 autorizados, R$ 50 já correspondem a bens, serviços ou obrigações reconhecidas.'],
 pessoal:['É a despesa total com pessoal do Poder Executivo no cálculo do relatório fiscal, incluindo remunerações e encargos, observadas as inclusões e exclusões oficiais.','O período é de 12 meses, não apenas o último quadrimestre. Não equivale simplesmente à soma dos salários do mês.'],
 pessoal_pct:['Mostra quanto da receita corrente líquida ajustada é comprometido com a despesa total de pessoal do Executivo.','Exemplo: 54% significa cerca de R$ 54 de despesa com pessoal para cada R$ 100 da receita usada nesse cálculo. Compare com os limites informados no relatório.'],
 rcl:['RCL significa Receita Corrente Líquida. É uma medida das receitas correntes dos últimos 12 meses, com as deduções e os ajustes definidos para o cálculo do limite de pessoal.','Ela funciona como base de comparação dos gastos com pessoal, e não como o saldo em caixa nem como toda a arrecadação anual.'],
 divida:['É a dívida consolidada depois das deduções financeiras previstas no cálculo oficial.','Se o número for negativo, as deduções superaram a dívida nesse cálculo. Isso não significa que a prefeitura não tenha obrigações ou que o valor esteja livre para gastar.'],
 alerta:['É a faixa de alerta para a proporção de gasto com pessoal, apresentada no relatório fiscal.','Ao atingir essa faixa, a situação merece atenção. Não é o mesmo que o limite máximo.'],
 prudencial:['É uma faixa de cautela antes do limite máximo de despesa com pessoal.','A Lei de Responsabilidade Fiscal prevê restrições quando essa faixa é ultrapassada. Não significa que toda despesa esteja irregular.'],
 maximo:['É o percentual máximo de despesa com pessoal do Poder Executivo em relação à receita ajustada, conforme o relatório fiscal.','Compare com o percentual efetivo. Estar acima exige acompanhamento e medidas conforme as regras fiscais; o indicador sozinho não identifica a causa.'],
 periodo:['Bimestre é um intervalo de dois meses. O relatório mostra tudo que ocorreu desde janeiro até o fim do bimestre escolhido.','Exemplo: 5º bimestre = janeiro a outubro; 6º bimestre = janeiro a dezembro. Não some os bimestres, pois os valores são acumulados.'],
 overview:['Mostra como o dinheiro público entrou e foi utilizado no período escolhido, segundo o relatório resumido de execução do orçamento (RREO).','As receitas e despesas referem-se ao período desde janeiro. O ano mais recente pode ainda não estar completo.'],
 comparacao:['Compara o dinheiro arrecadado com as três etapas das despesas: reservado, conferido e efetivamente pago.','As três etapas não são três gastos diferentes. Não some as barras de despesas.'],
 execucao:['Mostra que parte do orçamento anual já foi arrecadada, comprometida e conferida até o período selecionado.','100% representa o valor previsto ou autorizado. Valores menores em um ano ainda em andamento não indicam, por si só, problema.'],
 historico:['Compara os mesmos meses de anos diferentes, para não comparar um ano completo com apenas parte de outro.','Os valores estão em reais da época, sem correção pela inflação. Os partidos são aqueles pelos quais os titulares dos mandatos foram eleitos; o dado não atribui todos os resultados a uma só pessoa.'],
 anual:['Reúne o balanço de cada ano encerrado, com as origens da arrecadação e as áreas em que as despesas foram registradas.','Neste resumo anual, valores entre órgãos do mesmo município são excluídos para não contar o mesmo dinheiro duas vezes. O recorte é diferente do RREO.'],
 origem:['Divide a receita bruta anual conforme a origem do dinheiro. Cada percentual mostra a participação daquela origem no total bruto.','Exemplo: se os repasses são R$ 50 de uma arrecadação de R$ 100, representam 50% do total.'],
 destino:['Organiza as despesas do município conforme a finalidade pública, como saúde, educação e saneamento.','Escolha a etapa da despesa no filtro: empenhada, liquidada ou paga. Cada percentual indica a participação da área na despesa da etapa escolhida.'],
 fiscal:['Mostra indicadores do Relatório de Gestão Fiscal (RGF) do Executivo, usados no acompanhamento das contas públicas.','Alguns números abrangem os 12 meses encerrados no período. Não compare diretamente com uma soma anual do RREO ou da DCA.'],
 fiscal_chart:['Compara a proporção da despesa com pessoal com as faixas de alerta, prudencial e máxima do relatório.','O gráfico ajuda a identificar se o percentual está próximo das faixas legais. Leia as explicações de cada linha antes de interpretar.'],
 gestao:['Mostra o nome do titular eleito para o mandato e a legenda pela qual foi eleito, segundo o resultado da eleição do TRE-RS.','É informação histórica, não propaganda nem avaliação da gestão. Não contempla substituições temporárias ou eventuais mudanças posteriores de filiação. Um orçamento também pode ter decisões de gestões anteriores.'],
 'Impostos, Taxas e Contribuições de Melhoria':['Dinheiro arrecadado com tributos municipais, como IPTU, ISS e taxas previstas em lei.','Exemplo: o IPTU cobrado sobre um imóvel ajuda a financiar os serviços públicos da cidade.'],
 'Contribuições':['Receitas de contribuições específicas previstas em lei, inclusive receitas ligadas à previdência, quando aplicável.','Não são doações espontâneas. São valores registrados nessa categoria da prestação de contas.'],
 'Receita Patrimonial':['Ganhos relacionados a bens e recursos públicos, como aluguéis, rendimentos de aplicações e outras receitas patrimoniais.','Exemplo: juros recebidos de uma aplicação financeira autorizada.'],
 'Receita de Serviços':['Valores obtidos com serviços prestados pelo município ou por seus órgãos, quando há cobrança prevista.','Exemplo: uma tarifa por serviço público municipal.'],
 'Transferências Correntes':['Dinheiro recebido de outros governos ou entidades para as atividades públicas, incluindo repasses de impostos e fundos.','Exemplo: parcelas do FPM, ICMS ou recursos transferidos para saúde e educação.'],
 'Outras Receitas Correntes':['Receitas correntes que não se encaixam nas categorias principais, como algumas multas, restituições e indenizações.','Não são necessariamente impostos; o detalhe depende do registro contábil.'],
 'Operações de Crédito':['Dinheiro recebido por empréstimos ou financiamentos contratados pelo município.','É uma entrada de recursos que normalmente gera obrigação futura de pagar; não é arrecadação de impostos.'],
 'Alienação de Bens':['Receita recebida pela venda de bens públicos, conforme a legislação.','Exemplo: a venda de um veículo municipal que deixou de ser usado.'],
 'Transferências de Capital':['Dinheiro recebido de outros entes ou instituições para investimentos e outras finalidades de capital.','Exemplo: um repasse destinado à construção de uma unidade de saúde.'],
 'Outras Receitas de Capital':['Entradas de capital que não se encaixam nas demais categorias detalhadas.','Não representam, necessariamente, arrecadação recorrente.'],
 'Educação':['Despesas registradas para a educação, como escolas, creches, merenda, transporte escolar e pessoal da área.','O número é o total da função Educação no estágio de despesa escolhido.'],
 'Saúde':['Despesas para ações e serviços de saúde, como unidades básicas, medicamentos, atendimento e pessoal da saúde.','O número não informa sozinho quantas pessoas foram atendidas nem a qualidade do serviço.'],
 'Urbanismo':['Valores aplicados em urbanização e serviços urbanos, como conservação de vias, iluminação e espaços públicos, conforme o registro.','Uma obra ou serviço pode ser classificado em funções diferentes, dependendo da finalidade.'],
 'Saneamento':['Gastos classificados em saneamento, como abastecimento de água, esgotamento sanitário e outras ações do setor.','O valor inclui as despesas registradas pelo município nesta função, não todos os investimentos de outras empresas.'],
 'Assistência Social':['Gastos com proteção e apoio social a pessoas e famílias em situações de vulnerabilidade.','Exemplo: serviços de CRAS, acolhimento e programas de assistência.'],
 'Habitação':['Despesas vinculadas a moradia e políticas habitacionais.','Exemplo: ações de habitação de interesse social.'],
 'Encargos Especiais':['Despesas que não correspondem diretamente a um serviço à população, como determinadas parcelas de dívidas, transferências e outras obrigações financeiras.','Não é uma única despesa. É uma classificação contábil.'],
 'Trabalho':['Despesas com políticas de emprego, qualificação e apoio ao trabalhador.','Exemplo: programas de preparação para o trabalho.'],
 'Cultura':['Despesas com atividades culturais, patrimônio, bibliotecas, equipamentos e eventos culturais.','O valor corresponde à função Cultura registrada nas contas anuais.'],
 'Administração':['Gastos ligados ao funcionamento e à gestão da administração municipal, como atividades administrativas, planejamento e suporte.','Não corresponde necessariamente apenas ao gabinete do prefeito.'],
 'Transporte':['Despesas classificadas para infraestrutura e serviços de transporte.','Exemplo: ações municipais de mobilidade e infraestrutura de transporte, de acordo com a classificação.'],
 'Direitos da Cidadania':['Despesas em ações de garantia de direitos, inclusão e proteção da cidadania.','Exemplo: programas de promoção de direitos e combate à discriminação.'],
 'Comércio e Serviços':['Recursos destinados a ações de apoio ao comércio, serviços, turismo e atividades econômicas, conforme a classificação.','Não é o faturamento dos estabelecimentos comerciais.'],
 'Agricultura':['Despesas públicas para apoio à agricultura, produção rural e atividades do setor.','Exemplo: assistência ou programas de apoio ao produtor rural.'],
 'Segurança Pública':['Despesas municipais classificadas na função Segurança Pública.','Exemplo: ações da guarda municipal, quando registradas nessa função. Não é todo o gasto estadual em segurança na cidade.'],
 'Desporto e Lazer':['Despesas com esportes, lazer, projetos e espaços esportivos.','Exemplo: manutenção de equipamentos ou programas de atividades esportivas.'],
 'Gestão Ambiental':['Despesas de proteção ambiental, controle, conservação e recuperação do meio ambiente.','Exemplo: programas municipais de preservação e fiscalização ambiental.'],
 'Previdência Social':['Despesas classificadas em previdência, como aposentadorias, pensões e outras obrigações previdenciárias registradas.','Não significa somente salários de servidores que estão na ativa.'],
 'Legislativa':['Despesas registradas na função Legislativa, ligada ao funcionamento da Câmara Municipal e às suas atividades.','O indicador não é o salário de um vereador: representa o conjunto de despesas classificadas nessa função.']
};
Object.assign(glossary,{
 detalhe_pessoal:['Gastos classificados como pessoal e encargos sociais: remunerações, contribuições patronais, aposentadorias e pensões, quando registradas nessa área.','Não é apenas o dinheiro recebido pelos servidores. Também pode incluir encargos e benefícios previdenciários.'],
 detalhe_materiais:['Compra de materiais de consumo usados no dia a dia dos serviços públicos.','Exemplos: produtos de limpeza, material de escritório, combustível, materiais de manutenção e outros insumos. A base não separa todos os itens comprados.'],
 detalhe_servicos:['Contratação de serviços, consultorias, mão de obra terceirizada e outros serviços de pessoas físicas ou empresas, conforme o código contábil.','Exemplo: limpeza, vigilância, manutenção ou informática. Não é a folha de pagamento dos servidores.'],
 detalhe_obras:['Despesas registradas no elemento obras e instalações.','Exemplo: construção ou reforma de escolas, postos de saúde ou outras instalações. Nem todo gasto relacionado a uma obra fica nesse elemento.'],
 detalhe_equipamentos:['Compra de equipamentos e materiais permanentes, que têm uso duradouro.','Exemplo: computadores, máquinas, móveis e veículos.'],
 detalhe_transferencias:['Recursos registrados como repasses, contribuições ou auxílios a outros governos, entidades, consórcios ou instituições, de acordo com a classificação contábil.','Exemplo: repasse para uma instituição executar uma atividade pública. O valor não identifica sozinho o uso final do dinheiro.'],
 detalhe_distribuicao:['Compra de materiais, bens ou serviços para distribuição gratuita, conforme o elemento de despesa.','Exemplo: itens comprados para entregar à população. O total não identifica quais produtos foram adquiridos.'],
 detalhe_beneficios:['Benefícios e auxílios identificados nos elementos contábeis, fora do grupo pessoal e encargos.','Exemplo: auxílio-alimentação, transporte ou benefícios a pessoas, conforme a classificação.'],
 detalhe_divida:['Pagamentos e compromissos de juros, encargos e amortização do principal da dívida pública.','Amortizar é devolver parte do valor emprestado. O estágio escolhido indica se o valor foi reservado, conferido ou pago.'],
 detalhe_viagens:['Diárias, passagens e despesas de locomoção previstas nesses elementos contábeis.','Exemplo: deslocamento de um servidor em atividade oficial. A categoria não informa quem viajou.'],
 detalhe_investimentos_financeiros:['Gastos classificados como inversões financeiras, como aquisição de determinados ativos ou imóveis já em utilização, participação em empresas e outras operações previstas na classificação.','Não é o mesmo que obras e instalações nem o rendimento de aplicações financeiras.'],
 detalhe_anteriores:['Despesas de exercícios anteriores reconhecidas no orçamento do ano selecionado, fora dos grupos de pessoal, dívida e inversões financeiras.','Exemplo: uma obrigação de um ano anterior reconhecida posteriormente, conforme as regras contábeis.'],
 detalhe_outros:['Demais elementos da despesa não incluídos nas categorias simplificadas acima.','Podem incluir tributos, indenizações e outros gastos. Não significa despesa sem identificação na fonte oficial.'],
 detalhe:['Mostra de que tipo são os gastos registrados dentro de cada área. A classificação usa os códigos de natureza e elemento de despesa dos balancetes do TCE-RS.','A soma dos tipos é o total do TCE-RS, sem operações internas entre os órgãos. Quando esse total difere do SICONFI, mostramos os dois valores separadamente.']
});
const topicFor={
 'Receitas realizadas':'receita','Receita':'receita','Despesas empenhadas':'empenhada','Empenhada':'empenhada','Despesa empenhada':'empenhada',
 'Despesas liquidadas':'liquidada','Liquidada':'liquidada','Despesa liquidada':'liquidada',
 'Despesas pagas':'paga','Paga':'paga','Despesa paga':'paga','Receita bruta realizada':'bruto','Deduções':'deducoes','Receita líquida':'liquida',
 'Arrecadado / previsão atualizada':'exec_receita','Empenhado / dotação atualizada':'exec_empenhada','Liquidado / dotação atualizada':'exec_liquidada',
 'Despesa total com pessoal':'pessoal','Pessoal / RCL ajustada':'pessoal_pct','RCL ajustada':'rcl','Dívida consolidada líquida':'divida','Limite de alerta':'alerta','Limite prudencial':'prudencial','Limite máximo':'maximo'
};
const helpButton=(label,topic=topicFor[label]||label,value='',context='')=>'<button type="button" class="info-btn" aria-label="Entenda: '+esc(label)+'" aria-haspopup="dialog" data-topic="'+esc(topic)+'" data-label="'+esc(label)+'" data-value="'+esc(value)+'" data-context="'+esc(context)+'" title="Toque para entender">?</button>';
function openHelp(btn){
 const {topic,label,value,context}=btn.dataset;
 const entry=glossary[topic]||['Este valor pertence à categoria indicada no relatório oficial.','O percentual mostra sua participação no total do painel. Consulte a metodologia para entender o recorte e as etapas das despesas.'];
 $('helpTitle').textContent=label;
 $('helpValue').hidden=!value;$('helpValueText').textContent=value;
 $('helpMeaning').textContent=entry[0];$('helpExample').textContent=entry[1]||'';
 $('helpContext').hidden=!context;$('helpContext').textContent=context;
 $('helpDialog').showModal();
}
document.addEventListener('click',e=>{const btn=e.target.closest('button[data-topic]');if(btn)openHelp(btn)});
$('helpClose').addEventListener('click',()=>$('helpDialog').close());
$('helpDone').addEventListener('click',()=>$('helpDialog').close());
$('helpDialog').addEventListener('click',e=>{if(e.target===$('helpDialog')){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close()}});
document.querySelectorAll('[data-help-static]').forEach(el=>{const label=el.textContent;el.classList.add('with-help');el.insertAdjacentHTML('beforeend',helpButton(label,el.dataset.helpStatic))});
const mandates=[
 {start:2017,end:2020,name:'Alexandre Lindenmeyer',party:'PT',full:'Partido dos Trabalhadores',logo:'partido-pt.png',election:'https://resultados.tre-rs.jus.br/eleicoes/2016/1turno/RS88153.html'},
 {start:2021,end:2024,name:'Fábio Branco',party:'MDB',full:'Movimento Democrático Brasileiro',logo:'partido-mdb.png',election:'https://resultados.tre-rs.jus.br/eleicoes/2020/426/RS88153.html'},
 {start:2025,end:2028,name:'Darlene Pereira',party:'PT',full:'Partido dos Trabalhadores',logo:'partido-pt.png',election:'https://resultados.tre-rs.jus.br/eleicoes/2024/619/RS88153.html'}
];
function mandate(y){return mandates.find(m=>Number(y)>=m.start&&Number(y)<=m.end)}
function partyLogo(m){return '<img class="party-logo" src="'+m.logo+'" alt="" width="40" height="40">'}
function renderMandate(id,y){
 const m=mandate(y);
 $(id).innerHTML=m?'<div class="mandate-identity">'+partyLogo(m)+'<div><small>Mandato de '+m.start+' a '+m.end+' · Partido da eleição</small><strong>'+esc(m.name)+' <span class="party-text">· '+esc(m.party)+'</span></strong><span class="mandate-full">'+esc(m.full)+'</span></div></div><div class="mandate-actions"><a href="'+m.election+'" target="_blank" rel="noopener noreferrer">Resultado no TRE-RS</a>'+helpButton('Gestão municipal no ano','gestao')+'</div>':'<div><small>Gestão municipal</small><strong>Mandato ainda não conferido</strong></div>';
}
function historyMandate(x){
 const m=mandate(x.ano);
 return '<div class="history-head"><b>'+x.ano+'</b>'+(m?'<a class="history-party" href="'+m.election+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(m.name+' — '+m.full+'; resultado da eleição no TRE-RS')+'">'+partyLogo(m)+'<span>'+esc(m.name)+' <b>· '+esc(m.party)+'</b></span></a>':'<span class="history-party">Mandato não conferido</span>')+'</div>';
}

const stageNames={empenhada:'Empenhada',liquidada:'Liquidada',paga:'Paga'};
function options(id,arr,preferred){const el=$(id);el.innerHTML=arr.map(([v,t])=>'<option value="'+esc(v)+'">'+esc(t)+'</option>').join('');if(arr.some(x=>String(x[0])===String(preferred)))el.value=preferred;}
const kpi=(label,v,note='',warning=false)=>'<div class="kpi '+(warning?'warning':'')+'"><div class="kpi-head"><div class="label">'+esc(label)+'</div>'+helpButton(label,topicFor[label]||label,typeof v==='number'?fmt.format(v):v,note)+'</div><strong title="'+esc(typeof v==='number'?fmt.format(v):v)+'">'+esc(typeof v==='number'?compact(v):v)+'</strong><small>'+esc(note)+'</small></div>';
function bar(label,value,max,klass='',detail='',tooltip=fmt.format(value)){const width=max>0?Math.max(0,Math.min(100,value/max*100)):0;return '<div class="bar-row"><div class="bar-label"><span class="bar-term"><span>'+esc(label)+'</span>'+helpButton(label,topicFor[label]||label,tooltip,detail&&detail!==tooltip?detail:'')+'</span><b title="'+esc(tooltip)+'">'+esc(detail||compact(value))+'</b></div><div class="track" aria-hidden="true"><div class="fill '+klass+'" style="width:'+width+'%"></div></div></div>';}
function timeline(){
 const y=Number($('year').value), b=Number($('period').value), r=data.rreo[y+'-'+b];
 if(!r)return;
 renderMandate('overviewMandate',y);
 $('periodDesc').textContent='Janeiro a '+['','fevereiro','abril','junho','agosto','outubro','dezembro'][b]+' de '+y+' · RREO, Anexo 14';
 $('overviewKpis').innerHTML=kpi('Receitas realizadas',r.receita,'Arrecadação acumulada')+kpi('Despesas empenhadas',r.empenhada,'Compromissos do exercício')+kpi('Despesas liquidadas',r.liquidada,'Obrigações verificadas')+kpi('Despesas pagas',r.paga,'Desembolsos do exercício');
 const max=Math.max(r.receita,r.empenhada,r.liquidada,r.paga);
 $('comparison').innerHTML=bar('Receita',r.receita,max)+bar('Empenhada',r.empenhada,max,'blue')+bar('Liquidada',r.liquidada,max,'blue')+bar('Paga',r.paga,max,'blue');
 $('compareNote').innerHTML='Receita menos despesa liquidada: <b>'+esc(fmt.format(r.receita_menos_liquidada))+'</b>. Esta diferença não representa saldo em caixa. '+helpButton('Receita menos despesa liquidada','diferenca',fmt.format(r.receita_menos_liquidada));
 $('execution').innerHTML=bar('Arrecadado / previsão atualizada',r.receita,r.previsao,'',pct(100*r.receita/r.previsao))+bar('Empenhado / dotação atualizada',r.empenhada,r.dotacao,'blue',pct(100*r.empenhada/r.dotacao))+bar('Liquidado / dotação atualizada',r.liquidada,r.dotacao,'blue',pct(100*r.liquidada/r.dotacao))+'<div class="budget-notes"><div>Previsão: <b>'+fmt.format(r.previsao)+'</b>'+helpButton('Previsão anual','previsao',fmt.format(r.previsao))+'</div><div>Dotação: <b>'+fmt.format(r.dotacao)+'</b>'+helpButton('Dotação atualizada','dotacao',fmt.format(r.dotacao))+'</div></div>';
 shownHistory=Object.values(data.rreo).filter(x=>x.bimestre===b).sort((a,b)=>a.ano-b.ano);
 const top=Math.max(...shownHistory.flatMap(x=>[x.receita,x.liquidada]));
 $('history').innerHTML=shownHistory.map(x=>'<div class="history-row">'+historyMandate(x)+[['Receita',x.receita,''],['Liquidada',x.liquidada,'blue']].map(([n,v,cls])=>'<div class="hist-line"><span>'+n+'</span><div class="track"><div class="fill '+cls+'" style="width:'+v/top*100+'%"></div></div><strong title="'+esc(fmt.format(v))+'">'+compact(v)+helpButton(n+' em '+x.ano,topicFor[n],fmt.format(v),'Até o '+b+'º bimestre de '+x.ano)+'</strong></div>').join('')+'</div>').join('');
}
function yearChanged(){let y=Number($('year').value);const periods=Object.values(data.rreo).filter(x=>x.ano===y).sort((a,b)=>b.bimestre-a.bimestre);options('period',periods.map(x=>[x.bimestre,x.bimestre+'º bimestre']),periods[0]?.bimestre);timeline()}
function expenseDetail(x,a,stage){
 const dataset=data.detalhamento?.[a.ano], f=dataset?.funcoes?.[x.codigo];
 if(!dataset)return '<p class="detail-unavailable">Detalhamento ainda não coletado para este ano.</p>';
 if(!f)return '<p class="detail-unavailable">Sem registros detalhados do TCE-RS para esta área.</p>';
 const total=f.total[stage], gap=x[stage]-total;
 const same=Math.abs(gap)<.005;
 const rows=f.grupos.filter(g=>g[stage]!==0).sort((a,b)=>b[stage]-a[stage]);
 const content=rows.length?rows.map(g=>{
  const v=g[stage], share=total>0?pct(v/total*100):'—', width=total>0?Math.max(0,Math.min(100,v/total*100)):0;
  return '<div class="detail-item"><div class="detail-item-head"><span class="detail-term">'+esc(g.nome)+helpButton(g.nome,'detalhe_'+g.id,fmt.format(v),stageNames[stage]+' · '+x.nome+' · '+a.ano)+'</span><strong title="'+esc(fmt.format(v))+'">'+esc(compact(v))+'<small>'+esc(share)+'</small></strong></div><div class="track detail-track" aria-hidden="true"><div class="fill" style="width:'+width+'%"></div></div><button class="sup-drill" data-sup-year="'+esc(a.ano)+'" data-sup-area="'+esc(x.codigo)+'" data-sup-group="'+esc(g.id)+'" data-sup-stage="'+esc(stage)+'">Ver finalidades, credores e empenhos →</button></div>';
 }).join(''):'<p class="detail-unavailable">Não há valores nessa etapa no arquivo detalhado.</p>';
 const sources=dataset.fontes.map(f=>'<a href="'+esc(f.url)+'" target="_blank" rel="noopener noreferrer">'+esc(f.nome)+' (CSV)</a>').join(' · ');
 const status=same?'<div class="detail-match">✓ O total confere com o número acima.</div>':'<div class="detail-difference"><b>Atenção: valores de fontes diferentes</b><span>Total SICONFI: '+esc(fmt.format(x[stage]))+'</span><span>Total TCE-RS: '+esc(fmt.format(total))+'</span><span>Diferença (SICONFI menos TCE-RS): '+esc(fmt.format(gap))+'</span><span>A distribuição abaixo mostra apenas os registros do TCE-RS, sem tentar repartir a diferença.</span></div>';
 return '<details class="expense-details"><summary><span class="detail-summary-text">Ver tipos de gasto</span><span class="detail-chevron" aria-hidden="true">⌄</span></summary><div class="expense-detail-body"><div class="detail-heading"><span>'+esc(stageNames[stage]+' · '+x.nome+' · '+a.ano)+'</span>'+helpButton('Tipos de gasto','detalhe',fmt.format(total))+'</div><div class="detail-total"><small>Total detalhado no TCE-RS</small><strong>'+esc(fmt.format(total))+'</strong></div>'+status+'<div class="detail-items">'+content+'</div><p class="detail-source">Fonte: TCE-RS / SIAPC, balancete de dezembro, sem operações intraorçamentárias. Percentuais sobre o total detalhado. Categorias simplificadas; não são itens individuais. Coleta: '+esc(new Date(dataset.coletado_em).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}))+'<br>'+sources+'</p></div></details>';
}
function annual(){const a=data.dca[$('annualYear').value];if(!a){$('annualKpis').textContent='Sem dados anuais validados.';return}const stage=$('stage').value;
 renderMandate('annualMandate',a.ano);
 $('annualKpis').innerHTML=kpi('Receita bruta realizada',a.receita_bruta,'Sem intraorçamentárias')+kpi('Deduções',a.deducoes,'Fundeb e outras deduções')+kpi('Receita líquida',a.receita_liquida,'Receita bruta menos deduções')+kpi('Despesa '+stageNames[stage].toLowerCase(),a[stage],'Sem intraorçamentárias');
 $('revenue').innerHTML=a.receitas.map(x=>bar(x.nome,x.valor,a.receita_bruta,'',compact(x.valor)+' · '+pct(100*x.valor/a.receita_bruta))).join('');
 $('expenseDesc').textContent=stageNames[stage]+' · funções orçamentárias. Abra cada área para ver os tipos de gasto.';
 $('expenses').innerHTML=[...a.funcoes].sort((a,b)=>b[stage]-a[stage]).map(x=>'<div class="expense-function">'+bar(x.nome,x[stage],a[stage],'blue',compact(x[stage])+' · '+pct(100*x[stage]/a[stage]))+expenseDetail(x,a,stage)+'</div>').join('');
}
function fiscal(){let f=data.rgf[$('fiscalPeriod').value];if(!f){$('fiscalKpis').textContent='Sem relatório fiscal validado.';return}const above=f.pessoal_pct>f.limite_pct;
 $('fiscalKpis').innerHTML=kpi('Despesa total com pessoal',f.pessoal,'12 meses encerrados no período')+kpi('Pessoal / RCL ajustada',pct(f.pessoal_pct),above?'Acima do limite máximo':'Conforme limite máximo',above)+kpi('RCL ajustada',f.rcl_ajustada,'Base de cálculo do limite')+(f.divida_liquida!=null?kpi('Dívida consolidada líquida',f.divida_liquida,'Valor líquido, não dívida bruta'):'');
 const max=Math.max(65,f.pessoal_pct,f.limite_pct);
 $('fiscalLimits').innerHTML=bar('Pessoal / RCL ajustada',f.pessoal_pct,max,above?'orange':'',pct(f.pessoal_pct),pct(f.pessoal_pct))+bar('Limite de alerta',f.alerta_pct,max,'blue',pct(f.alerta_pct),pct(f.alerta_pct))+bar('Limite prudencial',f.prudencial_pct,max,'blue',pct(f.prudencial_pct),pct(f.prudencial_pct))+bar('Limite máximo',f.limite_pct,max,'blue',pct(f.limite_pct),pct(f.limite_pct));
}
document.querySelectorAll('nav button').forEach(btn=>btn.addEventListener('click',()=>{document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b===btn));document.querySelectorAll('.panel').forEach(p=>p.hidden=p.id!==btn.dataset.tab)}));
$('year').addEventListener('change',yearChanged);$('period').addEventListener('change',timeline);$('annualYear').addEventListener('change',annual);$('stage').addEventListener('change',annual);$('fiscalPeriod').addEventListener('change',fiscal);
$('export').addEventListener('click',()=>{const cols=['ano','bimestre','receita','previsao','dotacao','empenhada','liquidada','paga'];const csv=[cols.join(';'),...shownHistory.map(r=>cols.map(k=>String(r[k]).replace('.',',')).join(';'))].join('\n');const u=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='rio-grande-rreo.csv';a.click();URL.revokeObjectURL(u)});
Promise.all([fetch('data/dashboard.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Dados indisponíveis');return r.json()}),fetch('detalhamento-base.json',{cache:'no-store'}).then(r=>r.ok?r.json():{}).catch(()=>({}))]).then(([d,seed])=>{d.detalhamento={...seed,...d.detalhamento};data=d;
 const coleta=d.coleta_status;
 const localDate=v=>v?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Ainda não registrada';
 $('updated').textContent=coleta?'Última tentativa: '+localDate(coleta.tentativa_em)+' · Última coleta completa: '+localDate(coleta.ultima_completa_em)+' · Tesouro: '+localDate(d.atualizado_em):'Última coleta: '+localDate(d.atualizado_em);
 const years=[...new Set(Object.values(d.rreo).map(x=>x.ano))].sort((a,b)=>b-a);if(!years.length)throw Error('Nenhum RREO validado');
 options('year',years.map(y=>[y,y]),years[0]);yearChanged();
 const ay=Object.keys(d.dca).sort().reverse();options('annualYear',ay.map(y=>[y,y]),ay[0]);annual();
 const fq=Object.entries(d.rgf).sort((a,b)=>b[0].localeCompare(a[0]));options('fiscalPeriod',fq.map(([k,f])=>[k,f.ano+' · '+f.quadrimestre+'º quadrimestre']),fq[0]?.[0]);fiscal();
 if(d.avisos?.length){$('error').hidden=false;$('error').textContent='Alguns relatórios não puderam ser validados na última coleta. As últimas versões válidas permanecem disponíveis.'}
}).catch(e=>{$('error').hidden=false;$('error').textContent='Não foi possível carregar o painel: '+e.message;$('updated').textContent='Dados indisponíveis'});

