# Verano — preparação Cloudflare

Este pacote contém o HTML atual da loja em `public/index.html`, um Worker API inicial e a migração SQL para Cloudflare D1.

## Estado importante
- O HTML atual ainda usa `localStorage` para catálogo, carrinho e pedidos demonstrativos. Ele ainda NÃO está integrado à API.
- O Worker fornece health check, login administrativo por segredo do servidor, listagem/cadastro básico de produtos e listagem de pedidos.
- O checkout continua sendo demonstrativo: não cria pedidos reais, não cobra pagamentos e não calcula frete.
- A senha `556677` não foi embutida no Worker nem deve ser colocada no repositório. Após criar o D1, configurar como segredo com `npx wrangler secret put ADMIN_PASSWORD`.
- Antes de produção, integrar o frontend aos endpoints, validar pedidos e estoque no servidor, adicionar rate limit/CSRF e gateway de pagamento.

## Recursos necessários
- Node.js LTS e Wrangler (`npm install -g wrangler`)
- Conta Cloudflare

## Próximos passos
1. Criar um banco D1 chamado `verano-db`.
2. Copiar o `database_id` retornado para `wrangler.toml`.
3. Executar `wrangler d1 migrations apply verano-db --remote`.
4. Configurar `ADMIN_PASSWORD` com `wrangler secret put ADMIN_PASSWORD`.
5. Publicar com `wrangler deploy`.

Não publique ainda como loja comercial: o frontend e o backend ainda precisam ser integrados e testados juntos.
