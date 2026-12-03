# Folha certa - CEBM

Aplicativo web em português para gerar cartões-resposta, gabaritos e provas e corrigir avaliações em lote. O processamento dos arquivos acontece no navegador.

## Executar localmente

Na raiz do repositório, rode `python3 -m http.server 8000 --directory docs` e abra http://localhost:8000.

## Corrigir avaliações

Gere e imprima os cartões em A4. Digitalize a página inteira ou cada cartão cortado, sempre com as quatro marcas de alinhamento visíveis e envie o PDF ou as imagens na aba **Corretor em lote**, junto com o gabarito. Revise marcações ambíguas antes de exportar os resultados.

Os IDs numéricos de 2 a 6 dígitos usam bolhas. Identificações longas ou alfanuméricas pré-preenchidas pela planilha usam QR. Selecione o mesmo número de alternativas e o mesmo formato de página no gabarito e nos cartões.
