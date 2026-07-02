# ROADMAP — Fork "minha-versao"

Lista de features planejadas para o fork. Mantido em português, conforme
combinado com o autor do fork. Ver `CLAUDE.md` para regras gerais do
projeto (arquitetura, testes, comandos).

## Convenções

- **Molde**: qual `Execution`/padrão existente em `src/core/execution/`
  serve de referência mais próxima para a implementação.
- **Status**: `Planejado` → `Em design` → `Em implementação` → `Concluído`.
- Valores numéricos (custo, range, bônus, cooldown) ficam em aberto até a
  implementação (Etapa 8+); o roadmap fixa a _mecânica_, não os números.

---

## 1. Aviação (Aeroporto + Avião de Defesa + Anti-Aérea + Avião Bombardeiro)

**Status:** Em implementação (1.1 concluída na Etapa 8; 1.2 concluída na
Etapa 9; 1.3–1.4 ainda em design)

Feature composta em quatro partes interdependentes. Os aviões só fazem
sentido com o aeroporto (que os produz) e a anti-aérea (que os combate).

### 1.1 Aeroporto (`UnitType.Airport`)

**Status: Concluída (Etapa 8).** Custo: base 150_000, dobrando por unidade
construída, teto 1_000_000 (`Config.ts`, `costWrapper`); construção em 50
ticks; upgradable (nível = futuro número de slots de avião, ainda não
consumido — ver 1.2). Ícone próprio no menu de construção e no mapa
(atlas WebGL ganhou uma 7ª coluna via `scripts/add-airport-icon.mjs`).
`airportRange()`/círculo de alcance ficou de fora de propósito — só faz
sentido junto da Etapa 9 (posicionamento de avião).

- Estrutura terrestre, mesmo padrão de `Factory`/`Port`: custo escalonado
  por quantidade construída, `constructionDuration`, `upgradable: true`.
- **Molde de custo/upgrade:** `Config.ts` caso `UnitType.City`/`Factory`
  (linhas ~381-403).
- Cada nível do aeroporto libera **+1 slot de avião** (nível 1 → 1 slot,
  nível 2 → 2 slots, ...).
  - **Molde de capacidade por nível:** `Port.level()` usado como
    capacidade de cura de navios em `WarshipExecution.isPortFullOfHealing`
    ([WarshipExecution.ts:486-489](src/core/execution/WarshipExecution.ts#L486)).
- Possui um **range de ação fixo** (círculo preto no mockup): delimita a
  área onde os aviões daquele aeroporto podem ser posicionados. Fora
  desse círculo não é possível estacionar um avião daquele aeroporto.

### 1.2 Avião

**Status: Concluída (Etapa 9).** `UnitType.Airplane` implementado como
unidade construída pelo fluxo padrão de estrutura (`ConstructionExecution`,
50 ticks), sem barra de vida (`hasHealth() === false`, preparado para a
Anti-Aérea abater em 1 hit numa etapa futura). Custo linear via
`costWrapper()`: 100_000 base + 20_000/unidade, sem teto. Validação de
posicionamento é 100% geométrica (sem "aeroporto pai" armazenado): um
tile só é válido se estiver dentro de `airportRange()` (45) de um
Aeroporto ativo do dono com vaga livre — vaga = nº de aviões ativos
dentro do alcance daquele aeroporto menor que `level()` (nível 1 → 1
slot, nível 2 → 2 slots...). Bônus de defesa aplicado em
`Config.attackLogic()` como bloco independente do `DefensePost`
(`airplaneDefenseRange()` = 20, `airplaneDefenseBonus()` = 3x,
`airplaneSpeedBonus()` = 2x — somam com o bônus do `DefensePost` quando
o tile está nos dois alcances). Reposicionamento via intent
`move_airplane` (`MoveAirplaneExecution`, molde de
`MoveWarshipExecution`), interação de clique-seleciona-depois-clica-move
no cliente (não drag-and-drop literal — redução de escopo da v1).
Correção necessária: como o avião fica fora do grupo `Structures` (evita
efeitos colaterais de nuke/aliança), `AirplaneExecution.tick()` faz sua
própria checagem de perda de território (o loop genérico de
`PlayerExecution.ts` só cobre `Structures`), e `RadialMenuElements.ts`
ganhou 2 patches pontuais para reconhecer o avião no botão de delete e
no menu radial rápido.

- Objetivo: retardar o avanço de tropas inimigas (não é uma unidade de
  patrulha autônoma como o Warship).
- **Posicionamento manual** pelo jogador, dentro do range do aeroporto
  dono do slot. Uma vez posicionado, fica parado (não há IA de
  movimento/patrulha como o `WarshipExecution.patrol()`).
  - **Molde de intent de posicionamento:** `MoveWarshipExecution`
    (define um `patrolTile` via clique do jogador) — aqui adaptado para
    um "tile de estacionamento" fixo em vez de um centro de patrulha.
- Possui **range próprio, menor que o do aeroporto** (círculo vermelho
  no mockup).
- **Efeito de defesa:** tropas inimigas que tentam conquistar um tile
  dentro do range do avião sofrem um bônus de defesa multiplicativo,
  igual ao mecanismo já usado pelos bunkers de defesa (`DefensePost`).
  - **Molde exato:** `Config.attackLogic()`
    ([Config.ts:564-608](src/core/configuration/Config.ts#L564)) já
    aplica `mag *= defensePostDefenseBonus()` e
    `speed *= defensePostSpeedBonus()` quando o tile conquistado está no
    `defensePostRange()` de um `DefensePost` do defensor. O avião
    reaproveita esse mesmo bloco: se o tile também estiver dentro do
    range de um avião do defensor, aplica um segundo multiplicador
    (`mag *= planeDefenseBonus()`, `speed *= planeSpeedBonus()`).
  - **Decidido:** os bônus de `DefensePost` e do avião **se somam**
    (multiplicativo) quando o mesmo tile está nos dois ranges ao mesmo
    tempo — não há exclusividade entre as duas defesas.
  - Não existe "metralhar tropas soltas": tropas só são consumidas
    tile a tile durante a conquista (`AttackExecution.ts:306-320`), não
    como entidade separada no mapa — por isso o bônus multiplicativo é
    o único mecanismo compatível com a arquitetura atual sem reescrever
    o modelo de exército.
- **Decidido:** o avião padrão (o descrito nesta seção) é o **avião de
  defesa**. É **abatido imediatamente** por uma anti-aérea inimiga em
  range — não tem barra de vida/dano gradual, é abate em um único
  acerto (mais simples que replicar o sistema de `health` genérico:
  o "shell" da anti-aérea chama `unit.delete()` diretamente ao acertar,
  igual o `SAMMissileExecution` faz com warheads de MIRV, em vez de
  subtrair dano aos poucos).
  - Ao ser abatido, o slot do aeroporto correspondente fica livre de
    novo. Reconstruir o avião nesse slot deve custar gold de novo
    (mesmo padrão de qualquer estrutura destruída) — **a confirmar na
    Etapa 8**.
- **Reposicionamento (UI):** o jogador seleciona o avião já posicionado
  e arrasta com o mouse dentro do range do aeroporto (drag-and-drop
  contido no círculo preto) — diferente do clique único usado pelo
  Warship pra mudar `patrolTile`. É um detalhe de client-side
  (`src/client`), mas o **intent/schema** que valida "novo tile está
  dentro do range do aeroporto dono" segue o mesmo formato de intent do
  `MoveWarshipExecution` (posição alvo validada pelo core).
- **Tipos de avião:** o avião de defesa acima é o "padrão"/primeiro
  tipo. Outros tipos (ex.: ofensivo) ficam em aberto pra decidir depois.
  Pode ser um único `UnitType.Airplane` com uma variante interna (como
  o Warship usa `warshipState()`), ou tipos separados se as regras
  divergirem muito.
- **Custo (reconstrução após abate):** reaproveita `costWrapper()`
  ([Config.ts:468-487](src/core/configuration/Config.ts#L468)) — a
  mesma função já usada por `City`/`SAMLauncher`/etc. `numUnits` ali é
  `min(unitsOwned, unitsConstructed)`, ou seja, um avião abatido some
  da contagem automaticamente. Isso já dá de graça o comportamento
  pedido: se há 3 aviões ativos e um é abatido, o próximo construído
  volta a custar o preço da "3ª posição", não da "4ª" — nenhum
  mecanismo novo é necessário, só usar `costWrapper` normal.
  - **Fórmula decidida:** linear, `custo = base + incremento * numUnits`.
  - **Valores são só exemplo/placeholder** (ex.: base 100k, incremento
    20k → 100k, 120k, 140k, 160k...) — valor fixo real fica **a decidir
    na Etapa 8**, junto dos outros números da feature.

### 1.3 Anti-Aérea (`UnitType.AntiAir`)

- Estrutura estática **separada do `SAMLauncher`** (que só mira
  `AtomBomb`/`HydrogenBomb`/`MIRVWarhead` com predição de trajetória
  balística — não se aplica a aviões, que não seguem trajetória fixa).
- **Molde:** `DefensePostExecution` — já tem o esqueleto pronto
  (range fixo, cooldown, dispara projétil contra o alvo mais próximo em
  range), só falta reativar/adaptar a lógica de seleção de alvo
  (atualmente comentada em
  [DefensePostExecution.ts:56-98](src/core/execution/DefensePostExecution.ts#L56))
  para mirar `UnitType.Airplane` inimigo em vez de navios.
- **Efeito do acerto:** como o avião é abatido em um único acerto (sem
  barra de vida gradual, ver 1.2), o projétil da anti-aérea **não** deve
  reusar o dano gradual do `ShellExecution` (`modifyHealth(-damage)`,
  pensado pra navios com health). Em vez disso, ao acertar um
  `UnitType.Airplane`, chama `target.delete()` diretamente — mesmo
  padrão que o `SAMMissileExecution` usa pra eliminar mísseis
  interceptados.

### 1.4 Avião Bombardeiro

- Função: vetor de entrega alternativo para `AtomBomb`/`HydrogenBomb`
  (**não** para `MIRV` — MIRV continua exclusivo do Silo). O avião
  carrega e lança a mesma explosão/magnitude que o míssil convencional
  já tem hoje (`nukeMagnitudes()`), só muda o meio de transporte.
- **Pré-requisito de construção:** só pode ser construído se existir um
  `MissileSilo` do jogador dentro do range de um `Aeroporto`.
  - **Molde:** `PlayerImpl.nukeSpawn()`
    ([PlayerImpl.ts:1388-1427](src/core/game/PlayerImpl.ts#L1388)) já
    faz uma checagem parecida — busca o Silo mais próximo disponível
    (`bestSilo`) antes de liberar o lançamento de um míssil normal. Pro
    Bombardeiro, adiciona a condição extra: esse Silo precisa estar
    dentro do range de algum `Airport` do jogador.
- **Unidade reutilizável** (diferente do avião de defesa, que é
  posicionado e fica parado): construir o Bombardeiro é um custo à
  parte do custo da bomba. Cada lançamento subsequente só cobra o preço
  da bomba (`AtomBomb`/`HydrogenBomb`, valores já existentes) — **não**
  cobra o avião de novo, a menos que ele seja abatido em pleno voo. Se
  abatido, precisa reconstruir pagando o custo do avião outra vez.
- **Slot compartilhado:** ocupa o mesmo pool de slots do avião de
  defesa (1.2) — nível do aeroporto = capacidade total de aviões
  estacionados, mistura livre entre defesa e bombardeiro. Não há
  contagem de capacidade separada por tipo.
- **Cooldown próprio:** independente do cooldown do Silo. O Silo pode
  disparar um míssil normal e, separadamente, o Bombardeiro pode fazer
  sua própria sortida, cada um no seu próprio ritmo — precisa de um
  cooldown por unidade de avião (padrão parecido com
  `missileTimerQueue()`/`SiloCooldown()`, mas rastreado no avião, não
  no silo).
- **Interceptação — só Anti-Aérea, nunca SAM:** essa é a principal
  diferença em relação ao míssil convencional. O `SAMLauncherExecution`
  hoje filtra alvos por `[UnitType.AtomBomb, UnitType.HydrogenBomb]`
  ([SAMLauncherExecution.ts:114-134](src/core/execution/SAMLauncherExecution.ts#L114));
  a bomba carregada pelo Bombardeiro precisa ficar de fora desse filtro
  (SAM nunca a intercepta) e, em vez disso, aparecer no alvo da nova
  Anti-Aérea (1.3). Mecanismo exato (novo `UnitType` dedicado vs. uma
  flag no `Unit` tipo `deliveryMethod`) fica **a decidir na Etapa 8** —
  qualquer um dos dois resolve, é só uma escolha de estilo de código.
  - Avião fica vulnerável enquanto estiver ativo/voando — tanto na ida
    quanto na volta pro aeroporto (assumindo simetria; ajustar se quiser
    que só a ida conte).
- **UI — menu radial:** duas novas opções, uma pra cada tipo de bomba
  ("Lançar Atom Bomb via Bombardeiro", "Lançar Hydrogen Bomb via
  Bombardeiro"), ao lado das opções de lançamento já existentes no
  mesmo menu. Sem opção de MIRV via Bombardeiro.

---

## Próximas features (a detalhar)

Nenhuma outra feature definida ainda além de Aviação. Adicionar aqui
conforme forem surgindo.
