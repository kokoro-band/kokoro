CREATE TABLE IF NOT EXISTS sample_project_seeds (
    project_id varchar(64) PRIMARY KEY
);

-- Installations with projects already had the earlier sample, including those
-- whose owner deleted it. Leave their choice intact when introducing the marker.
INSERT INTO sample_project_seeds (project_id)
SELECT 'living-room-01' WHERE EXISTS (SELECT 1 FROM projects)
ON CONFLICT DO NOTHING;
