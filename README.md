# Verano — integração Cloudflare (etapa de backend)

Este pacote preserva o HTML atual e prepara o Worker API com Cloudflare D1.

## Configurado
- `wrangler.toml` com o Database ID informado pelo usuário.
- Migração `0002_product_data.sql` para preservar os campos adicionais do catálogo.
- API pública `GET /api/products`.
- Criação de pedido `POST /api/orders` com validação básica de estoque e preço calculado no servidor.
- Login administrativo via segredo `ADMIN_PASSWORD`, sessão com token aleatório e hash armazenado no D1.
- Rotas administrativas para listar/criar/editar/excluir produtos e listar pedidos.

## Importante: ainda não é lançamento comercial
O HTML em `public/index.html` ainda contém partes demonstrativas e usa `localStorage` para catálogo/carrinho e painel. O próximo passo é integrar a interface a estas rotas e testar o fluxo inteiro. Não anuncie nem receba pedidos reais ainda. Pagamento e frete não estão integrados.

## Aplicação das migrações
O D1 já recebeu a migração 0001 manualmente no painel. Aplique apenas a nova migração 0002:
`npx wrangler d1 migrations apply verano-db --remote`

Se usar o comando de migração completo, confirme que o histórico de migrations reconhece a 0001 antes de executar para evitar tentativa duplicada.

## Segredo administrativo
Depois de conectar o repositório e antes do deploy, configure:
`npx wrangler secret put ADMIN_PASSWORD`
Informe `556677` no prompt local do Wrangler. Nunca coloque a senha em `wrangler.toml`, HTML ou GitHub.

## Deploy
O Worker usa `run_worker_first = ["/api/*"]` para encaminhar as rotas API ao Worker e servir o HTML por Assets.
