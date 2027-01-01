# Rio Grande em Números

Portal independente de transparência municipal de Rio Grande/RS, desenvolvido com auxílio de inteligência artificial. Não é um portal oficial da Prefeitura.

## Fontes e metodologia
Consulta direta à API pública [SICONFI](https://apidatalake.tesouro.gov.br/docs/siconfi/) (IBGE 4315602): RREO Anexo 14, DCA Anexos I-C e I-E, RGF Anexos 01 e 02 do Executivo. Períodos acumulados nunca são somados; categorias anuais excluem operações intraorçamentárias. Valores em reais nominais. Empenhos e balancetes são obtidos dos arquivos do SIAPC/TCE-RS por órgão. O módulo de contratação consulta a [API Queryon](https://portal.tce.rs.gov.br/api/qonws/swagger-ui/index.html) por órgão (Prefeitura, Câmara e PREVIRG), para contratos e licitações desde 2019 e obras registradas no LicitaCon Obras. Usa paginação, atualização incremental com sobreposição de três dias e reconciliação semanal; os detalhes são enriquecidos progressivamente com orçamento limitado por execução, reservando parte da fila aos anos históricos. O catálogo CKAN monitora a existência e a data dos metadados dos conjuntos anuais do SIAPC, sem substituir o download. As listas e detalhes preservam a última coleta válida e nunca gravam a resposta bruta da API. Valores contratuais não são pagamentos. Identificações de pessoas físicas e dados pessoais desnecessários não são republicados.

## Executar localmente
Python 3, sem dependências externas:
```sh
python scripts/update.py
python -m http.server 8000 --directory site
```
Abra http://localhost:8000. Para complementar o histórico, execute `python scripts/update.py --historico`.

## Publicar
Em Settings → Pages, selecione **GitHub Actions** como origem. Em Actions, execute o workflow “Atualizar dados e publicar” (opcional: marcar histórico). A coleta principal ocorre às 06h17 (Brasília, 09h17 UTC), com contingências às 09h47, 12h17 e 18h17. As contingências são dispensadas somente após uma coleta completa do mesmo dia com execução e publicação bem-sucedidas. Empenhos do exercício anterior e do atual são consultados independentemente, sempre começando pelo anterior (2026 durante 2027). A falta de dados de 2027 não interrompe a atualização de 2026. Os relatórios faltantes ou inconsistentes não substituem a última versão validada. O painel distingue a última tentativa da última coleta completa; uma consulta válida pode retornar os mesmos valores.

## Privacidade
O repositório e o site são públicos. Não inclua credenciais, e-mails pessoais, chaves ou dados pessoais desnecessários.
