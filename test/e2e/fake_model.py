"""A local stand-in for the model API: replies with a fixed list of tool calls. No network, no account."""
import json, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
BODIES = []
def serve(cwd, steps=None):
    steps = steps or [('Read', {'file_path': cwd + '/ok.txt'}),
             ('Edit', {'file_path': cwd + '/ok.txt', 'old_string': 'dummy', 'new_string': 'edited'}),
             ('Edit', {'file_path': cwd + '/ok.txt', 'old_string': 'not in file', 'new_string': 'x'}),
             ('Write', {'file_path': cwd + '/denied.txt', 'content': 'no'})]
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self): self.send_response(404); self.end_headers()
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers.get('content-length', 0))) or b'{}'); msgs = body.get('messages', []); BODIES.append(body)
            flat = json.dumps(msgs); n = flat.count('"type": "tool_result"')
            if 'count_tokens' in self.path:
                self.send_response(200); self.send_header('content-type', 'application/json'); self.end_headers(); self.wfile.write(b'{"input_tokens":10}'); return
            step = steps[n] if body.get('tools') and 'RUNEDITS' in flat and n < len(steps) else None
            ev = [('message_start', {'message': {'id': 'msg_1', 'type': 'message', 'role': 'assistant', 'model': body.get('model', 'm'), 'content': [], 'stop_reason': None, 'stop_sequence': None, 'usage': {'input_tokens': 10, 'output_tokens': 1}}})]
            if step:
                ev += [('content_block_start', {'index': 0, 'content_block': {'type': 'tool_use', 'id': f'toolu_{n}', 'name': step[0], 'input': {}}}),
                       ('content_block_delta', {'index': 0, 'delta': {'type': 'input_json_delta', 'partial_json': json.dumps(step[1])}})]
            else:
                ev += [('content_block_start', {'index': 0, 'content_block': {'type': 'text', 'text': ''}}),
                       ('content_block_delta', {'index': 0, 'delta': {'type': 'text_delta', 'text': '\n\n'.join(f'REPLY LINE {i}' for i in range(1, 7))}})]
            ev += [('content_block_stop', {'index': 0}), ('message_delta', {'delta': {'stop_reason': 'tool_use' if step else 'end_turn', 'stop_sequence': None}, 'usage': {'output_tokens': 5}}), ('message_stop', {})]
            self.send_response(200); self.send_header('content-type', 'text/event-stream'); self.end_headers()
            for name, d in ev: self.wfile.write(f'event: {name}\ndata: {json.dumps({"type": name, **d})}\n\n'.encode())
    s = ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=s.serve_forever, daemon=True).start()
    return s.server_address[1]
