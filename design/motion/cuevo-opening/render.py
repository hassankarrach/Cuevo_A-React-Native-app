"""Render a five-second Cuevo motion study from existing product assets."""
from pathlib import Path
import math, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).parent
W,H,FPS = 720,900,30
ORANGE=(255,70,27); INK=(39,29,29); PURPLE=(91,29,111)
fontpath=ROOT/'mobile/assets/fonts/lufga/Lufga-Bold.otf'
def font(n): return ImageFont.truetype(str(fontpath),n)
def ease(x):
    x=max(0,min(1,x)); return 1-(1-x)**3
def smooth(x):
    x=max(0,min(1,x)); return x*x*(3-2*x)
art=Image.open(ROOT/'mobile/assets/illustrations/cuevo-welcome-art.png').convert('RGBA')
screen=Image.open(OUT/'welcome-screen.png').convert('RGBA')
# Retain the actual screenshot; no regeneration of its typography or artwork.
def paste(im,asset,x,y,width,angle=0,alpha=1):
    a=asset.resize((max(1,int(width)),max(1,int(width*asset.height/asset.width))),Image.Resampling.LANCZOS)
    if angle:a=a.rotate(angle,Image.Resampling.BICUBIC,expand=True)
    if alpha<1:a.putalpha(a.getchannel('A').point(lambda v:int(v*alpha)))
    im.alpha_composite(a,(int(x-a.width/2),int(y-a.height/2)))
def text(im,s,x,y,size,color,alpha=1):
    layer=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(layer)
    d.text((x,y),s,font=font(size),fill=(*color,int(255*alpha)),anchor='mm')
    im.alpha_composite(layer)
def ribbon(im,t,offset=0):
    layer=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(layer)
    pts=[]
    for k in range(181):
        u=k/180; x=-180+1080*u
        y=610+130*math.sin(u*math.pi*2+t*1.5)+offset
        pts.append((x,y))
    d.line(pts,fill=ORANGE,width=45,joint='curve')
    d.line([(x,y-8) for x,y in pts],fill=(255,132,82),width=9,joint='curve')
    im.alpha_composite(layer)
def record(im,x,y,r,rot):
    d=ImageDraw.Draw(im); d.ellipse((x-r,y-r,x+r,y+r),fill=PURPLE)
    for rr in [r*.72,r*.81,r*.9]:d.ellipse((x-rr,y-rr,x+rr,y+rr),outline=(125,55,142),width=2)
    d.ellipse((x-r*.30,y-r*.30,x+r*.30,y+r*.30),fill=(255,221,171))
    d.ellipse((x-5,y-5,x+5,y+5),fill=PURPLE)
    a=rot; d.line((x+math.cos(a)*r*.4,y+math.sin(a)*r*.4,x+math.cos(a)*r*.8,y+math.sin(a)*r*.8),fill=(165,95,170),width=3)
def render(t):
    yy,xx=np.mgrid[0:H,0:W]
    g=np.exp(-(((xx-620)/480)**2+((yy-100)/360)**2))[:,:,None]
    base=np.array([255,252,248])-(g*np.array([0,28,34]))
    im=Image.fromarray(base.clip(0,255).astype('uint8')).convert('RGBA')
    if t<1.45:
        p=ease(t/.7); exit=smooth((t-1.05)/.4)
        text(im,'Your music.',W/2-500*(1-p)-exit*850,355,87,INK)
        p2=ease((t-.19)/.65)
        text(im,'Better together.',W/2+650*(1-p2)+exit*850,454,64,ORANGE)
        d=ImageDraw.Draw(im)
        for i in range(5):
            x=310+i*25; h=14+28*(.5+.5*math.sin(t*9+i))
            d.rounded_rectangle((x,570-h,x+12,570+h),radius=6,fill=ORANGE)
    elif t<3.05:
        im=Image.new('RGBA',(W,H),(255,255,255,255))
        p=ease((t-1.45)/.65)
        text(im,'FEEL THE CONNECTION',360,100,21,PURPLE)
        record(im,105-170*(1-p),300,83,t*2)
        paste(im,art,375+300*(1-p),560,610+35*math.sin((t-1.45)*1.2),-4+4*p)
        text(im,'cuevo',360,182,100,ORANGE)
        for j,(x,y) in enumerate([(630,310),(85,700),(620,735)]):
            y+=math.sin(t*3+j)*12
            d=ImageDraw.Draw(im)
            d.rounded_rectangle((x-29,y-29,x+29,y+29),radius=18,fill=ORANGE)
            d.polygon([(x-7,y-13),(x-7,y+13),(x+14,y)],fill=(255,239,218))
        ribbon(im,t,170*(1-p))
    else:
        p=ease((t-3.05)/.9)
        text(im,'Your next shared obsession.',360,110,34,INK)
        # Device and screen are composited together, with a soft ground shadow.
        pw=262+48*(1-p); ph=pw*screen.height/screen.width
        device=Image.new('RGBA',(int(pw+20),int(ph+20)))
        d=ImageDraw.Draw(device); d.rounded_rectangle((0,0,device.width-1,device.height-1),radius=43,fill=(27,22,27))
        sc=screen.resize((int(pw),int(ph)),Image.Resampling.LANCZOS)
        mask=Image.new('L',sc.size); ImageDraw.Draw(mask).rounded_rectangle((0,0,sc.width,sc.height),radius=35,fill=255)
        sc.putalpha(mask);device.alpha_composite(sc,(10,10))
        shadow=Image.new('RGBA',(W,H)); sd=ImageDraw.Draw(shadow)
        sd.ellipse((180,790,550,835),fill=(60,20,40,55));shadow=shadow.filter(ImageFilter.GaussianBlur(22));im.alpha_composite(shadow)
        record(im,80-150*(1-p),440,85,t)
        record(im,665+150*(1-p),680,60,-t)
        paste(im,device,360+420*(1-p),480,device.width,-12*(1-p))
        text(im,'cuevo',360,844,43,ORANGE)
    # Broad foreground ribbon wipes join the three compositions.
    for cut in [1.45,3.05]:
        delta=t-cut
        if abs(delta)<.22:
            x=int(-1000+(delta+.22)/.44*2700)
            lay=Image.new('RGBA',(W,H));d=ImageDraw.Draw(lay)
            d.polygon([(x-420,-100),(x+180,-100),(x+650,H+100),(x+50,H+100)],fill=ORANGE)
            d.line([(x+155,-100),(x+625,H+100)],fill=(255,145,87),width=16)
            im.alpha_composite(lay)
    return im.convert('RGB')

if __name__=='__main__':
    proc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libx264','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT/'cuevo-opening-v1.mp4')],stdin=subprocess.PIPE)
    for i in range(150):proc.stdin.write(render(i/FPS).tobytes())
    proc.stdin.close()
    if proc.wait():raise RuntimeError('Video encoding failed')
    sheet=Image.new('RGB',(W*3//2,H),'white')
    for i,t in enumerate([.65,2.1,4.5]):sheet.paste(render(t).resize((W//2,H//2)),(i*W//2,H//4))
    sheet.save(OUT/'preview.jpg')
    print(OUT/'cuevo-opening-v1.mp4')
