ALTER TABLE users ADD COLUMN is_admin boolean NOT NULL DEFAULT false;

CREATE TABLE household_guide_edits (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  rule jsonb NOT NULL,
  editor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, revision)
);

CREATE TABLE household_guide_base_rules (
  edition text NOT NULL,
  family text NOT NULL,
  position integer NOT NULL,
  is_general boolean NOT NULL,
  fixed text NOT NULL,
  economy text NOT NULL,
  balanced text NOT NULL,
  premium text NOT NULL,
  source_page integer,
  PRIMARY KEY (edition, family),
  UNIQUE (edition, position)
);
CREATE UNIQUE INDEX household_guide_base_general ON household_guide_base_rules (edition) WHERE is_general;
