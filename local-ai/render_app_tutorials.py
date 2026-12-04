"""Nine offline app tutorials, using the approved shopping renderer's visual system."""
import argparse, hashlib, json, math, os, shutil, subprocess, sys, traceback, uuid
from pathlib import Path
from PIL import Image, ImageDraw
import shopping_tutorial as st

ROOT=Path(__file__).resolve().parent
W,H,FPS=st.W,st.H,st.FPS
INK,GREEN,PAPER,GRAY=st.INK,st.GREEN,st.PAPER,st.GRAY
def wrap(d,s,font,width):
    lines=[]; line=""
    for word in s.split():
        nxt=(line+" "+word).strip()
        if line and d.textlength(nxt,font=font)>width:lines.append(line);line=word
        else:line=nxt
    if line:lines.append(line)
    return lines
def draw_icon(d,kind,x,y):
    def line(points,w=6):d.line([(x+a,y+b) for a,b in points],fill=GREEN,width=w,joint="curve")
    def rect(a,b,c,e):d.rounded_rectangle((x+a,y+b,x+c,y+e),radius=10,outline=GREEN,width=5)
    def ellipse(a,b,c,e):d.ellipse((x+a,y+b,x+c,y+e),outline=GREEN,width=5)
    if kind=="search":ellipse(25,20,135,130);line([(118,118),(174,176)],10)
    elif kind=="tag":line([(20,65),(90,20),(175,105),(105,180),(20,95),(20,65)]);ellipse(39,58,58,77)
    elif kind=="store":line([(10,75),(30,25),(170,25),(190,75),(10,75)]);rect(25,75,175,180);rect(80,115,120,180)
    elif kind=="wallet":rect(15,45,180,155);rect(115,82,190,125);ellipse(130,96,143,109)
    elif kind=="chart":line([(20,20),(20,180),(185,180)]);line([(35,145),(80,112),(115,126),(175,45)]);line([(145,45),(175,45),(175,75)])
    elif kind in ("list","document"):rect(38,12,165,185);line([(65,50),(140,50)]);line([(65,85),(140,85)]);line([(65,120),(140,120)]);line([(65,155),(115,155)])
    elif kind=="book":line([(15,35),(85,35),(100,50),(115,35),(185,35),(185,165),(115,165),(100,178),(85,165),(15,165),(15,35)]);line([(100,50),(100,178)])
    elif kind=="calc":rect(48,10,152,190);rect(61,25,139,64)
    elif kind=="calendar":rect(15,35,185,185);line([(15,75),(185,75)]);line([(55,15),(55,50)]);line([(145,15),(145,50)]);line([(48,120),(75,147),(147,99)])
    elif kind=="download":line([(100,15),(100,135)]);line([(60,100),(100,145),(140,100)]);line([(25,150),(25,185),(175,185),(175,150)])
    elif kind=="lock":rect(35,80,165,180);d.arc((x+58,y+10,x+142,y+110),180,360,fill=GREEN,width=6);line([(100,115),(100,150)])
    elif kind=="cards":rect(15,20,125,110);rect(70,90,185,180);line([(38,55),(100,55)]);line([(95,125),(160,125)])
    elif kind=="plane":line([(15,95),(80,85),(135,15),(153,20),(130,85),(185,98),(180,112),(130,118),(153,175),(135,180),(80,120),(15,110),(15,95)])
    else:ellipse(10,10,190,190);line([(52,100),(85,135),(151,63)],9)
    if kind=="calc":
        for yy in (83,115,147):
            for xx in (67,101,135):ellipse(xx-5,yy-5,xx+5,yy+5)
def frame(app,i,p,F):
    scene=app["scenes"][i];im=Image.new("RGB",(W,H),PAPER);d=ImageDraw.Draw(im)
    def text(x,y,s,font="body",color=INK,anchor=None):d.text((x,y),s,font=F[font],fill=color,anchor=anchor)
    text(64,28,"CYBERNEUM PLUS  /  "+app["title"].upper(),"small",GREEN)
    text(64,70,f"{i+1:02} / {scene['title']}","title")
    d.line((64,137,1216,137),fill="#b6c9bf",width=2)
    d.rounded_rectangle((65,190,345,545),radius=22,fill="#edf6ef",outline=GREEN,width=3)
    draw_icon(d,scene["icon"],105,250)
    text(205,500,"STEP "+str(i+1),"head",GREEN,"mm")
    for j,label in enumerate(scene["labels"]):
        if p<j*.19:continue
        y=185+j*122
        d.rounded_rectangle((390,y,1215,y+101),radius=16,fill="#ffffff" if j<2 else "#edf6ef",outline=GREEN,width=3)
        d.ellipse((410,y+30,450,y+70),outline=GREEN,width=3)
        text(430,y+50,str(j+1),"small",GREEN,"mm")
        lines=wrap(d,label,F["head"],710)
        if len(lines)>2:raise ValueError("On-screen label too long: "+label)
        for k,s in enumerate(lines):text(475,y+50+(k-(len(lines)-1)/2)*34,s,"head",INK,"lm")
        if j<2 and p>(j+1)*.19:d.line((803,y+103,803,y+120),fill=GREEN,width=4)
    if p>.7:d.line([(1154,562),(1166,574),(1192,544)],fill=GREEN,width=6)
    d.line((64,610,1216,610),fill="#b6c9bf",width=2)
    text(64,630,"Step-by-step guide  |  Example values only","small",GRAY)
    text(1216,630,f"{i+1}/{len(app['scenes'])}","small",GREEN,"ra")
    d.rounded_rectangle((64,676,1216,686),radius=5,fill="#dbe5dd")
    end_x=64+max(10,int(1152*(i+p)/len(app["scenes"])))
    d.rounded_rectangle((64,676,end_x,686),radius=5,fill=GREEN)
    return im
def encode(app,i,wav,out,n,F):
    cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","pipe:0","-i",str(wav),"-af","apad","-t",f"{n/FPS:.6f}","-c:v","libx264","-preset","fast","-crf","22","-pix_fmt","yuv420p","-r","24","-c:a","aac","-ar","48000","-ac","2","-b:a","128k",str(out)]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    try:
        for k in range(n):p.stdin.write(frame(app,i,k/max(1,n-1),F).tobytes())
        p.stdin.close()
        if p.wait()!=0:raise RuntimeError("FFmpeg scene encoding failed")
    except BaseException:
        if p.poll() is None:p.kill()
        p.wait();raise
def valid_video(path):
    p=st.info(path);v=next(s for s in p["streams"] if s["codec_type"]=="video");a=next(s for s in p["streams"] if s["codec_type"]=="audio")
    length=float(p["format"]["duration"])
    if (v["width"],v["height"],v["codec_name"],a["codec_name"])!=(W,H,"h264","aac") or not 10<length<300:raise ValueError("Invalid video format or duration")
    return p,length
def render(app,out,work,voice,F,force):
    name=app["id"]+"-tutorial"
    digest=hashlib.sha256(json.dumps(app,sort_keys=True,ensure_ascii=False).encode()+Path(__file__).read_bytes()+(ROOT/"neural_voice.py").read_bytes()+os.environ.get("CYBERNEUM_VOICE","af_heart").encode()+os.environ.get("CYBERNEUM_VOICE_SPEED","0.96").encode()).hexdigest()
    marker=out/(name+".json")
    if not force and all((out/(name+ext)).is_file() for ext in (".mp4",".vtt",".png",".json")):
        try:
            if json.loads(marker.read_text(encoding="utf-8"))["digest"]==digest:
                _,length=valid_video(out/(name+".mp4"))
                return {"app":app["id"],"status":"skipped_verified","seconds":length}
        except Exception:pass
    run=work/"tutorial_runs"/(app["id"]+"-"+uuid.uuid4().hex);run.mkdir(parents=True)
    story=run/"storyboard.json";story.write_text(json.dumps(app["scenes"],ensure_ascii=False,indent=2),encoding="utf-8")
    st.run([voice,ROOT/"neural_voice.py",story],timeout=1800)
    offset=0; captions=["WEBVTT",""]
    for i,s in enumerate(app["scenes"]):
        wav=run/f"voice_{i+1}.wav";n=math.ceil(max(5,st.duration(wav)+.45)*FPS)
        print(app["title"],"—",s["title"],flush=True);encode(app,i,wav,run/f"scene_{i+1}.mp4",n,F)
        captions.extend([f"{st.vtt(offset)} --> {st.vtt(offset+n/FPS)}",s["narration"],""]);offset+=n/FPS
    (run/"concat.txt").write_text("".join(f"file 'scene_{i+1}.mp4'\n" for i in range(len(app["scenes"]))),encoding="ascii")
    final=run/(name+".mp4")
    st.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","concat","-safe","1","-i",run/"concat.txt","-c","copy","-movflags","+faststart",final],timeout=600)
    p,length=valid_video(final)
    if abs(length-offset)>1.5:raise ValueError("Duration mismatch")
    (run/(name+".vtt")).write_text("\n".join(captions)+"\n",encoding="utf-8")
    frame(app,0,1,F).save(run/(name+".png"))
    (run/(name+".json")).write_text(json.dumps({"digest":digest,"seconds":length},indent=2),encoding="utf-8")
    (run/"ffprobe.json").write_text(json.dumps(p,indent=2),encoding="utf-8")
    for ext in (".vtt",".png",".mp4",".json"):
        tmp=out/(name+ext+".tmp");shutil.copyfile(run/(name+ext),tmp);tmp.replace(out/(name+ext))
    return {"app":app["id"],"status":"completed","seconds":length}
def main():
    p=argparse.ArgumentParser();p.add_argument("--output",type=Path,required=True);p.add_argument("--work",type=Path,required=True);p.add_argument("--voice-python",type=Path,required=True);p.add_argument("--force",action="store_true");p.add_argument("--app",action="append");p.add_argument("--check",action="store_true");args=p.parse_args()
    apps=json.loads((ROOT/"app_tutorials.json").read_text(encoding="utf-8"))["apps"]
    expected={"deals","savings","budget","ksa","learning","reminders","career","languages","travel"}
    if len(apps)!=9 or {a["id"] for a in apps}!=expected:raise ValueError("Unexpected app set")
    if args.app and not set(args.app)<=expected:raise ValueError("Unknown app")
    F=st.fonts()
    for app in apps:
        if len(app["scenes"])!=4:raise ValueError("Expected four steps")
        for i in range(4):frame(app,i,1,F)
    if args.check:print("PASS 36 storyboard frames");return 0
    for exe in ("ffmpeg","ffprobe"):
        if not shutil.which(exe):raise RuntimeError(exe+" missing")
    out=args.output.resolve();work=args.work.resolve();out.mkdir(parents=True,exist_ok=True);work.mkdir(parents=True,exist_ok=True)
    lock=work/"app_tutorials.lock";fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY);os.close(fd)
    report=[]
    try:
        for app in apps:
            if args.app and app["id"] not in args.app:continue
            try:result=render(app,out,work,args.voice_python,F,args.force)
            except Exception as e:
                traceback.print_exc();result={"app":app["id"],"status":"failed","error":str(e)}
            report.append(result);print(json.dumps(result),flush=True)
            (work/"app_tutorials_report.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    finally:lock.unlink(missing_ok=True)
    return int(any(r["status"]=="failed" for r in report))
if __name__=="__main__":sys.exit(main())
