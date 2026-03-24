DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_users_flat'
  ) THEN
    ALTER TABLE users ADD CONSTRAINT uq_users_flat UNIQUE (flat_id);
  END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS societies (
  id SERIAL PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  code VARCHAR(50) UNIQUE,
  address TEXT,
  created_on DATE NOT NULL DEFAULT CURRENT_DATE,
  go_live_on DATE,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (go_live_on IS NULL OR go_live_on >= created_on)
);

ALTER TABLE flats
ADD COLUMN IF NOT EXISTS society_id INTEGER REFERENCES societies(id);

ALTER TABLE flats
ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'flats_flat_type_allowed'
  ) THEN
    ALTER TABLE flats
    ADD CONSTRAINT flats_flat_type_allowed
    CHECK (flat_type IS NULL OR flat_type IN ('2BHK', '3BHK', '4BHK'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_flats_active_flat_number
ON flats ((LOWER(TRIM(flat_number))))
WHERE deleted_at IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subscription_plans_monthly_amount_positive'
  ) THEN
    ALTER TABLE subscription_plans
    ADD CONSTRAINT subscription_plans_monthly_amount_positive CHECK (monthly_amount > 0);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subscription_plans_effective_range_valid'
  ) THEN
    ALTER TABLE subscription_plans
    ADD CONSTRAINT subscription_plans_effective_range_valid
    CHECK (effective_to IS NULL OR effective_to >= effective_from);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_plans_flat_type_effective_from
ON subscription_plans (flat_type, effective_from);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subscription_plans_flat_type_allowed'
  ) THEN
    ALTER TABLE subscription_plans
    ADD CONSTRAINT subscription_plans_flat_type_allowed
    CHECK (flat_type IN ('2BHK', '3BHK', '4BHK'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'monthly_records_amount_non_negative'
  ) THEN
    ALTER TABLE monthly_records
    ADD CONSTRAINT monthly_records_amount_non_negative CHECK (amount >= 0);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'monthly_records_month_valid'
  ) THEN
    ALTER TABLE monthly_records
    ADD CONSTRAINT monthly_records_month_valid CHECK (month BETWEEN 1 AND 12);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'monthly_records_year_valid'
  ) THEN
    ALTER TABLE monthly_records
    ADD CONSTRAINT monthly_records_year_valid CHECK (year >= 2000);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payments_amount_positive'
  ) THEN
    ALTER TABLE payments
    ADD CONSTRAINT payments_amount_positive CHECK (amount > 0);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payments_month_valid'
  ) THEN
    ALTER TABLE payments
    ADD CONSTRAINT payments_month_valid CHECK (month BETWEEN 1 AND 12);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payments_year_valid'
  ) THEN
    ALTER TABLE payments
    ADD CONSTRAINT payments_year_valid CHECK (year >= 2000);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_bill
ON payments (flat_id, month, year);

CREATE TABLE IF NOT EXISTS notification_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  token TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE notifications
ADD COLUMN IF NOT EXISTS audience_type VARCHAR(20) DEFAULT 'all';

CREATE TABLE IF NOT EXISTS notification_recipients (
  notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (notification_id, user_id)
);

CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  read_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (notification_id, user_id)
);

CREATE TABLE IF NOT EXISTS flat_society_assignments (
  id SERIAL PRIMARY KEY,
  flat_id INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
  society_id INTEGER NOT NULL REFERENCES societies(id) ON DELETE RESTRICT,
  starts_on DATE NOT NULL,
  ends_on DATE,
  move_reason TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_flat_society_assignment_start
ON flat_society_assignments (flat_id, starts_on);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'flat_society_assignments_no_overlap'
  ) THEN
    ALTER TABLE flat_society_assignments
    ADD CONSTRAINT flat_society_assignments_no_overlap
    EXCLUDE USING gist (
      flat_id WITH =,
      daterange(starts_on, COALESCE(ends_on + 1, 'infinity'::date), '[)') WITH &&
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS flat_ownership_history (
  id SERIAL PRIMARY KEY,
  flat_id INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
  owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  owner_name VARCHAR(100) NOT NULL,
  owner_email VARCHAR(150),
  owner_phone VARCHAR(20),
  starts_on DATE NOT NULL,
  ends_on DATE,
  transfer_reason TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_flat_ownership_start
ON flat_ownership_history (flat_id, starts_on);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'flat_ownership_history_no_overlap'
  ) THEN
    ALTER TABLE flat_ownership_history
    ADD CONSTRAINT flat_ownership_history_no_overlap
    EXCLUDE USING gist (
      flat_id WITH =,
      daterange(starts_on, COALESCE(ends_on + 1, 'infinity'::date), '[)') WITH &&
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS flat_resident_assignments (
  id SERIAL PRIMARY KEY,
  flat_id INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assignment_type VARCHAR(20) NOT NULL DEFAULT 'resident',
  starts_on DATE NOT NULL,
  ends_on DATE,
  assignment_reason TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (assignment_type IN ('resident', 'tenant', 'family', 'other')),
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_flat_resident_assignment_start
ON flat_resident_assignments (flat_id, user_id, starts_on);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'flat_resident_assignments_flat_no_overlap'
  ) THEN
    ALTER TABLE flat_resident_assignments
    ADD CONSTRAINT flat_resident_assignments_flat_no_overlap
    EXCLUDE USING gist (
      flat_id WITH =,
      daterange(starts_on, COALESCE(ends_on + 1, 'infinity'::date), '[)') WITH &&
    );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'flat_resident_assignments_user_no_overlap'
  ) THEN
    ALTER TABLE flat_resident_assignments
    ADD CONSTRAINT flat_resident_assignments_user_no_overlap
    EXCLUDE USING gist (
      user_id WITH =,
      daterange(starts_on, COALESCE(ends_on + 1, 'infinity'::date), '[)') WITH &&
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS subscription_plan_breakdown_versions (
  id SERIAL PRIMARY KEY,
  subscription_plan_id INTEGER NOT NULL REFERENCES subscription_plans(id) ON DELETE CASCADE,
  version_no INTEGER NOT NULL,
  breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  notification_snapshot JSONB,
  report_snapshot JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (subscription_plan_id, version_no)
);

INSERT INTO flat_society_assignments (flat_id, society_id, starts_on, move_reason)
SELECT f.id, f.society_id, COALESCE(f.created_at::date, CURRENT_DATE), 'backfill'
FROM flats f
WHERE f.society_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM flat_society_assignments fsa WHERE fsa.flat_id = f.id
  );

INSERT INTO flat_ownership_history (flat_id, owner_name, owner_email, owner_phone, starts_on, transfer_reason)
SELECT f.id, f.owner_name, f.email, f.phone, COALESCE(f.created_at::date, CURRENT_DATE), 'backfill'
FROM flats f
WHERE f.owner_name IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM flat_ownership_history oh WHERE oh.flat_id = f.id
  );

INSERT INTO flat_resident_assignments (flat_id, user_id, assignment_type, starts_on, assignment_reason)
SELECT u.flat_id, u.id, 'resident', COALESCE(u.created_at::date, CURRENT_DATE), 'backfill'
FROM users u
WHERE u.role = 'resident'
  AND u.flat_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM flat_resident_assignments fra
    WHERE fra.flat_id = u.flat_id AND fra.user_id = u.id
  );

INSERT INTO subscription_plan_breakdown_versions
  (subscription_plan_id, version_no, breakdown, notification_snapshot, report_snapshot, created_by_user_id)
SELECT sp.id,
       1,
       jsonb_build_array(
         jsonb_build_object(
           'label', CONCAT('Monthly maintenance for ', sp.flat_type),
           'amount', sp.monthly_amount
         )
       ),
       NULL,
       NULL,
       NULL
FROM subscription_plans sp
WHERE NOT EXISTS (
  SELECT 1
  FROM subscription_plan_breakdown_versions spbv
  WHERE spbv.subscription_plan_id = sp.id
);
