"""Exercise the real HTTP server with a connected local socket. No listening port required."""
import http.client
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import unittest

class HTTPJourney(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        client, worker = socket.socketpair()
        self.process = subprocess.Popen(
            ["node", "server.js"], pass_fds=(worker.fileno(),),
            env=dict(os.environ, GAMEDAY_CONNECTED_FD=str(worker.fileno()),
                     GAMEDAY_DB=self.folder.name + "/test.sqlite"))
        worker.close()
        self.addCleanup(self.stop)
        self.conn = http.client.HTTPConnection("127.0.0.1", 8765)
        client.settimeout(10)
        self.conn.sock = client
        self.cookie = ""

    def stop(self):
        self.conn.close()
        self.process.terminate()
        self.process.wait(timeout=5)

    def post(self, action, data=None, mime="application/json"):
        body = data if isinstance(data, bytes) else json.dumps(data or {})
        self.conn.request("POST", "/api/" + action, body, {
            "Content-Type": mime, "Cookie": self.cookie})
        r = self.conn.getresponse()
        if r.getheader("Set-Cookie"):
            self.cookie = r.getheader("Set-Cookie").split(";")[0]
        return r.status, json.loads(r.read())

    @unittest.skipUnless(shutil.which("tesseract"), "optional Tesseract executable")
    def test_screenshot_import(self):
        self.post("state")
        picture = Path(__file__).with_name("practice-roster.png").read_bytes()
        status, result = self.post("ocr", picture, "image/png")
        self.assertEqual(status, 200, result)
        self.assertIn("Alex Lane", result["raw"])
        status, result = self.post("confirm", {
            "raw": result["raw"], "platform":"Practice", "scoring":"PPR"})
        self.assertEqual(status, 200, result)
        self.assertEqual(result["state"]["team"]["players"][0]["role"], "bench")

    def test_companion(self):
        self.conn.request("GET", "/")
        r = self.conn.getresponse()
        self.assertEqual(r.status, 200)
        self.assertIn(b"GameDay IQ", r.read())
        self.assertEqual(self.post("state")[0], 200)
        for question in ("Teach me fantasy football", "Try a practice lineup", "Start Alex Lane"):
            status, result = self.post("chat", {"question":question})
            self.assertEqual(status,200)
        self.assertIn("steadier", result["state"]["messages"][-1]["reply"]["text"])
        self.assertEqual(self.post("ocr",b"broken","image/png")[0],400)
        self.assertEqual(self.post("chat", {"question":"Analyze my fantasy team"})[1]["state"]["messages"][-1]["reply"]["kind"],"import")
        roster = {"platform":"Yahoo","scoring":"Unknown","raw":"RB | Example Runner | bye"}
        result = self.post("confirm",roster)[1]
        self.assertIn("Example Runner (bye)",result["state"]["messages"][-1]["reply"]["text"])
        key = self.post("save")[1]["recovery"]
        self.post("logout")
        self.assertIsNone(self.post("state")[1]["state"]["team"])
        self.assertEqual(self.post("resume",{"code":key})[1]["state"]["team"]["platform"],"Yahoo")
        self.assertEqual(self.post("feedback",{"value":"Useful"})[1]["state"]["feedback"],"Useful")
        self.post("delete")
        self.assertEqual(self.post("resume",{"code":key})[0],401)

if __name__ == "__main__":
    unittest.main()
