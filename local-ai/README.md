# Cyberneum AI Studio — Phase 1
No n8n. No paid generation API. This directory runs privately on a Windows PC. It is not a hosted backend and must never be exposed as a public service.

## Setup (PowerShell)
Use Python 3.11 or 3.12 and Git. If you already have the repository, fetch the branch instead of cloning another copy. Clone to a new, empty directory:
~~~powershell
git clone --branch cyberneum-plus-phase1 https://github.com/hashimvj131-cell/cyberneum-site.git E:\Cyberneum-AI
cd E:\Cyberneum-AI\local-ai
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe master_controller.py
~~~
Dry run uses four fictional price observations, DuckDB, and a fixed content plan. It needs no running AI services. Expected: four analytics rows, an empty offers list, review status needs_review, job status completed. Highest sample difference: SAR 6.00. No image is generated in dry run.

## Actual local image test
Start existing ComfyUI Desktop and Ollama separately. Configure ComfyUI at 127.0.0.1:8188 and Ollama at 127.0.0.1:11434. Do not expose these ports. Run:
~~~powershell
.\.venv\Scripts\python.exe master_controller.py --check
ollama list
~~~
Choose an installed Ollama model and an installed commercially suitable SDXL checkpoint (exact filename shown by the CheckpointLoaderSimple dropdown in ComfyUI). No model downloads are automatic.
~~~powershell
$env:OLLAMA_MODEL = Read-Host "Exact installed Ollama model name"
$env:COMFY_CHECKPOINT = Read-Host "Exact SDXL checkpoint filename"
.\.venv\Scripts\python.exe master_controller.py --live
~~~
The API-format workflow uses only core nodes, 768x768, batch 1 and 20 steps. On an 8GB GPU, keep other GPU-intensive applications closed; if necessary use ComfyUI low-memory settings. The template is API-format, not a canvas-format UI export. Model filenames and compatibility have not been tested on your PC.
Output: runtime/runs/<id>/poster.png, content_plan.json, analytics.csv, offers.json, review.json, job.json. The sample offers file is always empty. Review the image and AI copy manually; nothing is uploaded. Never publish fictional prices or copy containing unverified claims.

## Analytics
~~~powershell
.\.venv\Scripts\python.exe -m streamlit run dashboard.py --server.address 127.0.0.1
~~~
Import analytics.csv in Power BI Desktop. Price fields in that CSV are integer halalas; divide by 100 for SAR. Dashboard is sample price intelligence, not subscriber intelligence. Keep DuckDB local; close the dashboard if database file locking prevents the controller writing.

## Scheduling (optional, after both tests pass)
Use Windows Task Scheduler to run run-local.ps1 using powershell.exe -NoProfile -File "E:\Cyberneum-AI\local-ai\run-local.ps1". Default is dry run. For live generation supply -Live and configure persistent user environment variables OLLAMA_MODEL and COMFY_CHECKPOINT before scheduling. Task setting: do not start a new instance if already running. The computer and local services must be running. A failed process records job status and error. For abrupt termination, confirm there is no active process or pending ComfyUI prompt before deleting runtime/pipeline.lock or retrying. No automatic resubmission of unknown prompt IDs.

## Website boundary
plus/offers.json is the public feed contract. Its schema_version is 1 and it accepts approved unexpired offers with title, merchant, price_halalas, source_url and expires_at. Phase 1 intentionally does not sync generated output or modify this feed. A later phase will add authorized data sources, approval workflow, and a controlled publication step. Do not commit runtime files or customer data to the public repository. Production authentication, payments, merchant feeds, video/voice pipelines and business analytics are not implemented.
