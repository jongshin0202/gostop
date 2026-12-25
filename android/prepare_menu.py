"""Adapt the generated Android copy only. The website is unchanged."""
from base64 import b64encode
from pathlib import Path

def prepare(root):
    index = root / "index.html"
    html = index.read_text(encoding="utf-8")
    splash = '<div id="gostopBootSplash" aria-hidden="true"><strong>GoStop <em>Live!</em></strong></div>'
    assert html.count(splash) == 1 and html.count("</head>") == 1
    # The browser fullscreen gate exits immediately when there is no splash.
    # Immersive mode is owned by GameActivity. Preserve the menu-ready cloak.
    html = html.replace(splash, "")
    html = html.replace('<script src="dev-fullscreen-return-prompt.js?v=20261107-training-modal-1"></script>', '')
    fan = b64encode(Path(__file__).with_name("menu-fan.webp").read_bytes()).decode()
    style = """<style id="android-menu">
    html.gostop-boot-pending,html.gostop-boot-pending body{background:#122a20!important}
    #soloStartOverlay .main-menu-floor-cards {
        background: center center / contain no-repeat url("data:image/webp;base64,""" + fan + '''") !important;
    }
    #soloStartOverlay .main-menu-floor-card {display:none!important}
    </style>'''
    html = html.replace("</head>",style+"\n</head>")
    assert 'id="gostopBootSplash"' not in html
    index.write_text(html, encoding="utf-8")

if __name__ == "__main__":
    prepare(Path("out/assets/game"))
