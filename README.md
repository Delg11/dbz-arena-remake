# Dragon Ball Z - Arena (Remake Web)

Remake em **TypeScript + HTML5 Canvas puro (Vite)** do clássico *Dragon Ball Z - Arena* (2001).

## Recursos implementados
- **8 lutadores jogáveis:** Goku, Gohan, Kuririn, Piccolo, Tenshinhan, Trunks, Vegeta e Freeza — cada um com atributos, vozes e especial próprio (Kamehameha, Masenko, Kienzan perfurante, Teleguiado x3, Kikoho, Burning Attack, Campo de Força e Raio Energético).
- **3 modos de jogo:** `1P vs CPU`, `TORNEIO (7 lutas até Freeza)` e `2P Local` (teclado ou 1–2 Gamepads USB/Bluetooth).
- **2 arenas (`1024x768`):** Planície e Deserto com pedras destrutíveis e sistema de 2 níveis de altura (`NV 0` chão / `NV 1` voo e topo das pedras).
- **Combate completo:** 8 direções de ataque, pulo, voo, carregamento de Ki, transformação com restrição de barra cheia + dreno contínuo, corpo-a-corpo com knockback, Teleporte (Zanzoken), Defesa + *Perfect Parry* (rebate tiros), Choque de Poderes (*Beam Clash*) e câmera dinâmica com *screen shake*.

## Controles

| Ação | P1 | P2 | Gamepad |
|---|---|---|---|
| Mover (8 direções) | `W` `A` `S` `D` | Setas | Analógico / D-Pad |
| Pular | `Espaço` | `Enter` / `5` | Botão `A` |
| Voar (segurar) | `L` | `O` / `3` | `RB` |
| Golpe / Tiro | `J` | `U` / `1` | `X` / `B` |
| Especial | `K` | `I` / `2` | `Y` |
| Defesa / Parry | `F` | `H` / `7` | `LB` |
| Carregar Ki | `C` / `Shift Esq` | `Shift Dir` / `4` | `LT` |
| Teleporte (Zanzoken) | `E` | `N` / `6` | `RT` |
| Transformar (Ki 100%) | `Q` / `T` | `P` / `0` | `Select/Back` |

**Sistema:** `F1` debug (`hot_spot` / `action_point` / caixas das pedras) · `M` mutar som · `Esc` voltar à seleção · `Tab` trocar modo na seleção · `Q`/`E` trocar arena.

**Celular / Touch:** Ao acessar por dispositivos móveis ou telas touch, um **gamepad virtual multi-touch** é exibido automaticamente (com layout dedicado em modo retrato e overlay translúcido nos cantos em modo paisagem). No desktop, é possível ativá-lo pelo botão **Controle Virtual** no rodapé ou via `?gamepad=1` na URL.

## Rodar localmente

```bash
npm install
npm run dev
```
