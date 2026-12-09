-- CONT-01 / UX-11: as duas trilhas de Python confundiam ("Fundamentos de Python"
-- com 4 lições e "Python na Prática com Pyodide" com 12). Os nomes passam a
-- mostrar a sequência e as descrições dizem por onde começar, sem jargão técnico.

UPDATE public.tracks
SET
  title = 'Python: primeiros passos',
  description = 'Comece por aqui se nunca programou em Python: variáveis, condicionais, listas e dicionários em 4 lições curtas. Depois, siga para Python na prática.',
  updated_at = NOW()
WHERE slug = 'fundamentos-python';

UPDATE public.tracks
SET
  title = 'Python na prática',
  description = 'Continuação de Python: primeiros passos. São 12 desafios do básico ao intermediário, com listas, dicionários, recursão, matrizes e cifras, rodando direto no navegador.',
  updated_at = NOW()
WHERE slug = 'python-fundamentos';
