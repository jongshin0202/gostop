"""Assemble the app from the hash-checked release copy. Never edit web sources."""
from pathlib import Path
import sys, base64, re, json, hashlib
root=Path(__file__).resolve().parent
src=Path(sys.argv[1])
expected=json.loads((root.parent/'android/game-sha256.json').read_text())
assert len(expected)==52
for path,digest in expected.items():
    assert hashlib.sha256((src/path).read_bytes()).hexdigest()==digest, path
html=(src/'index.html').read_text()
splash='<div id="gostopBootSplash" aria-hidden="true"><strong>GoStop <em>Live!</em></strong></div>'
assert html.count(splash)==1
html=html.replace(splash,'')
def tag(m):
    file=m[1]
    if file=='dev-fullscreen-return-prompt.js':return ''
    js=(src/file).read_text()
    assert '</script' not in js.lower()
    return '<script>\n'+js+'\n</script>'
def style(m):return '<style>'+(src/m[1]).read_text()+'</style>'
html=re.sub(r'<script src="([^"?]+)(?:\?[^"]+)?"></script>',tag,html)
html=re.sub(r'<link rel="stylesheet" href="([^"?]+)(?:\?[^"]+)?"\s*/?>',style,html)
assert '<script src=' not in html and 'id="gostopBootSplash"' not in html
fan=base64.b64encode((root.parent/'android/menu-fan.webp').read_bytes()).decode()
extra='<style data-gostop-fullscreen-style>'+(src/'mobile-fullscreen.css').read_text()+'''
html.gostop-boot-pending,html.gostop-boot-pending body{background:#122a20!important}
#soloStartOverlay .main-menu-floor-cards{background:center center/contain no-repeat url("data:image/webp;base64,'''+fan+'''")!important}
#soloStartOverlay .main-menu-floor-card{display:none!important}
#devInviteAllowAlerts,#devInviteTestAlert,#devInvitePreferenceStatus{display:none!important}
input,textarea,select{font-size: max(16px,1em)!important}
</style>'''
html=html.replace('</head>',extra+'\n</head>',1)
html=html.replace('</body>', '<script>\n'+(root/'phone.js').read_text()+'\n</script></body>')
assert 'gostop-authority.jwshin1.workers.dev' in html and 'gostop-authority-dev.jwshin1.workers.dev' not in html
(root/'GoStop/Game.html').write_text(html)
print('Verified V1 files and packaged iPhone game')
