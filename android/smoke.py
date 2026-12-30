import subprocess as sp, time, re, xml.etree.ElementTree as ET
def adb(*a):
    return sp.check_output(['adb','shell',*a],text=True)
width,height=map(int,re.findall(r'([0-9]+)x([0-9]+)',adb('wm','size'))[-1])
for label in ['friendly gaming','training mode','opening strategy']:
    for retry in range(9):
        time.sleep(2)
        adb('uiautomator','dump','/sdcard/ui.xml')
        dump=adb('cat','/sdcard/ui.xml')
        if '<hierarchy' not in dump: continue
        root=ET.fromstring(dump)
        print('Visible labels:',[n.get('text') for n in root.iter('node') if n.get('text')][:10])
        tip=next((n for n in root.iter('node') if n.get('text','').lower()=='got it'),None)
        if tip is not None:
            x,y,r,b=map(int,re.findall(r'\d+',tip.get('bounds')))
            adb('input','tap',str((x+r)//2),str((y+b)//2))
            continue
        assert 'tap to start' not in dump.lower() and 'tap again for full screen' not in dump.lower()
        if label=='friendly gaming' and 'friendly gaming' in dump.lower():
            assert 'competitive gaming' in dump.lower()
            assert 'learning center' not in dump.lower() and 'how to play' in dump.lower()
            print('Single How to Play entry')
            with open('/tmp/menu.png','wb') as out:
                sp.run(['adb','exec-out','screencap','-p'],stdout=out,check=True)
            print('Cold launch to menu without a game tap')
        for n in root.iter('node'):
            if (label in (n.get('text','')+' '+n.get('content-desc','')).lower() or (label=='training mode' and n.get('text','').lower()=='practice')):
                print("Offline UI verified:",label)
                x,y,r,b=map(int,re.findall(r'\d+',n.get('bounds')))
                if label!='opening strategy': adb('input','tap',str((x+r)//2),str((y+b)//2))
                break
        else: continue
        break
    else:
        print([n.get('text') for n in root.iter('node') if n.get('text')][:16])
        raise AssertionError(label)
