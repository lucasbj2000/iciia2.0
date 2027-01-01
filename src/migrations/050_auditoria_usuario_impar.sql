-- IMPAR: la auditoría identifica al usuario de ingreso, no solo el nombre que se puso. Aditiva e idempotente.
ALTER TABLE auditoria ADD COLUMN IF NOT EXISTS usuario_login TEXT;
ALTER TABLE auditoria ADD COLUMN IF NOT EXISTS usuario_id UUID;
