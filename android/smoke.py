import subprocess as sp, time, re, xml.etree.ElementTree as ET
def adb(*a):
    return sp.check_output(['adb','shell',*a],text=True)
width,height=map(int,re.findall(r'([0-9]+)x([0-9]+)',adb('wm','size'))[-1])
def press(x,y):
    adb('input','swipe',str(x),str(y),str(x),str(y),'110')
for label in ['how to play','back to game','friendly gaming','training mode','opening strategy']:
    for retry in range(14):
        time.sleep(1)
        try:
            dest=f'/sdcard/ui{retry}.xml'
            adb('rm','-f',dest)
            adb('uiautomator','dump',dest)
            dump=adb('cat',dest)
        except sp.CalledProcessError: continue
        if '<hierarchy' not in dump: continue
        root=ET.fromstring(dump)
        print('Visible labels:',[n.get('text') for n in root.iter('node') if n.get('text')][:10])
        tip=next((n for n in root.iter('node') if n.get('text','').lower()=='got it'),None)
        if tip is not None:
            x,y,r,b=map(int,re.findall(r'\d+',tip.get('bounds')))
            press((x+r)//2,(y+b)//2)
            continue
        assert 'tap to start' not in dump.lower() and 'tap again for full screen' not in dump.lower()
        if 'attract mode' in dump.lower():
            adb('input','tap',str(width//2),str(height//2))
            continue
        if label=='training mode' and 'training mode' not in dump.lower() and 'practice' not in dump.lower() and 'friendly gaming' in dump.lower():
            friendly=next(n for n in root.iter('node') if 'friendly gaming' in (n.get('text','')+' '+n.get('content-desc','')).lower())
            x,y,r,b=map(int,re.findall(r'\d+',friendly.get('bounds')))
            press((x+r)//2,(y+b)//2)
            continue
        if label=='how to play' and 'friendly gaming' in dump.lower():
            assert 'competitive gaming' in dump.lower()
            assert 'learning center' not in dump.lower() and 'how to play' in dump.lower()
            print('Single How to Play entry')
            with open('/tmp/menu.png','wb') as out:
                sp.run(['adb','exec-out','screencap','-p'],stdout=out,check=True)
            print('Cold launch to menu without a game tap')
        for n in root.iter('node'):
            if (label in (n.get('text','')+' '+n.get('content-desc','')).lower() or (label=='back to game' and 'close guide' in n.get('content-desc','').lower()) or (label=='training mode' and n.get('text','').lower()=='practice')):
                print("Offline UI verified:",label)
                x,y,r,b=map(int,re.findall(r'\d+',n.get('bounds')))
                print('Target:',n.get('bounds'))
                if label=='back to game':
                    with open('/tmp/guide.png','wb') as out:
                        sp.run(['adb','exec-out','screencap','-p'],stdout=out,check=True)
                if label!='opening strategy': press((x+r)//2,(y+b)//2)
                break
        else:
            print('Screen:',[n.get('text') or n.get('content-desc') for n in root.iter('node') if n.get('text') or n.get('content-desc')][-12:])
            if retry%2==1 and label=='back to game' and 'how to play' in dump.lower():
                press(868,1497)
            continue
        break
    else:
        print([n.get('text') for n in root.iter('node') if n.get('text')][:16])
        raise AssertionError(label)
