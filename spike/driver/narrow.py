import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from look import start, cmd, show
t = start(90, 30, 'narrow')
try: cmd(t, '/spike-row', 2); show(t, '90x30')
finally: t.close()
