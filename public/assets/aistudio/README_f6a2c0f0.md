# Pacote de instruções para desenvolvimento de jogos 2D — Google AI Studio

Este pacote organiza instruções modulares para orientar o Gemini no planejamento, implementação e depuração de jogos 2D.

## Como usar no Google AI Studio

1. Abra o Google AI Studio e crie um prompt/chat ou projeto de desenvolvimento.
2. Copie o conteúdo de `00_GAME_MASTER.md` para as instruções principais do seu fluxo.
3. Anexe os demais arquivos como contexto, quando a interface permitir, ou copie o módulo relevante para a conversa.
4. Informe o conceito do jogo, plataforma-alvo e tecnologia desejada.
5. Peça entregas pequenas e verificáveis: primeiro estrutura, depois uma mecânica, depois testes e polimento.

**Importante:** estes são arquivos de instrução em Markdown. O Google AI Studio pode não carregar `SKILL.md` como uma Skill executável automaticamente. Use-os como contexto/instruções do Gemini. A disponibilidade de anexos e instruções persistentes depende da interface e do recurso do AI Studio que estiver usando.

## Stack padrão

- Jogos de navegador: TypeScript + Phaser 3 + Vite.
- Protótipos simples: JavaScript + Phaser 3.
- Godot: GDScript + Godot 4, quando o usuário escolher essa engine.
- Interface de ferramentas ou menus web: React pode ser usado separadamente; não introduza React no loop principal do jogo sem necessidade.

## Arquivos

- `00_GAME_MASTER.md`: comportamento geral do agente.
- `01_GAME_DESIGNER.md`: conceito, game design e documentação.
- `02_2D_GAME_DEVELOPER.md`: implementação e arquitetura.
- `03_PIXEL_ART_AND_ANIMATION.md`: arte, sprites e animações.
- `04_GAME_AI.md`: inimigos, NPCs e comportamento.
- `05_LEVEL_AND_PROCEDURAL_DESIGN.md`: fases e geração procedural.
- `06_DEBUGGER_AND_QA.md`: depuração, testes e qualidade.
- `07_GODOT_EXPERT.md`: módulo específico para Godot 4.
- `08_PROJECT_RULES.md`: regras de consistência e colaboração.
- `PROMPT_INICIAL.md`: prompt pronto para começar um projeto.
