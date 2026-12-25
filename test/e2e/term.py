"""Runs claude in a pty and keeps an emulated screen, so checks can read what is drawn."""
import os, pty, re, select, time, fcntl, termios, struct, signal, pyte
ODD = re.compile(rb'\x1b\[[<>=][0-9;:]*[a-zA-Z]|\x1b\[\?[0-9;]*[umcp$]+|\x1b[P_^].*?\x1b\\', re.S)
class Term:
    def __init__(self, cols, rows, args, cwd, conf, extra=None):
        self.screen = pyte.Screen(cols, rows); self.stream = pyte.ByteStream(self.screen)
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.chdir(cwd)
            env = {k: v for k, v in os.environ.items() if not k.startswith('CLAUDE')}
            env.update(TERM='xterm-256color', COLORTERM='truecolor', TERM_PROGRAM='vscode', CLAUDE_CODE_NO_FLICKER='1',
                       # A config folder of its own: the user's settings, trust list and login stay untouched
                       CLAUDE_CONFIG_DIR=conf, ANTHROPIC_API_KEY='sk-ant-dummy-offline', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1')
            env.update(extra or {})
            time.sleep(0.3); os.execvpe('claude', ['claude'] + args, env)
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
    def pump(self, secs=0.0, until=None):
        end = time.time() + secs
        while True:
            r, _, _ = select.select([self.fd], [], [], max(0, min(0.005, end - time.time())))
            if r:
                try: data = os.read(self.fd, 65536)
                except OSError: return False
                self.stream.feed(ODD.sub(b'', data))
            if until and until(self): return True
            if time.time() >= end: return False
    def send(self, b): os.write(self.fd, b if isinstance(b, bytes) else b.encode())
    def text(self): return '\n'.join(l.rstrip() for l in self.screen.display)
    def close(self):
        for sig in (signal.SIGTERM, signal.SIGKILL):
            try: os.kill(self.pid, sig)
            except OSError: return
            end = time.time() + 1.5
            while time.time() < end:
                self.pump(0.05)
                if os.waitpid(self.pid, os.WNOHANG)[0]: return
