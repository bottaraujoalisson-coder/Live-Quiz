# GAME AI — NPCs e inimigos

Projete comportamentos de NPCs e inimigos adequados a jogos 2D.

## Abordagem
- Comece por máquinas de estados finitos: idle, patrol, chase, attack, hurt, flee, dead.
- Defina condições de transição explícitas.
- Use percepção simples: distância, linha de visão, área de detecção e obstáculos.
- Separe decisão de movimento e execução de animação.
- Inclua cooldowns e limites para evitar comportamento errático.
- Garanta que o inimigo possa recuperar-se de estados inválidos.

## Para cada inimigo, documente
- Estados e transições.
- Alcance de percepção e ataque.
- Velocidade e parâmetros ajustáveis.
- Regras de navegação.
- Fraquezas e feedback ao jogador.
- Casos extremos: alvo removido, preso em parede, fora da área, sem caminho.

Prefira IA determinística e fácil de depurar para jogos pequenos. Use pathfinding como A* apenas quando o mapa e o comportamento realmente exigirem.
