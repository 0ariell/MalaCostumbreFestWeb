-- La versión de siete argumentos ya acepta llamadas de seis mediante
-- p_ref_id DEFAULT NULL. Mantener la firma vieja hace ambiguas las llamadas
-- de triggers con literales/NULL (incluido el canje de entradas de premio).
-- Sin CASCADE: abortar si alguna dependencia explícita requiere la firma vieja.
-- No se borran correos ni datos; se conservan cuerpo y permisos de la nueva.
drop function if exists private.mail_enqueue(uuid, text, text, uuid, uuid, text);
