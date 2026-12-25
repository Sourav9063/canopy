from harness import *; import fake_model
work = f'{HERE}/out/run-replay/work'; f = work + '/src/auth/session.ts'
steps = [('Read', {'file_path': f}), ('Edit', {'file_path': f, 'old_string': 'return null', 'new_string': 'throw new Error(id)'}), ('Edit', {'file_path': f, 'old_string': 'not there', 'new_string': 'x'}), ('Write', {'file_path': work + '/src/added.ts', 'content': 'export const added = true\n'})]
t = start(160, 45, 'replay', port=fake_model.serve(work, steps), settings={'permissions': {'defaultMode': 'acceptEdits'}})
try:
    keys(t, ' ', ' ', 'e'); t.pump(1); keys(t, *'/sess', gap=.1); keys(t, '\r', '\r'); t.pump(1); keys(t, ' ', 'p')
    keys(t, 'RUNEDITS'); t.pump(.4); keys(t, '\r'); expect(t, 'hint after the turn', '▶ 2 edits by Claude', 15); expect(t, 'open file follows the edit', 'throw new Error(id)'); show(t, 'after turn')
    keys(t, ' ', ' ', 'r'); expect(t, 'replay opens', 'step 1 of 2'); t.pump(.5); show(t, 'step 1'); keys(t, 'n'); expect(t, 'next step', 'export const added'); keys(t, 'n'); expect(t, 'stops at the end', 'Last edit'); keys(t, 'p'); expect(t, 'back', 'step 1 of 2'); keys(t, 'n'); t.pump(.4); keys(t, 'N'); expect(t, 'N goes back too', 'step 1 of 2'); expect(t, 'hint names both', 'p/N prev')
    keys(t, 'S' if False else SENTER); expect(t, 'change added', '± src/auth/session.ts (edit'); keys(t, '\r'); expect(t, 'opens the file there', 'typescript 3:1'); keys(t, ' ', 'r', 'q'); expect(t, 'closes', lambda t: 'Replay ' not in t.text())
    keys(t, 'x'); t.pump(.3); print('PASS' if 'x' in prompt(t) else 'FAIL', 'prompt has the keyboard again')
finally: t.close()
