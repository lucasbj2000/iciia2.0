-- IMPAR: reporte de campañas. Busca por período los mensajes entrantes de cada empresa.
CREATE INDEX IF NOT EXISTS idx_msg_emp_in_ts ON mensajes(empresa_id, ts) WHERE dir='in';
CREATE INDEX IF NOT EXISTS idx_his_emp_ts ON historial(empresa_id, ts);
