# Plano de Padronização Visual para Monitores 1366×768 (Desktop Menor)

**Status:** Analisado e aguardando decisão/execução futura  
**Data do registro:** 16/12/2026  
**Objetivo:** Eliminar o aspecto "inchado" e apertado em monitores desktop antigos (< 19", resolução máxima `1366×768`), garantindo proporção visual consistente entre telas `1366×768` e `1920×1080` (Full HD), **sem afetar layouts de impressão (A4, Carta, recibos e certificados)**.

---

## 1. Diagnóstico do Estado Atual

1. **Escala base fixa (`16px` / `1rem`):**  
   Fontes, espaçamentos, botões, inputs, cards e modais usam a escala padrão do navegador. Em `1366×768` — onde barra do Windows + abas/barra do navegador deixam apenas ~`625px` a `645px` de altura útil — todos os elementos parecem grandes demais na janela.
2. **Menu lateral fixo de `280px` no desktop (`src/components/Sidebar.tsx`, `src/components/Layout.tsx`):**  
   Acima de `1024px` (`lg`), o menu permanece sempre aberto com `280px` fixos sem opção de recolhimento para modo ícones. Restam apenas ~`1.030px` de área útil descontando paddings e scrollbar.
3. **Telas divididas (Master-Detail) em `Students.tsx` e `Classes.tsx`:**  
   Além dos `280px` do menu esquerdo, o painel lateral direito consome `380px` a `420px` (`lg:w-[380px] xl:w-[420px]`), deixando a área principal com ~`600px` de largura. Além disso, usam `lg:h-[calc(100vh-4.5rem)]`, apertando a rolagem vertical em telas baixas.
4. **Breakpoint `xl` (`1280px`) tratado como monitor grande:**  
   Como `1366px >= 1280px`, o Tailwind aplica regras de monitor amplo (`xl:`) mesmo com a área interna real de trabalho próxima de `1030px`.
5. **Cabeçalhos duplos no topo (`Navbar.tsx` `h-16` + `PageHeader.tsx`):**  
   Consomem ~`135px` de altura fixa antes do conteúdo útil.

---

## 2. Soluções Propostas (Modulares)

### Opção A — Escala Proporcional Automática + Seletor de Densidade (Maior Impacto)
- Ajustar a escala base (`html` `font-size` dentro de `@media screen` em `src/index.css`) apenas para viewports desktop menores (ex.: largura `<= 1440px` ou altura `<= 820px`, excluindo mobile se desejado ou ajustando por faixa: ex. `13.5px`–`14px` ≈ `85%–88%`), mantendo `16px` (`100%`) em `Full HD` (`1920×1080`) e telas maiores.
- **Proteção obrigatória de impressão:** garantir que `@media print` e todos os portais/folhas A4, Carta, recibos, extratos e certificados mantenham `16px` / medidas físicas (`mm`/`pt`) intactas, sem herdar redução de tela.
- Opcionalmente oferecer um seletor de densidade salvo no usuário/navegador (`Automático` | `Compacto (HD)` | `Padrão (Full HD)`).

### Opção B — Menu Lateral Recolhível no Desktop (Modo Ícones)
- Adicionar toggle no `Sidebar.tsx` / `Layout.tsx` para alternar entre **Expandido (`280px` ou `248px` em HD)** e **Recolhido (~`68px`, apenas ícones com tooltips)**.
- Persistir preferência no `localStorage` (com opção de iniciar recolhido ou mais estreito em telas `<= 1400px`).
- Libera ~`210px` imediatos de largura útil para tabelas, lançamentos financeiros, relatórios e fichas.

### Opção C — Refino para Telas Baixas e Painéis Duplos
- Reduzir altura do `Navbar` (`h-16` → `h-12`/`h-14`) e paddings do `PageHeader` em telas com altura `<= 800px` (`max-height: 820px`).
- Em larguras até `1400px`, estreitar ou recolher por padrão os painéis laterais de listagem em `Students.tsx` e `Classes.tsx` (`380px`–`420px` → ~`300px`–`320px` ou botão/sensor retrátil).
- Revisar telas densas (ex.: `Treasury`/Caixa e Bancos, `Contributions`, `Reports`) para evitar estouro horizontal em `1366×768`.

---

## 3. Como Retomar Este Assunto no Futuro

Em qualquer nova conversa, basta enviar uma mensagem dizendo, por exemplo:
- *"Vamos retomar o plano de adaptação para telas 1366x768 que deixamos salvo"*  
- ou especificar a combinação desejada: *"Implemente as opções A e B do plano de escala 1366x768"* (ou *"A + B + C"*).
