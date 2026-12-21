-- Persistent Sequential Display IDs (G-#, S-#, C-#)
CREATE TABLE IF NOT EXISTS display_id_sequences (
  sequence_key TEXT PRIMARY KEY,
  prefix TEXT NOT NULL UNIQUE,
  last_value BIGINT NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_client_code
  ON clients (client_code)
  WHERE client_code IS NOT NULL AND BTRIM(client_code) <> '';

INSERT INTO display_id_sequences (sequence_key, prefix, last_value)
VALUES
  (
    'guard',
    'G',
    COALESCE(
      (SELECT MAX(substring(employee_code FROM '^G-([0-9]{1,12})$')::bigint)
       FROM employees
       WHERE employee_code ~ '^G-[0-9]{1,12}$'),
      0
    )
  ),
  (
    'supervisor',
    'S',
    COALESCE(
      (SELECT MAX(substring(employee_code FROM '^S-([0-9]{1,12})$')::bigint)
       FROM employees
       WHERE employee_code ~ '^S-[0-9]{1,12}$'),
      0
    )
  ),
  (
    'client',
    'C',
    COALESCE(
      (SELECT MAX(substring(client_code FROM '^C-([0-9]{1,12})$')::bigint)
       FROM clients
       WHERE client_code ~ '^C-[0-9]{1,12}$'),
      0
    )
  )
ON CONFLICT (sequence_key) DO UPDATE
SET last_value = GREATEST(display_id_sequences.last_value, EXCLUDED.last_value),
    updated_at = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

CREATE OR REPLACE FUNCTION allocate_display_code(p_sequence_key TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_prefix TEXT;
  v_next BIGINT;
  v_candidate TEXT;
  v_exists BOOLEAN;
BEGIN
  v_prefix := CASE p_sequence_key
    WHEN 'guard' THEN 'G'
    WHEN 'supervisor' THEN 'S'
    WHEN 'client' THEN 'C'
    ELSE NULL
  END;

  IF v_prefix IS NULL THEN
    RAISE EXCEPTION 'Unknown display ID sequence key: %', p_sequence_key;
  END IF;

  INSERT INTO display_id_sequences (sequence_key, prefix, last_value)
  VALUES (p_sequence_key, v_prefix, 0)
  ON CONFLICT (sequence_key) DO NOTHING;

  SELECT last_value INTO v_next
  FROM display_id_sequences
  WHERE sequence_key = p_sequence_key
  FOR UPDATE;

  IF p_sequence_key IN ('guard', 'supervisor') THEN
    SELECT GREATEST(
      v_next,
      COALESCE(
        (SELECT MAX(substring(employee_code FROM ('^' || v_prefix || '-([0-9]{1,12})$'))::bigint)
         FROM employees
         WHERE employee_code ~ ('^' || v_prefix || '-[0-9]{1,12}$')),
        0
      )
    ) INTO v_next;
  ELSE
    SELECT GREATEST(
      v_next,
      COALESCE(
        (SELECT MAX(substring(client_code FROM '^C-([0-9]{1,12})$')::bigint)
         FROM clients
         WHERE client_code ~ '^C-[0-9]{1,12}$'),
        0
      )
    ) INTO v_next;
  END IF;

  LOOP
    v_next := v_next + 1;
    v_candidate := v_prefix || '-' || v_next::text;

    IF p_sequence_key IN ('guard', 'supervisor') THEN
      SELECT EXISTS(
        SELECT 1 FROM employees WHERE employee_code = v_candidate
      ) INTO v_exists;
    ELSE
      SELECT EXISTS(
        SELECT 1 FROM clients WHERE client_code = v_candidate
      ) INTO v_exists;
    END IF;

    EXIT WHEN NOT v_exists;
  END LOOP;

  UPDATE display_id_sequences
  SET last_value = v_next,
      updated_at = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  WHERE sequence_key = p_sequence_key;

  RETURN v_candidate;
END;
$$;

CREATE OR REPLACE FUNCTION trg_assign_employee_display_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_seq_key TEXT;
BEGIN
  IF NEW.employee_code IS NULL OR BTRIM(NEW.employee_code) = '' THEN
    v_seq_key := CASE
      WHEN UPPER(COALESCE(NEW.designation, '')) LIKE '%SUPERVISOR%' THEN 'supervisor'
      ELSE 'guard'
    END;
    NEW.employee_code := allocate_display_code(v_seq_key);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employees_assign_display_code ON employees;
CREATE TRIGGER trg_employees_assign_display_code
BEFORE INSERT ON employees
FOR EACH ROW
EXECUTE FUNCTION trg_assign_employee_display_code();

CREATE OR REPLACE FUNCTION trg_assign_client_display_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.client_code IS NULL OR BTRIM(NEW.client_code) = '' THEN
    NEW.client_code := allocate_display_code('client');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clients_assign_display_code ON clients;
CREATE TRIGGER trg_clients_assign_display_code
BEFORE INSERT ON clients
FOR EACH ROW
EXECUTE FUNCTION trg_assign_client_display_code();
