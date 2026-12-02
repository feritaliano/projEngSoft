# Prompts das correções do teste manual E2E (30/11/2026)

> O usuário testou a aplicação à mão no fim do S1+ e pediu correções. Código, banco e backend foram corrigidos na branch `fix/manual-e2e-corrections`, num PR único, com as decisões D65 a D68 registradas em `claude/contexto-projeto.md`. Este arquivo guarda o prompt do agente de UX/UI, que alinha o Figma e o handoff ao que foi entregue. Esse agente roda no chat do projeto no claude.ai.

## UX-3: Figma e handoff alinhados às correções do teste manual (UX/UI)
```
Agente: UX/UI. Tarefa UX-3, de 01/12 a 04/12/2026. Ela documenta o que já está implementado na branch fix/manual-e2e-corrections; o design não volta a ser discutido.

Leia:
- As decisões D65, D66, D67 e D68 em claude/contexto-projeto.md (seção 6) e as linhas de 30/11/2026 do histórico.
- claude/handoff-ux.md: linhas 14 e 134 (largura do conteúdo), 58, 60 e 113 (ⓘ e ordem de foco), 147, 151 e 161 (AppHeader e DerivedValueExplainer).
- claude/design-tokens.md.
- claude/microcopy.md: seções 13.2 e 13.4, onde o frontend acrescentou PORTFOLIO_TOTAL_PROFIT e o insumo realizedProfit.
- Figma 71YUqOEoUNi1HIPcLZd0qo.

Faça:

1. Tema (D65). No AppHeader, desktop e mobile:
   - Botão de ícone para alternar o tema, ao lado do menu do usuário. No mobile, fica ao lado de "Menu".
   - Ícone de lua no tema claro e de sol no escuro, com borda, 44 px no mobile e 38 px no desktop.
   - aria-label "Ativar tema escuro" e "Ativar tema claro".
   - Crie os ícones icon/Sol e icon/Lua, com 18 px e traço de 2 px, como os demais.
   - No handoff, registre que, sem escolha do usuário, o tema segue o sistema e que a escolha fica guardada no navegador.
   - Atualize as linhas do AppHeader nas tabelas de componentes e de acessibilidade.

2. Gatilho do "Como foi calculado" (C1):
   - O ⓘ deixou de ser o caractere Unicode e passou a ser o ícone "info_outline" do Material Icons (Apache 2.0), preenchido com currentColor, 18 px sobre viewBox 24, centralizado verticalmente no texto ao lado.
   - Crie o icon/Info e troque o gatilho do componente DerivedValueExplainer e das telas que o mostram.
   - O painel quebra o texto na própria largura e só rola na vertical: nenhuma linha sai do painel nem do bloco da Fórmula. Registre isso na linha do componente no handoff.

3. Detalhe da carteira (D66 e D68b). Refaça os frames do Resumo (claro, escuro, mobile, carregando):
   - Cartões do topo, nesta ordem: Patrimônio total (valor de mercado, com "Valor investido" embaixo), Lucro total (com sinal e tom, e embaixo "Variação" e "Lucro realizado", lado a lado a partir de 768 px e empilhados no mobile), Rentabilidade total, Rentabilidade 12 meses e Ativos em carteira.
   - Nenhum cartão do topo tem "Como foi calculado".
   - Tabela "Posições por classe", inclusive as encerradas e os cartões mobile: sem ⓘ em Preço médio, Custo total, Lucro realizado e Valor de mercado. Continuam com ⓘ: Variação s/ PM e % da carteira. A linha Total sai da tabela. Títulos e valores das colunas ficam centralizados, cada valor sob o seu título, também na tabela das encerradas; só a coluna Ativo (título e células) fica à esquerda.
   - Cartões Patrimônio e Rentabilidade acumulada:
     - com as duas tabelas de dados fechadas ou as duas abertas, os dois cartões têm a mesma altura;
     - com só uma aberta, só ela cresce, e o fundo da página aparece abaixo da outra.
     - Faça um frame do caso "uma aberta".
   - No handoff:
     - a linha 60 passa a dizer quais números não têm ⓘ por decisão (D66);
     - a ordem de foco da linha 113 perde o "Como foi calculado" dos indicadores e os ⓘ das quatro colunas.

4. Alocação por setor (D67):
   - No frame "Por setor", os FIIs aparecem pelo segmento: Papel, FOF, Logística, Shoppings, Varejo, Lajes Corporativas, Residencial, Hospital, Hotel, Educacional e Híbrido.
   - "Sem setor" fica só para quem não tem setor: ETF, renda fixa, cripto e os poucos FIIs sem informe na CVM.
   - Use exemplos da carteira "Longo prazo".

5. Layout em largura total (D68a):
   - O conteúdo ocupa a largura da janela, com margens de spacing/8 no desktop e spacing/4 no mobile, alinhado ao logo do AppHeader. Largura máxima de 1984 px com as margens (conteúdo até 1920 px), para telas muito largas.
   - Novo ponto de quebra xl = 1280 px, que já está no @theme do styles.css. Registre-o em design-tokens.md e na tabela de pontos de quebra do handoff (linha 134).
   - Lista de carteiras: um cartão por linha em qualquer largura (pedido do usuário). A partir de 1024 px, o cartão fica em uma linha, com os números à direita; abaixo disso, empilhado, com o nome da carteira legível.
   - Formulário de operação: formulário e resumo limitados a 1120 px.
   - Catálogo: a coluna Nome não trunca a partir de 1280 px.
   - Atualize a linha 14 do handoff ("conteúdo 1120 px").
   - Refaça os frames desktop de Lista, Detalhe, Formulário, Catálogo e Página do ativo em 1440 px com o layout novo.

6. Microcopy:
   - Revise a linha PORTFOLIO_TOTAL_PROFIT (13.4) e o insumo realizedProfit (13.2) que o frontend acrescentou. Ajuste o texto se for preciso, sem mudar as chaves.
   - Na seção 13.4, corrija a coluna "Onde aparece" dos formulaCode que perderam o ⓘ no Detalhe pela D66 (preço médio, custo total, lucro realizado e valor de mercado da linha): o Detalhe não mostra mais o painel deles.
   - Fórmula atual: "Lucro total = ganho ou perda não realizado + lucro realizado".

Pronto quando:
- Os frames do Figma e o handoff mostram exatamente o que está na branch: tema, ícone info, painel, Detalhe, setor dos FIIs e largura total, em claro, escuro e mobile.
- design-tokens.md tem o ponto de quebra xl.
- Não há mais "conteúdo 1120 px" nem "todo número tem ⓘ" sem a exceção da D66.
- A revisão de contraste e foco dos frames novos não tem pendência.
- Os links dos frames novos estão no handoff.

Não faça:
- Reabrir as decisões D65 a D68.
- Desenhar proventos: a parcela "Proventos" do Lucro total entra quando houver proventos (D68c).
- Mudar telas além do que essas decisões cobrem.

Prazo: 04/12/2026 (nada do S1 muda depois de 04/12).
```
