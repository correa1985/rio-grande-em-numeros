# Rio Grande em Números

Portal independente de transparência municipal de Rio Grande/RS, desenvolvido com auxílio de inteligência artificial. Não é um portal oficial da Prefeitura.

## Fontes e metodologia
Consulta direta à API pública [SICONFI](https://apidatalake.tesouro.gov.br/docs/siconfi/) (IBGE 4315602): RREO Anexo 14, DCA Anexos I-C e I-E, RGF Anexos 01 e 02 do Executivo. Períodos acumulados nunca são somados; categorias anuais excluem operações intraorçamentárias. Valores em reais nominais. A versão inicial valoriza dados declarados verificáveis; licitações, fornecedores e dados do TCE-RS são próximos passos.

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
