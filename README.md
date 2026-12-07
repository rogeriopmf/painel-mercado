# Painel de mercado (versão nuvem)

Painel para celular (paisagem) com FIIs logísticos, câmbio, Selic/IPCA, NTN-B, previsão do tempo e notícias.
Roda sem PC: o GitHub Actions coleta os dados a cada 30 min e publica no GitHub Pages.

- Página: https://rogeriopmf.github.io/painel-mercado/
- Atualizar na hora: aba **Actions** > *Atualizar painel* > **Run workflow**.

## Onde mexer
- `build.py`: lista de FIIs (`FUNDS`, ticker → CNPJ da CVM), vencimentos da NTN-B (`NTNB_YEARS`),
  fontes de notícias (`FEEDS`) e filtro de real estate (`FILTRO`).
- `site/app.js` e `site/index.html`: visual.

## Fontes
Yahoo Finance (preço, dividendos, IFIX) · CVM Dados Abertos, informe mensal de FII (P/VP, PL, alavancagem) ·
AwesomeAPI (câmbio) · Banco Central SGS 432 e 13522 (Selic meta, IPCA 12m) · Tesouro Transparente (NTN-B, D-1) ·
Open-Meteo (tempo, direto do celular) · RSS de Brazil Journal, Metro Quadrado, Valor, Pipeline e Valor Investe.

Alavancagem = (obrigações por aquisição de imóveis + obrigações por securitização) ÷ PL.
Se uma fonte falhar, a seção mantém os dados da última publicação.
