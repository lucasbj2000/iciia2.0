-- IMPAR · Decoración navideña visible en Funciones ON/OFF (encendida por defecto).
UPDATE empresas SET flags = COALESCE(flags,'{}'::jsonb) || '{"navidad":true}'::jsonb
 WHERE codigo='impar' AND NOT (COALESCE(flags,'{}'::jsonb) ? 'navidad');
