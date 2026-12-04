"""Produce a local 4-scene narrated Cyberneum preview. No publishing or paid APIs."""
import argparse, json, math, os, shutil, subprocess, sys, time, uuid
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
from PIL import Image, ImageDraw, ImageFont
import video_runner as vr

ROOT=Path(__file__).resolve().parent
WORK=vr.WORK.resolve()
SCENES=[
("Shop smarter.","Meet Cyberneum Plus, a smarter way to plan your everyday shopping.",None),
("Compare your basket.","Compare prices you find and plan your grocery basket.","Editorial photo of a grocery basket beside a blank checklist, teal studio background, no text, no logos"),
("Track your savings.","Record your savings and keep track of your monthly spending.","Editorial photo of a calculator, grocery bags and blank notebook on a neutral table, no readable text, no logos"),
("Discover Cyberneum Plus.","Explore the Cyberneum Plus concept at Cyberneum dot space.","Premium editorial photo of a kitchen counter with fresh groceries, warm light, teal accents, no text, no logos")]
def run(cmd,folder,log,env=None,timeout=600):
    with log.open("a",encoding="utf-8") as f:
        f.write("\n"+repr([str(x) for x in cmd])+"\n"); f.flush()
        subprocess.run([str(x) for x in cmd],cwd=folder,stdout=f,stderr=subprocess.STDOUT,check=True,timeout=timeout,env=env)
def probe(path):
    return json.loads(subprocess.run(["ffprobe","-v","error","-show_format","-show_streams","-of","json",str(path)],capture_output=True,text=True,check=True,timeout=60).stdout)
def duration(path): return float(probe(path)["format"]["duration"])
def previous_clip():
    for p in sorted((WORK/"video_runs").glob("*/job.json"),key=lambda p:p.stat().st_mtime,reverse=True):
        if json.loads(p.read_text(encoding="utf-8")).get("status")=="completed":
            for f in p.parent.glob("native.*"):
                if f.suffix.lower() in (".mp4",".mov",".webm",".mkv"): return f
    raise RuntimeError("No completed native LTX video found")
def make_image(prompt,folder,ident,i,job,save):
    g=json.loads((ROOT/"workflows"/"sdxl_poster_api.json").read_text(encoding="utf-8-sig"))
    g["1"]["inputs"]["ckpt_name"]="DreamShaper_8_pruned.safetensors"
    g["2"]["inputs"]["text"]=prompt
    g["4"]["inputs"].update(width=512,height=512,batch_size=1)
    g["5"]["inputs"].update(seed=42+i,steps=20)
    g["7"]["inputs"]["filename_prefix"]=f"Cyberneum_Ad_{ident}_{i}"
    vr.validate(g,vr.api("/object_info",timeout=90))
    vr.dump(folder/f"scene_{i}_workflow.json",g)
    save(f"submitting_scene_{i}")
    pid=vr.api("/prompt",{"prompt":g,"client_id":ident},timeout=120)["prompt_id"]
    job.setdefault("prompt_ids",{})[str(i)]=pid
    save(f"rendering_scene_{i}")
    deadline=time.monotonic()+1800
    while time.monotonic()<deadline:
        entry=vr.api("/history/"+pid,timeout=60).get(pid)
        if entry:
            vr.dump(folder/f"scene_{i}_history.json",entry)
            if entry.get("status",{}).get("status_str")=="error": raise RuntimeError(f"Scene {i} failed: inspect history")
            if entry.get("status",{}).get("completed"):
                asset=entry["outputs"]["7"]["images"][0]
                query=urlencode({"filename":asset["filename"],"subfolder":asset.get("subfolder",""),"type":asset.get("type","output")})
                with urlopen(vr.BASE+"/view?"+query,timeout=60) as res: data=res.read(25*1024*1024+1)
                if len(data)>25*1024*1024 or not data.startswith(b"\x89PNG\r\n\x1a\n"): raise RuntimeError("Invalid PNG")
                target=folder/f"scene_{i}.png"; target.write_bytes(data)
                with Image.open(target) as im: im.verify()
                return target
        time.sleep(3)
    raise TimeoutError("Image render unconfirmed. Inspect prompt ID before retry.")
def speak(text,wav,folder,log):
    script=r"""
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $v = $s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en' } | Select-Object -First 1
    if (!$v) { throw 'No enabled English desktop voice installed' }
    $s.SelectVoice($v.VoiceInfo.Name)
    $s.SetOutputToWaveFile($env:CYBER_WAV)
    $s.Speak($env:CYBER_TEXT)
    $s.SetOutputToNull()
} finally { $s.Dispose() }
"""
    env=os.environ.copy(); env.update(CYBER_TEXT=text,CYBER_WAV=str(wav))
    run(["powershell.exe","-NoProfile","-NonInteractive","-Command",script],folder,log,env,120)
    if not wav.is_file() or duration(wav)<=0: raise RuntimeError("Narration WAV missing")
def font(size,bold=False):
    return ImageFont.truetype(str(Path(os.environ.get("WINDIR",r"C:\Windows"))/"Fonts"/("segoeuib.ttf" if bold else "segoeui.ttf")),size)
def wrap(draw,text,f,width):
    lines=[]; line=""
    for w in text.split():
        s=(line+" "+w).strip()
        if line and draw.textlength(s,font=f)>width: lines.append(line); line=w
        else: line=s
    if line: lines.append(line)
    return lines
def overlay(path,headline,caption,i):
    im=Image.new("RGBA",(1080,1920),(17,49,43,255)); d=ImageDraw.Draw(im)
    d.rounded_rectangle((72,112,1008,172),radius=30,fill="#1f5346")
    d.text((100,121),"CYBERNEUM PLUS",font=font(31,True),fill="#a5e3ce")
    f=font(65,True)
    while d.textlength(headline,font=f)>940: f=font(f.size-2,True)
    d.text((540,248),headline,font=f,anchor="mm",fill="white")
    d.rectangle((60,365,1019,1324),fill=(0,0,0,0))
    for j,line in enumerate(wrap(d,caption,font(46),900)):
        d.text((540,1410+j*62),line,font=font(46),anchor="mm",fill="white")
    d.text((540,1665),"Visit Cyberneum.space",font=font(46,True),anchor="mm",fill="#a5e3ce")
    d.text((540,1745),"CONCEPT PREVIEW  |  "+str(i)+"/4",font=font(28),anchor="mm",fill="#c3d4cd")
    d.text((540,1800),"Planned membership: SAR 10/month",font=font(30),anchor="mm",fill="#c3d4cd")
    im.save(path)
def stamp(t):
    ms=round(t*1000); h,ms=divmod(ms,3600000); m,ms=divmod(ms,60000); s,ms=divmod(ms,1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"
def segment(media,wav,art,out,length,folder,log,moving):
    if moving:
        inp=["-i",media]
        filt="fps=24,scale=960:960:force_original_aspect_ratio=increase,crop=960:960,setsar=1,tpad=stop_mode=clone:stop_duration=60"
    else:
        inp=["-loop","1","-framerate","24","-i",media]
        filt="scale=1200:1200:force_original_aspect_ratio=increase,crop=1200:1200,zoompan=z='min(1.09,1+0.00065*on)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=960x960:fps=24,setsar=1"
    fc=f"[0:v]{filt},pad=1080:1920:60:365:color=0x11312b[base];[base][1:v]overlay=0:0:format=auto,format=yuv420p[v];[2:a]aresample=48000,apad[a]"
    run(["ffmpeg","-hide_banner","-loglevel","error","-y",*inp,"-loop","1","-framerate","24","-i",art,"-i",wav,"-filter_complex_threads","1","-filter_complex",fc,"-map","[v]","-map","[a]","-t",f"{length:.6f}","-r","24","-c:v","libx264","-preset","fast","-crf","21","-pix_fmt","yuv420p","-c:a","aac","-ar","48000","-ac","2","-b:a","128k",out],folder,log)
def main():
    p=argparse.ArgumentParser(); p.add_argument("--reuse-images",action="store_true"); args=p.parse_args()
    WORK.mkdir(parents=True,exist_ok=True)
    lock=WORK/"pipeline.lock"; fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY); os.close(fd)
    folder=job=None
    try:
        ident=uuid.uuid4().hex; folder=WORK/"ad_runs"/ident; folder.mkdir(parents=True); log=folder/"production.log"
        job={"id":ident,"publish":False,"review":"required","copy":"fixed preview template"}
        def save(status):
            job.update(status=status,updated=time.time()); vr.dump(folder/"job.json",job); print(status,flush=True)
        save("preflight")
        for exe in ("ffmpeg","ffprobe","powershell.exe"):
            if not shutil.which(exe): raise RuntimeError(exe+" required")
        clip=previous_clip()
        vr.dump(folder/"storyboard.json",[{"headline":h,"narration":t,"prompt":q} for h,t,q in SCENES])
        lengths=[]
        for i,(h,t,q) in enumerate(SCENES,1):
            save(f"narrating_scene_{i}"); wav=folder/f"voice_{i}.wav"; speak(t,wav,folder,log)
            lengths.append(max(4.5,math.ceil((duration(wav)+0.45)*24)/24)); overlay(folder/f"overlay_{i}.png",h,t,i)
        stills=[]
        if args.reuse_images:
            stills=sorted((vr.SHARED/"output").glob("Cyberneum_Test*.png"))+list(WORK.glob("runs/*/poster.png"))
            if not stills: raise RuntimeError("No existing test images")
        else:
            vr.api("/system_stats"); vr.idle()
        srt=[]; offset=0
        for i,(h,t,q) in enumerate(SCENES,1):
            media=clip if i==1 else stills[(i-2)%len(stills)] if args.reuse_images else make_image(q,folder,ident,i,job,save)
            save(f"encoding_scene_{i}"); length=lengths[i-1]
            segment(media,folder/f"voice_{i}.wav",folder/f"overlay_{i}.png",folder/f"segment_{i}.mp4",length,folder,log,i==1)
            srt.append(f"{i}\n{stamp(offset)} --> {stamp(offset+length)}\n{t}\n"); offset+=length
        (folder/"captions.srt").write_text("\n".join(srt),encoding="utf-8")
        (folder/"concat.txt").write_text("".join(f"file 'segment_{i}.mp4'\n" for i in range(1,5)),encoding="ascii")
        final=folder/"Cyberneum_Plus_Promo.mp4"; save("assembling")
        run(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","concat","-safe","1","-i","concat.txt","-c","copy","-movflags","+faststart",final],folder,log)
        info=probe(final); v=next(s for s in info["streams"] if s["codec_type"]=="video"); a=next(s for s in info["streams"] if s["codec_type"]=="audio"); length=float(info["format"]["duration"])
        if (v["width"],v["height"],v["codec_name"],a["codec_name"])!=(1080,1920,"h264","aac") or length<15: raise RuntimeError("Final MP4 validation failed")
        vr.dump(folder/"ffprobe.json",info); job.update(output=final.name,duration=length,scenes=4,fresh_images=not args.reuse_images); save("completed"); print("SUCCESS:",final,flush=True)
    except (Exception,KeyboardInterrupt) as e:
        if folder and job:
            job.update(status="failed_or_interrupted",error=str(e)); vr.dump(folder/"job.json",job); print("Inspect:",folder/"job.json",file=sys.stderr)
        raise
    finally: lock.unlink(missing_ok=True)
if __name__=="__main__": main()
