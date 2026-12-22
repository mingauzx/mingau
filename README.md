# Mingau Community / PATHS

Bot independente para a comunidade de **mingauvlr**. Não compartilha código, banco de dados nem credenciais com Ember Veil.

## Funcionalidades

- Dashboard em português com login Discord OAuth2 (PKCE); acesso exige a permissão **Gerenciar Servidor** no servidor informado.
- VODs: botão e formulário, uma inscrição ativa por membro, fila FIFO, publicação no fórum, aviso por DM e no tópico ao chamar, conclusão e cancelamento.
- Twitch: Helix a cada 60 segundos, título, categoria, thumbnail e botão de assistir; menção opcional; atualização e encerramento no mesmo anúncio. Estado persistente para evitar repetições; um envio de resultado incerto nunca é repetido automaticamente.
- Criador de mensagens **Components V2**: containers, cor, textos Markdown, separadores, galeria de imagem e até cinco botões de link. Prévia e edição de mensagens publicadas pelo dashboard. O editor não aceita JSON arbitrário nem botões personalizados executáveis.
- OBS: duas fontes Navegador, mostrando nick e elo da VOD atual em fundo transparente.
- Boas-vindas, cargo automático opcional, contador de membros, advertências, timeout, kick, ban, registro de ações, antispam por frequência opcional.
- PostgreSQL para configurações, fila, sessões do dashboard, histórico de mensagens e estado Twitch.

## Identificadores

- Application / Client ID: `1584977367124811798`
- Guild ID: `1584974815486415019`
- Twitch: `mingauvlr`

## Configuração no Discord

1. No [Developer Portal](https://discord.com/developers/applications/1584977367124811798), na aba Bot, habilite **Server Members Intent**. Message Content e Presence não são necessários.
2. Em OAuth2, inclua `https://SEU-DOMINIO/auth/callback` nos Redirects. Use exatamente a URL pública do serviço + esse caminho.
3. Instale o bot no servidor com os escopos `bot` e `applications.commands`. Conceda somente as permissões necessárias: Visualizar Canal, Enviar Mensagens, Ler Histórico, Incorporar Links, Anexar Arquivos, Enviar Mensagens em Tópicos; Gerenciar Cargos (cargo automático), Moderar Membros, Expulsar Membros e Banir Membros apenas se for usar essas funções. No fórum, conceda permissões para publicar e responder. O cargo do bot precisa estar acima dos cargos que ele pode moderar/atribuir. Não é necessário dar Administrador.
4. O painel de VOD é uma mensagem em canal de texto, por exemplo `como-funciona`. O canal `enviar-vod` deve ser um Fórum. O bot cria as postagens nele. Se o fórum exigir tags, crie uma tag pública.
5. No dashboard, selecione os canais e cargos e salve. Em **Análises de VOD**, publique o painel e a fila. Em **Twitch**, ative os anúncios e escolha o canal.

## Railway

Crie um projeto **separado** do Ember Veil, com um serviço GitHub deste repositório e um PostgreSQL. Use uma réplica do serviço, sem sleep/serverless e com rede pública para o dashboard. A aplicação usa a porta fornecida por Railway e o healthcheck `/health` (Discord conectado + banco acessível).

Variáveis do serviço (nunca coloque valores reais no GitHub):

| Variável | Valor |
|---|---|
| DISCORD_TOKEN | Token da aba Bot |
| DISCORD_CLIENT_ID | 1584977367124811798 |
| DISCORD_CLIENT_SECRET | Client Secret da aba OAuth2 |
| DISCORD_GUILD_ID | 1584974815486415019 |
| DATABASE_URL | Referência Railway ao PostgreSQL (ex.: ${{Postgres.DATABASE_URL}}) |
| PUBLIC_URL | HTTPS do domínio público, sem caminho |
| SESSION_SECRET | Segredo aleatório de pelo menos 32 caracteres |
| OBS_KEY | Outro segredo aleatório base64url de pelo menos 32 caracteres |
| TWITCH_CLIENT_ID | Client ID de um app em https://dev.twitch.tv/console/apps |
| TWITCH_CLIENT_SECRET | Client Secret do app Twitch |

As credenciais Twitch são opcionais até ativar o monitoramento. Gere os dois segredos independentes, por exemplo executando duas vezes `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` no seu PC. Não compartilhe o OBS_KEY nem os links de overlay. Para rotacioná-lo, atualize o OBS_KEY no Railway e as duas fontes OBS.

### Primeiro acesso

Com `ALLOW_INITIAL_SETUP=true` e credenciais do Discord incompletas, o serviço só oferece uma página de espera e a verificação do PostgreSQL. Nesse estado `/health` informa `mode: setup` e `discord: false`. A API, o login, o OBS e o bot ficam desativados. Depois de preencher DISCORD_TOKEN e DISCORD_CLIENT_SECRET e aplicar as alterações, o serviço inicia normalmente e o healthcheck exige a conexão com o Discord. Remova ALLOW_INITIAL_SETUP após a ativação para exigir credenciais em toda inicialização.

## Comandos

- `/vod enviar` · `/vod fila` (todos).
- `/vod painel` (Gerenciar Servidor).
- `/vod proximo` · `/vod concluir id` · `/vod cancelar id` (staff configurada ou permissão Gerenciar Mensagens/Servidor).
- `/mod avisar membro motivo`, `/mod timeout membro motivo minutos`, `/mod kick membro motivo`, `/mod ban membro motivo`. Valida permissões específicas e hierarquia. Advertência é persistida no histórico de moderação; DM pode estar desativada.

## Desenvolvimento e testes

Node.js 22.12+ e PostgreSQL. Copie `.env.example` para `.env`, preencha somente localmente e use:

```sh
npm ci
npm run check
npm test
node --env-file=.env src/index.js
```

Em desenvolvimento, `PUBLIC_URL=http://localhost:3000` é permitido; cadastre esse redirect no Discord. Não use HTTP em produção. GitHub Actions executa os testes em push/PR.

## Limites operacionais e privacidade

- O bot é single-guild. Dashboard é acessível apenas para quem possui Gerenciar Servidor, verificado a cada operação.
- O servidor Discord e a Twitch ainda precisam de teste real com credenciais. Não compartilhe tokens. A fila usa uma transação no banco para impedir duas análises simultâneas.
- O fórum é uma visualização da fila: se faltar permissão ou se o envio falhar, a VOD permanece registrada no dashboard com status de erro. Não há tentativa automática de postagem ambígua; staff pode criar o tópico manualmente. Uma falha em DM não impede a análise.
- Reinícios não apagam a fila. Em envio Twitch ambíguo, o bot busca o marcador nas mensagens recentes, não anuncia de novo por precaução; a próxima transmissão poderá ser anunciada normalmente. Alterações na configuração dos canais só afetam novas mensagens. O log de antispam é por frequência, não análise de conteúdo.
- Não cole informações sensíveis na VOD/descrição. Os links e campos são exibidos no fórum e podem aparecer na transmissão. A fila conserva até 200 análises finalizadas/canceladas e 150 registros recentes; o histórico do Discord é independente.
- Components V2 usa `IS_COMPONENTS_V2`; mensagens desse tipo não misturam embeds tradicionais com containers. A prévia é aproximada, a formatação final é do Discord.

## Referências técnicas

- https://docs.discord.com/developers/components/overview
- https://docs.discord.com/developers/topics/oauth2
- https://dev.twitch.tv/docs/api/reference/#get-streams
