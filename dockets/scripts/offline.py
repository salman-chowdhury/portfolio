"""Build the standalone reviewer copy. The deployed app keeps external modules and strict CSP."""
from pathlib import Path
from hashlib import sha256
from base64 import b64encode
import re
root = Path(__file__).resolve().parents[1]
web = root / 'web'
out = root / 'output'
out.mkdir(exist_ok=True)
html = (web/'index.html').read_text()
sample = b64encode((web/'JW-204.csv').read_bytes()).decode()
code = '\n'.join((web/name).read_text() for name in ['checker.js','xlsx.js','app.js'])
code = re.sub(r'^import .*?;$', '', code, flags=re.M).replace('export function ', 'function ').replace('export const ', 'const ')
code = code[:code.index('function sampleText()')] + """
function sampleText() {
  return new TextDecoder().decode(Uint8Array.from(atob('""" + sample + """'), c => c.charCodeAt(0)));
}

""" + code[code.index('async function load(file)'):]
assert 'import.meta' not in code and '</script>' not in code
html = html.replace('href="JW-204.csv" download', 'href="data:text/csv;base64,'+sample+'" download="JW-204.csv"')
html = html.replace('<link rel="stylesheet" href="docket.css">', '<style>'+(web/'docket.css').read_text()+'</style>')
html = html.replace('<script type="module" src="app.js"></script>', '<script type="module">'+code+'</script>')
style_digest = b64encode(sha256((web/'docket.css').read_bytes()).digest()).decode()
script_digest = b64encode(sha256(code.encode()).digest()).decode()
html = html.replace('<meta charset="utf-8">', f'''<meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-{script_digest}'; style-src 'sha256-{style_digest}'; img-src data:; form-action 'none'; base-uri 'none'">''')
(out/'weekly-docket-checker.html').write_text(html)
