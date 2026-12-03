"""Private local LTX smoke test. No paid nodes, upload to public sites, or model downloads."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import uuid
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parent
WORK = Path(os.environ.get("CYBERNEUM_WORKDIR", str(ROOT / "runtime")))
SHARED = Path(os.environ.get("COMFY_SHARED", r"E:\Comfy-Desktop\ComfyUI-Shared"))
BASE = "http://127.0.0.1:" + str(int(os.environ.get("COMFY_PORT", "8000")))
OLLAMA = "http://127.0.0.1:11434"
CHECKPOINT = "ltxv-2b-0.9.8-distilled-fp8.safetensors"
ENCODER = "t5xxl_fp8_e4m3fn.safetensors"
def api(path, data=None, base=BASE, timeout=30):
    req = Request(base + path, data=None if data is None else json.dumps(data).encode(),
                  headers={"Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=timeout) as response:
            return json.load(response)
    except HTTPError as exc:
        raise RuntimeError(f"{path}: HTTP {exc.code}: {exc.read(8192).decode(errors='replace')}") from exc

def graph(image, prefix, frames):
    def node(kind, **inputs):
        return {"class_type": kind, "inputs": inputs}
    return {
      "1": node("CheckpointLoaderSimple", ckpt_name=CHECKPOINT),
      "2": node("CLIPLoader", clip_name=ENCODER, type="ltxv", device="default"),
      "3": node("LoadImage", image=image),
      "4": node("CLIPTextEncode", clip=["2",0], text="A steady slow camera push toward a woven basket of fresh vegetables and fruits on a teal studio backdrop. Soft studio lighting, stable objects, realistic textures and subtle natural movement."),
      "5": node("CLIPTextEncode", clip=["2",0], text="flicker, distortion, text, watermark, abrupt movement"),
      "6": node("LTXVImgToVideo", positive=["4",0], negative=["5",0], vae=["1",2], image=["3",0], width=320, height=320, length=frames, batch_size=1, strength=0.85),
      "7": node("LTXVConditioning", positive=["6",0], negative=["6",1], frame_rate=24),
      "8": node("LTXVScheduler", steps=8, max_shift=2.05, base_shift=0.95, stretch=True, terminal=0.1, latent=["6",2]),
      "9": node("KSamplerSelect", sampler_name="euler"),
      "10": node("SamplerCustom", model=["1",0], positive=["7",0], negative=["7",1], sampler=["9",0], sigmas=["8",0], latent_image=["6",2], add_noise=True, noise_seed=42, cfg=1.0),
      "11": node("VAEDecode", samples=["10",0], vae=["1",2]),
      "12": node("CreateVideo", images=["11",0], fps=24),
      "13": node("SaveVideo", video=["12",0], filename_prefix=prefix, format="auto", codec="auto")
    }

def validate(g, schemas):
    for ident, n in g.items():
        kind, inputs = n["class_type"], n["inputs"]
        if kind not in schemas:
            raise RuntimeError("Missing local ComfyUI node: " + kind)
        definition = schemas[kind].get("input", {})
        required = definition.get("required", {})
        allowed = {**required, **definition.get("optional", {})}
        for k, spec in required.items():
            if k not in inputs:
                opts = spec[1] if len(spec)>1 and isinstance(spec[1], dict) else {}
                if "default" in opts:
                    inputs[k] = opts["default"]
                elif isinstance(spec[0], list) and len(spec[0]) == 1:
                    inputs[k] = spec[0][0]
                else:
                    raise RuntimeError(f"{kind}: missing required input {k}: {spec}")
        for k in list(inputs):
            if k not in allowed:
                if k == "device" and kind == "CLIPLoader":
                    del inputs[k]
                    continue
                raise RuntimeError(f"{kind}: unsupported input {k}")
            v, spec = inputs[k], allowed[k]
            if isinstance(v,list):
                if len(v)!=2 or v[0] not in g or not isinstance(v[1],int):
                    raise RuntimeError(f"{kind}: invalid node connection {k}")
                outputs = schemas[g[v[0]]["class_type"]].get("output", [])
                if not 0 <= v[1] < len(outputs):
                    raise RuntimeError(f"{kind}: invalid source output {k}")
            elif isinstance(spec[0],list) and v not in spec[0]:
                raise RuntimeError(f"{kind}: {k}={v!r} unavailable; choices: {spec[0]}")
            elif isinstance(v,(int,float)) and not isinstance(v,bool) and len(spec)>1 and isinstance(spec[1],dict):
                if v < spec[1].get("min",float("-inf")) or v > spec[1].get("max",float("inf")):
                    raise RuntimeError(f"{kind}: {k} outside accepted range")

def dump(path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    temp.replace(path)

def idle():
    q = api("/queue")
    if q.get("queue_running") or q.get("queue_pending"):
        raise RuntimeError("ComfyUI queue is not empty; no duplicate job submitted.")
    try:
        models = api("/api/ps", base=OLLAMA, timeout=5).get("models", [])
    except (URLError, TimeoutError):
        print("Ollama not reachable; proceeding only after GPU check.", flush=True)
        models = []
    if models:
        raise RuntimeError("Ollama still has loaded models; finish/unload those jobs first.")
    gpu = subprocess.run(["nvidia-smi","--query-gpu=memory.free","--format=csv,noheader,nounits"], capture_output=True, text=True, check=True)
    free = int(gpu.stdout.strip().splitlines()[0])
    print(f"Free NVIDIA VRAM: {free} MiB", flush=True)
    if free < 3500:
        raise RuntimeError("Less than 3500 MiB VRAM free. Close other GPU jobs; this threshold does not guarantee enough memory.")

def run():
    p = argparse.ArgumentParser()
    p.add_argument("--frames", type=int, choices=[9,17,25,49], default=25)
    p.add_argument("--resume", help="Existing video run ID: retrieve its original ComfyUI job, never resubmit.")
    args = p.parse_args()
    WORK.mkdir(parents=True, exist_ok=True)
    lock = WORK / "pipeline.lock"
    fd = os.open(lock, os.O_CREAT|os.O_EXCL|os.O_WRONLY)
    os.close(fd)
    directory = None
    job = None
    try:
        if args.resume:
            if len(args.resume)!=32 or any(c not in "0123456789abcdef" for c in args.resume):
                raise ValueError("Invalid run ID")
            directory = WORK/"video_runs"/args.resume
            job = json.loads((directory/"job.json").read_text(encoding="utf-8"))
            pid = job["prompt_id"]
        else:
            ident = uuid.uuid4().hex
            directory = WORK/"video_runs"/ident
            directory.mkdir(parents=True)
            job = {"id":ident,"status":"preflight","publish":False,"started":datetime.now(timezone.utc).isoformat()}
            dump(directory/"job.json",job)
            if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
                raise RuntimeError("FFmpeg and ffprobe must be on PATH")
            api("/system_stats")
            idle()
            source = SHARED/"input"/"Cyberneum_Video_Input.png"
            if not source.is_file():
                candidates = list((SHARED/"output").glob("Cyberneum_Test*.png"))
                if not candidates:
                    raise RuntimeError("No Cyberneum test PNG found")
                source = max(candidates,key=lambda x:x.stat().st_mtime)
            image = "Cyberneum_LTX_"+ident+".png"
            shutil.copyfile(source,SHARED/"input"/image)
            g = graph(image,"Cyberneum_LTX_"+ident,args.frames)
            validate(g,api("/object_info",timeout=90))
            dump(directory/"workflow_api.json",g)
            job["status"]="submitting"
            dump(directory/"job.json",job)
            print("Submitting local LTX video job...",flush=True)
            reply=api("/prompt",{"prompt":g,"client_id":ident},timeout=120)
            pid=reply["prompt_id"]
            job.update(status="submitted",prompt_id=pid)
            dump(directory/"job.json",job)
            print("ComfyUI prompt ID:",pid,flush=True)
        deadline=time.monotonic()+3600
        last=0
        while time.monotonic()<deadline:
            entry=api("/history/"+pid,timeout=60).get(pid)
            if entry:
                dump(directory/"history.json",entry)
                status=entry.get("status",{})
                if status.get("status_str")=="error":
                    raise RuntimeError("ComfyUI execution error; see history.json")
                if status.get("completed"):
                    break
            if time.monotonic()-last>=15:
                print("Waiting for local ComfyUI render...",flush=True)
                last=time.monotonic()
            time.sleep(5)
        else:
            raise TimeoutError("Render not confirmed; use --resume with this run ID; do not resubmit.")
        assets=[]
        for output in entry.get("outputs",{}).values():
            for values in output.values():
                if isinstance(values,list):
                    assets.extend(v for v in values if isinstance(v,dict) and str(v.get("filename","")).lower().endswith((".mp4",".webm",".mov",".mkv")))
        if not assets:
            raise RuntimeError("No video in completed job history; see history.json")
        asset=assets[0]
        ext=Path(asset["filename"]).suffix.lower()
        raw=directory/("native"+ext)
        query=urlencode({"filename":asset["filename"],"subfolder":asset.get("subfolder",""),"type":asset.get("type","output")})
        with urlopen(BASE+"/view?"+query,timeout=120) as response, raw.open("wb") as f:
            shutil.copyfileobj(response,f)
        final=directory/"Cyberneum_Vertical_Test.mp4"
        print("Encoding vertical MP4 with FFmpeg...",flush=True)
        cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(raw),"-map","0:v:0","-an","-vf","scale=1080:1080:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x123b32,setsar=1","-r","24","-c:v","libx264","-preset","fast","-crf","21","-pix_fmt","yuv420p","-movflags","+faststart",str(final)]
        subprocess.run(cmd,check=True,timeout=600)
        probe=subprocess.run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(final)],capture_output=True,text=True,check=True,timeout=60)
        info=json.loads(probe.stdout)
        stream=next(s for s in info["streams"] if s["codec_type"]=="video")
        if (stream["width"],stream["height"],stream["codec_name"])!=(1080,1920,"h264") or float(info["format"]["duration"])<=0:
            raise RuntimeError("MP4 validation failed")
        dump(directory/"ffprobe.json",info)
        job.update(status="completed",duration=float(info["format"]["duration"]),output=final.name,review="required")
        dump(directory/"job.json",job)
        print("SUCCESS:",final,flush=True)
    except (Exception,KeyboardInterrupt) as exc:
        if directory and job:
            job.update(status="failed_or_interrupted",error=str(exc))
            dump(directory/"job.json",job)
            print("Run log:",directory/"job.json",file=sys.stderr,flush=True)
            if job.get("prompt_id"):
                print("Recover existing job with --resume "+job["id"],file=sys.stderr)
            elif directory.joinpath("workflow_api.json").exists():
                print("Check ComfyUI history/queue before submitting again.",file=sys.stderr)
        raise
    finally:
        lock.unlink(missing_ok=True)

if __name__=="__main__":
    run()
