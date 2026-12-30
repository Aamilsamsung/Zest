PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS tracks (
 id TEXT PRIMARY KEY NOT NULL,title TEXT NOT NULL CHECK(length(trim(title))>0),
 artist TEXT NOT NULL DEFAULT 'Unknown Artist',album TEXT NOT NULL DEFAULT 'Unknown Album',
 r2_key TEXT NOT NULL UNIQUE CHECK(length(r2_key)>0 AND r2_key NOT GLOB '*[^A-Za-z0-9_./-]*'),
 art_url TEXT,duration_s REAL NOT NULL DEFAULT 0 CHECK(duration_s>=0),
 plays INTEGER NOT NULL DEFAULT 0 CHECK(plays>=0),
 added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 source_url TEXT NOT NULL UNIQUE,status TEXT NOT NULL DEFAULT 'ready' CHECK(status IN ('ready','unavailable','deleted'))
);
CREATE TABLE IF NOT EXISTS playlists(id TEXT PRIMARY KEY NOT NULL,name TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS playlist_tracks(playlist_id TEXT REFERENCES playlists(id) ON DELETE CASCADE,track_id TEXT REFERENCES tracks(id) ON DELETE CASCADE,pos INTEGER NOT NULL CHECK(pos>=0),PRIMARY KEY(playlist_id,track_id),UNIQUE(playlist_id,pos));
CREATE TABLE IF NOT EXISTS ingest_queue(
 id TEXT PRIMARY KEY NOT NULL, source_url TEXT NOT NULL CHECK(length(source_url)<=2048),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','running','done','failed')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 4),error TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 started_at TEXT,finished_at TEXT,next_attempt_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 lease_expires_at TEXT,claim_token TEXT,track_id TEXT REFERENCES tracks(id) ON DELETE SET NULL,
 CHECK(status!='running' OR (claim_token IS NOT NULL AND lease_expires_at IS NOT NULL AND started_at IS NOT NULL)),
 CHECK(status!='pending' OR attempts<4), CHECK(status!='failed' OR error IS NOT NULL),
 CHECK(status NOT IN ('done','failed') OR finished_at IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS likes(client_id TEXT NOT NULL CHECK(length(client_id) BETWEEN 16 AND 128),track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),PRIMARY KEY(client_id,track_id));
CREATE TABLE IF NOT EXISTS play_events(id TEXT PRIMARY KEY NOT NULL,track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,client_id TEXT NOT NULL CHECK(length(client_id) BETWEEN 16 AND 128),created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX IF NOT EXISTS idx_recent ON tracks(status,added_at DESC,id);
CREATE INDEX IF NOT EXISTS idx_popular ON tracks(status,plays DESC,id);
CREATE INDEX IF NOT EXISTS idx_artist ON tracks(artist COLLATE NOCASE,status);
CREATE INDEX IF NOT EXISTS idx_album ON tracks(album COLLATE NOCASE,artist COLLATE NOCASE,status);
CREATE INDEX IF NOT EXISTS idx_pending ON ingest_queue(status,next_attempt_at,created_at);
CREATE INDEX IF NOT EXISTS idx_running ON ingest_queue(status,lease_expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_active ON ingest_queue(source_url) WHERE status IN ('pending','running');
CREATE TRIGGER IF NOT EXISTS trg_increment_track_plays AFTER INSERT ON play_events BEGIN UPDATE tracks SET plays=plays+1 WHERE id=NEW.track_id; END;
CREATE TRIGGER IF NOT EXISTS trg_validate_play_event BEFORE INSERT ON play_events WHEN NOT EXISTS(SELECT 1 FROM tracks WHERE id=NEW.track_id AND status='ready') BEGIN SELECT RAISE(ABORT,'Track is unavailable'); END;
CREATE TRIGGER IF NOT EXISTS trg_cleanup_deleted_track AFTER UPDATE OF status ON tracks WHEN NEW.status='deleted' BEGIN DELETE FROM playlist_tracks WHERE track_id=NEW.id; DELETE FROM likes WHERE track_id=NEW.id; END;
CREATE VIEW IF NOT EXISTS v_recent_tracks AS SELECT * FROM tracks WHERE status='ready' ORDER BY added_at DESC,id;
CREATE VIEW IF NOT EXISTS v_popular_tracks AS SELECT * FROM tracks WHERE status='ready' ORDER BY plays DESC,id;
CREATE VIEW IF NOT EXISTS v_albums AS SELECT album,artist,COUNT(*) track_count,SUM(duration_s) total_duration_s,SUM(plays) total_plays,MAX(added_at) latest_added_at FROM tracks WHERE status='ready' GROUP BY album COLLATE NOCASE,artist COLLATE NOCASE;
CREATE VIEW IF NOT EXISTS v_artists AS SELECT artist,COUNT(*) track_count,COUNT(DISTINCT album COLLATE NOCASE) album_count,SUM(duration_s) total_duration_s,SUM(plays) total_plays,MAX(added_at) latest_added_at FROM tracks WHERE status='ready' GROUP BY artist COLLATE NOCASE;
CREATE VIEW IF NOT EXISTS v_playlist_summary AS SELECT p.id,p.name,p.created_at,COUNT(t.id) track_count,COALESCE(SUM(t.duration_s),0) total_duration_s FROM playlists p LEFT JOIN playlist_tracks pt ON pt.playlist_id=p.id LEFT JOIN tracks t ON t.id=pt.track_id AND t.status='ready' GROUP BY p.id;
CREATE VIEW IF NOT EXISTS v_ingest_summary AS SELECT COUNT(*) total,COALESCE(SUM(status='pending'),0) pending,COALESCE(SUM(status='running'),0) running,COALESCE(SUM(status='done'),0) done,COALESCE(SUM(status='failed'),0) failed FROM ingest_queue;
