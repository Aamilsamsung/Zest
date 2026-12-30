import os, sys, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ingestor"))
import server
from fastapi.testclient import TestClient
class IngestTest(unittest.TestCase):
    def test_health_and_auth(self):
        with TestClient(server.app) as c:
            self.assertEqual(c.get("/health").status_code,200)
            self.assertEqual(c.post("/ingest",json={}).status_code,401)
            with patch.dict(os.environ,{"INGEST_SECRET":"x"*32,"AUTHORIZED_VIDEO_IDS":""}):
                h={"Authorization":"Bearer "+"x"*32}
                self.assertEqual(c.post("/ingest",json={},headers=h).status_code,400)
                self.assertEqual(c.post("/ingest",json={"job_id":"j"*16,"attempt_id":"a"*16,"source_url":"https://www.youtube.com/watch?v=ABCDEFGHIJK","max_duration_s":30},headers=h).status_code,422)
    def test_validation(self):
        self.assertEqual(server.canonical("https://youtu.be/ABCDEFGHIJK"),"ABCDEFGHIJK")
        with self.assertRaises(server.Rejected): server.canonical("https://example.com/ABCDEFGHIJK")
        self.assertEqual(server.slug("A song / 漢字"),"a-song")
if __name__=="__main__":unittest.main()
