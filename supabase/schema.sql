-- Tabela de perguntas e respostas do Quiz ao Vivo (TikTok Live)
-- Execute este script no SQL Editor do seu projeto Supabase.

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  question text not null,
  option_a text not null,
  option_b text not null,
  option_c text not null,
  correct_option smallint not null check (correct_option in (0, 1, 2)),
  created_at timestamptz not null default now()
);

create index if not exists idx_quiz_questions_category
  on public.quiz_questions (category);

create index if not exists idx_quiz_questions_created_at
  on public.quiz_questions (created_at desc);

alter table public.quiz_questions enable row level security;

drop policy if exists "Permitir leitura publica do quiz" on public.quiz_questions;
create policy "Permitir leitura publica do quiz"
  on public.quiz_questions
  for select
  using (true);

-- Nota de seguranca para producao:
-- Caso SUPABASE_SECRET_KEY (service_role) esteja configurada no backend (Render),
-- substitua as politicas de INSERT e DELETE abaixo para aceitar apenas service_role
-- (usando auth.role() = 'service_role'), bloqueando escritas anonimas diretas pelo cliente.
drop policy if exists "Permitir criacao de perguntas do quiz" on public.quiz_questions;
create policy "Permitir criacao de perguntas do quiz"
  on public.quiz_questions
  for insert
  with check (true);

drop policy if exists "Permitir exclusao de perguntas do quiz" on public.quiz_questions;
create policy "Permitir exclusao de perguntas do quiz"
  on public.quiz_questions
  for delete
  using (true);

-- Perguntas iniciais de conhecimentos gerais (inseridas apenas se a tabela estiver vazia)
insert into public.quiz_questions (category, question, option_a, option_b, option_c, correct_option)
select * from (
  values
    ('Geografia', 'Qual é o maior país do mundo em extensão territorial?', 'Rússia', 'Canadá', 'China', 0),
    ('Geografia', 'Qual rio é considerado o mais extenso da América do Sul?', 'Rio Paraná', 'Rio Amazonas', 'Rio São Francisco', 1),
    ('Geografia', 'Em qual continente fica o deserto do Saara?', 'Ásia', 'Oceania', 'África', 2),
    ('História', 'Em que ano o homem pisou na Lua pela primeira vez?', '1965', '1969', '1972', 1),
    ('História', 'Qual civilização antiga construiu Machu Picchu?', 'Incas', 'Maias', 'Astecas', 0),
    ('História', 'Em que ano foi proclamada a Independência do Brasil?', '1808', '1889', '1822', 2),
    ('Ciência', 'Qual planeta do Sistema Solar é conhecido como Planeta Vermelho?', 'Júpiter', 'Marte', 'Vênus', 1),
    ('Ciência', 'Qual é o elemento químico representado pelo símbolo Au?', 'Ouro', 'Prata', 'Alumínio', 0),
    ('Ciência', 'Quantos ossos tem aproximadamente o corpo humano adulto?', '186', '242', '206', 2),
    ('Cultura Pop', 'Qual filme conquistou o primeiro Oscar de Melhor Animação em 2002?', 'Shrek', 'Monstros S.A.', 'Toy Story', 0),
    ('Cultura Pop', 'Qual banda britânica lançou o álbum clássico "Abbey Road"?', 'Queen', 'The Beatles', 'Pink Floyd', 1),
    ('Cultura Pop', 'Em que país nasceu a franquia de jogos Pokémon?', 'Coreia do Sul', 'Estados Unidos', 'Japão', 2),
    ('Esportes', 'Quantas Copas do Mundo de Futebol a Seleção Brasileira já venceu?', '4 títulos', '5 títulos', '6 títulos', 1),
    ('Esportes', 'Em qual esporte se usa o termo "tie-break" com mais frequência?', 'Tênis', 'Basquete', 'Natação', 0),
    ('Esportes', 'De quantos em quantos anos acontecem os Jogos Olímpicos de Verão?', '2 anos', '6 anos', '4 anos', 2),
    ('Conhecimentos Gerais', 'Qual é o idioma oficial com mais falantes nativos no mundo?', 'Mandarim', 'Inglês', 'Espanhol', 0),
    ('Conhecimentos Gerais', 'Qual instrumento musical possui 88 teclas no padrão moderno?', 'Acordeão', 'Piano', 'Órgão', 1),
    ('Conhecimentos Gerais', 'Quantos estados brasileiros formam a Federação (além do DF)?', '24 estados', '27 estados', '26 estados', 2)
) as seed(category, question, option_a, option_b, option_c, correct_option)
where not exists (select 1 from public.quiz_questions limit 1);
