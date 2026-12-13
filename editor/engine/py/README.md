# Benefic Python environment (M2 transcription)

An isolated venv at `engine/py/.venv`, so nothing touches your global Python.

## Setup (done 2026-11-27; repeat if the venv is ever deleted)
```powershell
cd "Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\Benefic\engine\py"
C:\Users\User\anaconda3\python.exe -m venv .venv          # Python 3.11 (WhisperX needs 3.9–3.12)
.venv\Scripts\python.exe -m pip install --upgrade pip
.venv\Scripts\python.exe -m pip install whisperx           # pulls CPU torch...
# ...so swap in the CUDA build (match the torch version pip installed):
$env:TEMP="$PWD\.cache\tmp"; $env:TMP=$env:TEMP   # keep the 2.9 GB download off C:
.venv\Scripts\python.exe -m pip install --force-reinstall --no-deps --cache-dir .cache\pip --resume-retries 20 torch==2.8.0 torchaudio==2.8.0 torchvision==0.23.0 --index-url https://download.pytorch.org/whl/cu126
```
```powershell
# REQUIRED on this PC: whisperx pulls ctranslate2 4.9.1 and onnxruntime 1.32, which crash on the Ryzen 5800H (Zen3):
.venv\Scripts\python.exe -m pip install --no-deps ctranslate2==4.6.0 onnxruntime==1.20.1
```
Check: `benefic doctor` shows **WhisperX**, **WhisperX on GPU (CUDA)** and **CTranslate2** green. Pins and reasons: `requirements-pins.txt`.

## M19 person matte (matte.py)
- Model: **BiRefNet-portrait** (ZhengPeng7, MIT) weights `models/birefnet-portrait/model.safetensors` (885 MB, safetensors: no pickle), downloaded from huggingface.co/ZhengPeng7/BiRefNet-portrait on 2026-11-28 (sha256 starts 4a4eb3a5469b75f0).
- Its model code is in `vendor/birefnet/` (birefnet.py, BiRefNet_config.py: unmodified, read in full before first use: only network layers; its `eval()` calls read fixed strings from its own config; `bb_pretrained` is false so it never loads other weights). Loaded directly, never through `trust_remote_code`.
- Extra package: `pip install --no-deps timm==1.0.20` (layers used by the model). `kornia` is imported by the model file for a training-only loss: `matte.py` stubs it instead of installing it.
- Runs on CUDA in fp16 (RTX 3070: ~0.4 s/frame at 1024²), CPU fallback in fp32 (slow).

## Disk space: everything on Z:, nothing on C:
**C: is nearly full.** All Benefic storage lives on the Z: drive:
| What | Where (under `Benefic\`) |
|---|---|
| temp files | `.cache\tmp` |
| pip cache | `.cache\pip` (also set in `.venv\pip.ini`) |
| npm cache (HyperFrames later) | `.cache\npm` |
| AI models (WhisperX ≈ 3 GB, aligner ≈ 360 MB) | `engine\py\models` |
The engine passes these to every program it starts (`STORAGE_ENV` in `engine/lib/util.mjs`); `transcribe.py` sets them itself when run by hand.
When installing by hand, first run: `$env:TEMP="Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\Benefic\.cache\tmp"; $env:TMP=$env:TEMP`.
`.cache\` can be deleted any time; `models\` re-downloads if deleted.

## Notes
- `transcribe.py` adds torch's bundled cuDNN/cuBLAS DLL folders to the search path, so CTranslate2 finds them on Windows.
- If the GPU misbehaves: `benefic transcribe <job> --device cpu` (slow but reliable).
- Override the interpreter with the `BENEFIC_PYTHON` environment variable.
