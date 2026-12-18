CREATE TABLE IF NOT EXISTS people (
    id uuid PRIMARY KEY,
    email text UNIQUE NOT NULL,
    name text NOT NULL,
    admin boolean NOT NULL DEFAULT false,
    requested_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
    digest bytea PRIMARY KEY,
    owner uuid NOT NULL REFERENCES people ON DELETE CASCADE,
    expires timestamptz NOT NULL,
    checked timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);
CREATE TABLE IF NOT EXISTS links (
    digest bytea PRIMARY KEY,
    owner uuid UNIQUE NOT NULL REFERENCES people ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('reset', 'login')),
    expires timestamptz NOT NULL,
    issuer uuid NOT NULL REFERENCES people
);
CREATE TABLE IF NOT EXISTS lists (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner uuid NOT NULL REFERENCES people ON DELETE CASCADE,
    name text NOT NULL,
    color text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (owner, id)
);
CREATE TABLE IF NOT EXISTS tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner uuid NOT NULL REFERENCES people ON DELETE CASCADE,
    title text NOT NULL,
    notes text NOT NULL DEFAULT '',
    due date,
    at_time varchar(5),
    list_id uuid,
    starred boolean NOT NULL DEFAULT false,
    done boolean NOT NULL DEFAULT false,
    rev integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT owned_list FOREIGN KEY (owner, list_id)
        REFERENCES lists(owner,id) ON DELETE SET NULL (list_id)
);
CREATE INDEX IF NOT EXISTS tasks_owner ON tasks(owner);
-- One row per series. Only dates explicitly completed or skipped take space.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS recurrence jsonb;
CREATE TABLE IF NOT EXISTS files (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES tasks ON DELETE CASCADE,
    name text NOT NULL,
    content bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS files_task ON files(task_id);
