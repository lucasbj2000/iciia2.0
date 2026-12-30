-- IMPAR · Ausencias (vacaciones/licencias) con reemplazo.
-- usuarios.ausencia: {"reemplazo_id": uuid, "desde": timestamptz, "regreso_aprox": "YYYY-MM-DD", "por": nombre}
-- negociaciones.ausencia_titular_id: la negociación la atiende el reemplazo mientras el titular está ausente;
-- cuando el titular vuelve, las abiertas regresan a él.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ausencia JSONB;
ALTER TABLE negociaciones ADD COLUMN IF NOT EXISTS ausencia_titular_id UUID REFERENCES usuarios(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_neg_ausencia_titular ON negociaciones(empresa_id, ausencia_titular_id) WHERE ausencia_titular_id IS NOT NULL;
