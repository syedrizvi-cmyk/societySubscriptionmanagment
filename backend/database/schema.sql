CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE societies (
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

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100),
  email VARCHAR(150) UNIQUE,
  google_id VARCHAR(255) UNIQUE,
  password VARCHAR(255),
  role VARCHAR(20),
  phone VARCHAR(20),
  flat_id INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE flats (
  id SERIAL PRIMARY KEY,
  flat_number VARCHAR(20),
  owner_name VARCHAR(100),
  email VARCHAR(150),
  phone VARCHAR(20),
  flat_type VARCHAR(10) CHECK (flat_type IN ('2BHK', '3BHK', '4BHK')),
  society_id INTEGER REFERENCES societies(id),
  is_active BOOLEAN DEFAULT true,
  deleted_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uq_flats_active_flat_number ON flats ((LOWER(TRIM(flat_number)))) WHERE deleted_at IS NULL;

CREATE TABLE subscription_plans (
  id SERIAL PRIMARY KEY,
  flat_type VARCHAR(10) CHECK (flat_type IN ('2BHK', '3BHK', '4BHK')),
  monthly_amount INTEGER CHECK (monthly_amount > 0),
  effective_from DATE DEFAULT CURRENT_DATE,
  effective_to DATE
);
CREATE UNIQUE INDEX uq_subscription_plans_flat_type_effective_from
  ON subscription_plans (flat_type, effective_from);
ALTER TABLE subscription_plans
  ADD CONSTRAINT subscription_plans_effective_range_valid
  CHECK (effective_to IS NULL OR effective_to >= effective_from);
ALTER TABLE subscription_plans
  ADD CONSTRAINT subscription_plans_effective_from_month_start
  CHECK (EXTRACT(DAY FROM effective_from) = 1);

CREATE TABLE monthly_records (
  id SERIAL PRIMARY KEY,
  flat_id INTEGER REFERENCES flats(id),
  month INTEGER CHECK (month BETWEEN 1 AND 12),
  year INTEGER CHECK (year >= 2000),
  amount INTEGER CHECK (amount >= 0),
  status VARCHAR(20),
  payment_mode VARCHAR(20),
  payment_date TIMESTAMP,
  UNIQUE (flat_id, month, year)
);

CREATE TABLE payments (
  id SERIAL PRIMARY KEY,
  flat_id INTEGER REFERENCES flats(id),
  month INTEGER CHECK (month BETWEEN 1 AND 12),
  year INTEGER CHECK (year >= 2000),
  amount INTEGER CHECK (amount > 0),
  payment_mode VARCHAR(20),
  transaction_id VARCHAR(200),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX uq_payments_bill ON payments (flat_id, month, year);

CREATE TABLE notifications (
  id SERIAL PRIMARY KEY,
  title VARCHAR(200),
  message TEXT,
  audience_type VARCHAR(20) DEFAULT 'all',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE notification_recipients (
  notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (notification_id, user_id)
);

CREATE TABLE notification_reads (
  notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  read_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (notification_id, user_id)
);

CREATE TABLE notification_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  token TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE flat_society_assignments (
  id SERIAL PRIMARY KEY,
  flat_id INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
  society_id INTEGER NOT NULL REFERENCES societies(id) ON DELETE RESTRICT,
  starts_on DATE NOT NULL,
  ends_on DATE,
  move_reason TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (ends_on IS NULL OR ends_on >= starts_on),
  EXCLUDE USING gist (
    flat_id WITH =,
    daterange(starts_on, COALESCE(ends_on + 1, 'infinity'::date), '[)') WITH &&
  )
);
CREATE UNIQUE INDEX uq_flat_society_assignment_start
  ON flat_society_assignments (flat_id, starts_on);

CREATE TABLE flat_ownership_history (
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
  CHECK (ends_on IS NULL OR ends_on >= starts_on),
  EXCLUDE USING gist (
    flat_id WITH =,
    daterange(starts_on, COALESCE(ends_on + 1, 'infinity'::date), '[)') WITH &&
  )
);
CREATE UNIQUE INDEX uq_flat_ownership_start
  ON flat_ownership_history (flat_id, starts_on);

CREATE TABLE flat_resident_assignments (
  id SERIAL PRIMARY KEY,
  flat_id INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assignment_type VARCHAR(20) NOT NULL DEFAULT 'resident',
  starts_on DATE NOT NULL,
  ends_on DATE,
  assignment_reason TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (assignment_type IN ('resident', 'tenant', 'family', 'other')),
  CHECK (ends_on IS NULL OR ends_on >= starts_on),
  EXCLUDE USING gist (
    flat_id WITH =,
    daterange(starts_on, COALESCE(ends_on + 1, 'infinity'::date), '[)') WITH &&
  ),
  EXCLUDE USING gist (
    user_id WITH =,
    daterange(starts_on, COALESCE(ends_on + 1, 'infinity'::date), '[)') WITH &&
  )
);
CREATE UNIQUE INDEX uq_flat_resident_assignment_start
  ON flat_resident_assignments (flat_id, user_id, starts_on);

CREATE TABLE subscription_plan_breakdown_versions (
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

ALTER TABLE users ADD CONSTRAINT fk_users_flat FOREIGN KEY (flat_id) REFERENCES flats(id);
ALTER TABLE users ADD CONSTRAINT uq_users_flat UNIQUE (flat_id);
