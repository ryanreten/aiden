s = open('scout.html', encoding='utf8').read()
a = s.index('async function run() {')
b = s.index('try { await run(); }')
s = s[:a] + open('newrun.js', encoding='utf8').read() + s[b:]
open('scout.html', 'w', encoding='utf8').write(s)
print('applied')
