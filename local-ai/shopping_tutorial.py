"""Offline animated whiteboard tutorial. Pillow + FFmpeg + local Kokoro.
No generated assets, external media, paid APIs, or publishing.
"""
import argparse, json, math, os, shutil, subprocess, tempfile, uuid
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT=Path(__file__).resolve().parent
W,H,FPS=1280,720,12
INK="#18332d"; GREEN="#14674d"; PAPER="#fffdf6"; GRAY="#59726b"; GOLD="#b7791f"
SCENES=[
("01 / Choose your retailers","Open Smart Shopping. Choose two different supermarkets, for example LuLu and Nesto. The prices you enter are your own observations, not a live feed."),
("02 / Enter the same product","Enter milk, one litre. Type the price you observed at LuLu, eight riyals, and at Nesto, seven riyals. Always compare the same brand, size and quantity."),
("03 / Add your items","Tap Add item. Then add another product, like five kilograms of rice. For this example, enter thirty-two riyals at LuLu and thirty-six at Nesto."),
("04 / Compare your basket","Look at the totals. LuLu costs forty riyals, and Nesto costs forty-three. The split basket costs thirty-nine: buy milk at Nesto and rice at LuLu."),
("05 / Check your real savings","That saves one riyal compared with the cheapest single store, before travel. Fuel, parking, delivery charges and your time are excluded. Extra trips may cost more than you save."),
("06 / Manage your shopping list","Remove an item to update the totals. To change retailers, remove the current basket items first. If you have older unnamed prices, confirm their retailer names before adding them back.")
]
def fonts():
    root=Path(os.environ.get("WINDIR",r"C:\Windows"))/"Fonts"
    return {n:ImageFont.truetype(str(root/("segoeuib.ttf" if bold else "segoeui.ttf")),size) for n,size,bold in [("title",45,True),("head",31,True),("body",26,False),("small",20,False),("big",54,True)]}
def run(cmd,**kw): subprocess.run([str(x) for x in cmd],check=True,**kw)
def info(p): return json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(p)],text=True))
def duration(p): return float(info(p)["format"]["duration"])
def frame(index,progress,F):
    im=Image.new("RGB",(W,H),PAPER); d=ImageDraw.Draw(im)
    def txt(x,y,s,font="body",color=INK,anchor=None): d.text((x,y),s,font=F[font],fill=color,anchor=anchor)
    def box(x,y,w,h,label="",fill="#ffffff",outline=GREEN):
        d.rounded_rectangle((x,y,x+w,y+h),radius=15,fill=fill,outline=outline,width=3)
        if label: txt(x+w/2,y+h/2,label,"head",outline,"mm")
    def arrow(x,y,xx,yy):
        d.line([(x,y),(xx,yy)],fill=GREEN,width=5)
        angle=math.atan2(yy-y,xx-x)
        d.line([(xx-18*math.cos(angle-.5),yy-18*math.sin(angle-.5)),(xx,yy),(xx-18*math.cos(angle+.5),yy-18*math.sin(angle+.5))],fill=GREEN,width=5)
    def note(x,y,s,color=GRAY): txt(x,y,s,"small",color)
    def check(x,y): d.line([(x,y+12),(x+12,y+25),(x+36,y-3)],fill=GREEN,width=6)
    def cart(x,y):
        d.line([(x-20,y-25),(x,y-25),(x+15,y+25),(x+95,y+25),(x+110,y-10),(x+5,y-10)],fill=GREEN,width=4)
        for xx in [x+25,x+85]:d.ellipse((xx,y+35,xx+15,y+50),outline=GREEN,width=4)
    def cursor(x,y):
        d.polygon([(x,y),(x+4,y+34),(x+12,y+24),(x+25,y+30),(x+30,y+23),(x+15,y+17)],fill="#e8b65b",outline=INK)
    txt(64,32,"CYBERNEUM PLUS","small",GREEN); txt(64,70,SCENES[index][0],"title")
    d.line((64,135,1216,135),fill="#b6c9bf",width=2)
    if index==0:
        note(100,180,"FIRST RETAILER");box(100,215,460,95,"LuLu")
        if progress>.18: note(720,180,"SECOND RETAILER");box(720,215,460,95,"Nesto")
        if progress>.32: arrow(570,263,710,263);check(1160,340);txt(100,365,"Choose two different retailers.","head")
        if progress>.52: box(100,445,1080,75,"Manual price comparison",fill="#edf6ef");note(100,540,"Not a live price feed. Enter prices you have observed.")
        cursor(450+int(300*min(1,progress*2)),290)
    elif index==1:
        box(100,180,1080,390,fill="#ffffff",outline="#b6c9bf")
        note(140,208,"ITEM");box(140,240,1000,65,"Milk 1 L")
        if progress>.18: note(140,330,"LULU (SAR)");box(140,365,450,85,"8.00")
        if progress>.36: note(680,330,"NESTO (SAR)");box(680,365,450,85,"7.00")
        if progress>.56: check(140,484);txt(195,480,"Same brand + pack size + quantity","head")
        cursor(440 if progress<.36 else 1000,405)
    elif index==2:
        box(90,180,740,350,fill="#ffffff",outline="#b6c9bf")
        for x,s in [(120,"Item"),(430,"LuLu"),(630,"Nesto")]:txt(x,207,s,"head")
        d.line((115,254,800,254),fill=GRAY,width=2)
        for x,s in [(120,"Milk 1 L"),(430,"8.00"),(630,"7.00")]:txt(x,280,s)
        if progress>.28:
            for x,s in [(120,"Rice 5 kg"),(430,"32.00"),(630,"36.00")]:txt(x,380,s)
            d.line((115,350,800,350),fill="#d5ded8",width=2)
        box(875,215,290,90,"Add item",fill="#edf6ef")
        if progress>.12:cursor(1070,275);arrow(870,330,800,385)
        if progress>.55:cart(975,450);note(90,550,"The basket updates when you add or remove products.")
    elif index==3:
        for j,(name,amount) in enumerate([("LuLu","SAR 40"),("Nesto","SAR 43"),("Split basket","SAR 39")]):
            if progress<j*.17:continue
            x=90+j*385;box(x,190,340,180,fill="#e6f4e9" if j==2 else "white")
            txt(x+170,230,name,"head",GREEN,"mm");txt(x+170,305,amount,"big",GREEN,"mm")
        if progress>.52: arrow(1000,380,1000,425);box(160,435,960,85,"Milk at Nesto + rice at LuLu")
        if progress>.72:txt(640,555,"SAR 1 gross saving vs. best single store","head",GREEN,"mm")
    elif index==4:
        box(90,180,1100,105,"Gross saving: SAR 1",fill="#edf6ef")
        if progress>.13:
            box(90,310,1100,220,fill="#fff4d8",outline=GOLD)
            txt(125,335,"CAUTION: TRAVEL EXPENSES EXCLUDED","head",GOLD)
            for j,s in enumerate(["Fuel and travel","Parking and delivery","Time spent visiting stores"]):
                if progress>.19+j*.12:txt(140,393+j*38,"- "+s,"body",INK)
        if progress>.65:txt(640,570,"Actual net savings may be lower.","head",GOLD,"mm")
    else:
        box(90,180,1100,95,"Remove an item to update the totals")
        if progress>.23:box(90,310,1100,95,"Empty the basket to change retailers")
        if progress>.50:box(90,440,1100,95,"Confirm old unnamed prices before assigning")
        if progress>.75:check(1140,560);note(90,560,"Ready to compare your own shopping list.")
    d.line((64,610,1216,610),fill="#b6c9bf",width=2)
    txt(64,630,"Illustrative prices only  |  Travel costs excluded","small",GRAY)
    txt(1216,630,f"{index+1}/6","small",GREEN,"ra")
    d.rounded_rectangle((64,676,1216,686),radius=5,fill="#dbe5dd")
    d.rounded_rectangle((64,676,64+max(10,int(1152*(index+progress)/6)),686),radius=5,fill=GREEN)
    return im
def vtt(t):
    ms=round(t*1000);h,ms=divmod(ms,3600000);m,ms=divmod(ms,60000);s,ms=divmod(ms,1000)
    return f"{h:02}:{m:02}:{s:02}.{ms:03}"
def encode_scene(i,wav,out,n,F):
    length=n/FPS
    cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","pipe:0","-i",str(wav),"-af","apad","-t",f"{length:.6f}","-c:v","libx264","-preset","fast","-crf","22","-pix_fmt","yuv420p","-r","24","-c:a","aac","-ar","48000","-ac","2","-b:a","128k",str(out)]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    try:
        for k in range(n):p.stdin.write(frame(i,k/max(1,n-1),F).tobytes())
        p.stdin.close()
        if p.wait()!=0:raise RuntimeError("FFmpeg scene encoding failed")
    except BaseException:
        p.kill();p.wait();raise
def main():
    a=argparse.ArgumentParser();a.add_argument("--output",type=Path,required=True);a.add_argument("--work",type=Path,required=True);a.add_argument("--voice-python",type=Path,required=True);args=a.parse_args()
    for x in ("ffmpeg","ffprobe"):
        if not shutil.which(x):raise RuntimeError(x+" missing from PATH")
    work=args.work.resolve()/"tutorial_runs"/uuid.uuid4().hex;work.mkdir(parents=True)
    story=work/"storyboard.json";story.write_text(json.dumps([{"title":t,"narration":n} for t,n in SCENES],indent=2),encoding="utf-8")
    print("Generating local neural narration...",flush=True)
    run([args.voice_python,ROOT/"neural_voice.py",story],timeout=1800)
    F=fonts();offset=0;captions=["WEBVTT",""]
    for i,(title,narration) in enumerate(SCENES):
        wav=work/f"voice_{i+1}.wav";n=math.ceil(max(5,duration(wav)+.45)*FPS)
        print("Rendering",title,flush=True);encode_scene(i,wav,work/f"scene_{i+1}.mp4",n,F)
        captions.extend([f"{vtt(offset)} --> {vtt(offset+n/FPS)}",narration,""]);offset+=n/FPS
    (work/"concat.txt").write_text("".join(f"file 'scene_{i+1}.mp4'\n" for i in range(len(SCENES))),encoding="ascii")
    final=work/"smart-shopping-tutorial.mp4"
    run(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","concat","-safe","1","-i",work/"concat.txt","-c","copy","-movflags","+faststart",final],timeout=600)
    p=info(final);v=next(s for s in p["streams"] if s["codec_type"]=="video");audio=next(s for s in p["streams"] if s["codec_type"]=="audio")
    if (v["width"],v["height"],v["codec_name"],audio["codec_name"])!=(W,H,"h264","aac") or abs(duration(final)-offset)>1.5:raise RuntimeError("Final tutorial verification failed")
    (work/"smart-shopping-tutorial.vtt").write_text("\n".join(captions)+"\n",encoding="utf-8")
    frame(0,1,F).save(work/"smart-shopping-tutorial.png")
    out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    for name in ("smart-shopping-tutorial.vtt","smart-shopping-tutorial.png","smart-shopping-tutorial.mp4"):
        tmp=out/(name+".tmp");shutil.copyfile(work/name,tmp);tmp.replace(out/name)
    (work/"ffprobe.json").write_text(json.dumps(p,indent=2),encoding="utf-8")
    print("SUCCESS:",out/"smart-shopping-tutorial.mp4",flush=True)
if __name__=="__main__":main()
