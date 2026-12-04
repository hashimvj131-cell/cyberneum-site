import json, unittest
from unittest.mock import patch
from assistant_bridge import validate,generate,OLLAMA,MAX_RESPONSE,TASKS
class FakeResponse:
    def __init__(self,data):self.data=data
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def read(self,n):return self.data[:n]
class FakeOpener:
    def __init__(self,data):self.data=data;self.request=None
    def open(self,request,timeout):self.request=request;return FakeResponse(self.data)
class Bridge(unittest.TestCase):
    def test_valid_tasks(self):
        for task in TASKS:self.assertEqual(validate({"task":task,"text":" example ","language":"en"}),(task,"example","en"))
    def test_invalid(self):
        good={"task":"career","text":"sample","language":"en"}
        for row in [None,{**good,"task":"unknown"},{**good,"language":"fr"},{**good,"text":" "},{**good,"text":"x"*2001},{**good,"model":"remote"},{**good,"text":3}]:
            with self.subTest(row=row):
                with self.assertRaises(ValueError):validate(row)
    def test_fixed_model_endpoint(self):
        f=FakeOpener(b'{"message":{"content":"Example response"}}')
        with patch("assistant_bridge.MODEL","local-test"):
            self.assertEqual(generate({"task":"learning","text":"2+2","language":"en"},f),"Example response")
        self.assertEqual(f.request.full_url,OLLAMA)
        body=json.loads(f.request.data);self.assertEqual(body["model"],"local-test");self.assertFalse(body["stream"]);self.assertNotIn("tools",body);self.assertEqual(body["messages"][1]["content"],"2+2")
    def test_bad_model_output(self):
        for data in [b'{"message":{"content":""}}',b'{}',b'x'*(MAX_RESPONSE+1)]:
            with self.assertRaises(ValueError):generate({"task":"career","text":"sample","language":"ar"},FakeOpener(data))
if __name__=="__main__":unittest.main()
