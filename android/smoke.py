import subprocess as sp, time, re, xml.etree.ElementTree as ET
def adb(*a):
    return sp.check_output(['adb','shell',*a],text=True)
for label in ['friendly gaming','training mode','opening strategy']:
    for retry in range(6):
        time.sleep(2)
        adb('uiautomator','dump','/sdcard/ui.xml')
        root=ET.fromstring(adb('cat','/sdcard/ui.xml'))
        for n in root.iter('node'):
            if label in (n.get('text','')+' '+n.get('content-desc','')).lower():
                print("Offline UI verified:",label)
                x,y,r,b=map(int,re.findall(r'\d+',n.get('bounds')))
                if label!='opening strategy': adb('input','tap',str((x+r)//2),str((y+b)//2))
                break
        else: continue
        break
    else:
        print([n.get('text') for n in root.iter('node') if n.get('text')][:16])
        raise AssertionError(label)
