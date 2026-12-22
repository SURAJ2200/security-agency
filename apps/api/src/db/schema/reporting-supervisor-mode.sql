ALTER TABLE deployments ADD COLUMN IF NOT EXISTS management_mode TEXT NOT NULL DEFAULT 'unassigned';
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS management_mode TEXT NOT NULL DEFAULT 'unassigned';

UPDATE deployments
SET management_mode = 'supervisor'
WHERE supervisor_id IS NOT NULL AND management_mode = 'unassigned';

UPDATE shifts sh
SET supervisor_id = d.supervisor_id,
    management_mode = 'supervisor'
FROM deployments d
WHERE sh.deployment_id = d.id
  AND sh.supervisor_id IS NULL
  AND d.supervisor_id IS NOT NULL
  AND sh.management_mode = 'unassigned';

UPDATE shifts
SET management_mode = 'supervisor'
WHERE supervisor_id IS NOT NULL AND management_mode = 'unassigned';
