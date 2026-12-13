import path from 'node:path';
// `benefic doctor`: check every tool Benefic needs, say which milestone needs it, and how to fix it.
import fs from 'node:fs';
import { run, FFMPEG, FFPROBE, ROOT, STORAGE } from './util.mjs';
import { pickEncoder, timestampFont, encoderReason } from './visuals.mjs';

async function ver(cmd, args, re) {
  try {
    const r = await run(cmd, args);
    const text = (r.stdout + r.stderr).trim();
    if (r.code !== 0 && !text) return null;
    const m = text.match(re); return m ? m[1] : text.split(/\r?\n/)[0].slice(0, 60);
  } catch { return null; }
}

export async function doctor() {
  const checks = [];
  const add = (name, need, ok, detail, fix) => checks.push({ name, need, ok, detail: detail || '', fix: ok ? '' : fix });

  const node = process.versions.node; const major = Number(node.split('.')[0]);
  add('Node.js', 'now', major >= 22, `v${node}`, 'Install Node 22+ from nodejs.org');

  const ff = await ver(FFMPEG, ['-hide_banner', '-version'], /ffmpeg version (\S+)/);
  add('ffmpeg', 'now', !!ff, ff, 'winget install Gyan.FFmpeg  (then reopen the terminal)');
  const fp = await ver(FFPROBE, ['-hide_banner', '-version'], /ffprobe version (\S+)/);
  add('ffprobe', 'now', !!fp, fp, 'Comes with ffmpeg: winget install Gyan.FFmpeg');

  if (ff) {
    const f = (await run(FFMPEG, ['-hide_banner', '-filters'])).stdout;
    for (const filt of ['drawtext', 'zscale', 'tonemap', 'loudnorm', 'silencedetect']) {
      add(`ffmpeg filter: ${filt}`, filt === 'drawtext' || filt === 'zscale' || filt === 'tonemap' ? 'now' : 'M3/M5', new RegExp(`\\s${filt}\\s`).test(f), '', 'Use a full ffmpeg build (gyan.dev "full").');
    }
    const enc = await pickEncoder();
    add('GPU encode (NVENC)', 'optional', enc === 'nvenc', enc === 'nvenc' ? 'h264_nvenc works' : `CPU x264 fallback: ${encoderReason}`,
      /driver too old/.test(encoderReason)
        ? 'Update the NVIDIA driver (GeForce Experience / nvidia.com). CPU encoding works meanwhile, just slower.'
        : 'CPU encoding still works, just slower.');
  }
  const font = timestampFont();
  add('Timestamp font', 'now', !!font, font ? font.replace('\\:', ':') : '', 'Contact sheets will have no burnt-in times.');

  const py = await ver('python', ['--version'], /Python (\S+)/);
  const pyOk = py && Number(py.split('.')[0]) === 3 && Number(py.split('.')[1]) >= 10;
  add('Python 3.10+', 'M2', !!pyOk, py, 'Install Python 3.11 from python.org (tick "Add to PATH").');

  const venvPy = process.env.BENEFIC_PYTHON || `${ROOT}/engine/py/.venv/Scripts/python.exe`;
  let wx = null;
  if (fs.existsSync(venvPy)) {
    const r = await run(venvPy, ['-c', 'import torch, whisperx, importlib.metadata as m; print(m.version("whisperx"), torch.__version__, torch.cuda.is_available())']).catch(() => null);
    if (r && r.code === 0) { const [w, t, c] = r.stdout.trim().split(/\s+/); wx = { w, t, cuda: c === 'True' }; }
  }
  add('WhisperX (engine/py/.venv)', 'M2', !!wx, wx ? `whisperx ${wx.w}, torch ${wx.t}` : 'not installed', 'See engine/py/README.md (venv + pip install whisperx + CUDA torch).');
  if (wx) add('WhisperX on GPU (CUDA)', 'optional', wx.cuda, wx.cuda ? 'CUDA available' : 'CPU only (slow)', 'Install the CUDA torch build: see engine/py/README.md');
  if (wx) {
    const r = await run(venvPy, ['-c', 'import importlib.metadata as m; print(m.version("ctranslate2"))']).catch(() => null);
    const ct2 = r?.stdout.trim();
    const bad = ct2 && /^4\.(7|8|9)\./.test(ct2);
    add('CTranslate2 (Zen3-safe)', 'M2', !!ct2 && !bad, ct2 ? `${ct2}${bad ? ' (crashes on this Ryzen)' : ''}` : 'missing',
      'pip install --no-deps ctranslate2==4.6.0  (see engine/py/requirements-pins.txt)');
  }
  const ytExe = path.join(ROOT, 'engine', 'py', '.venv', 'Scripts', 'yt-dlp.exe');
  const vpy0 = path.join(ROOT, 'engine', 'py', '.venv', 'Scripts', 'python.exe');   // run as a module: the .exe launcher embeds the venv path
  const yt = (fs.existsSync(vpy0) && await ver(vpy0, ['-m', 'yt_dlp', '--version'], /(\d[\d.]+)/)) || (fs.existsSync(ytExe) && await ver(ytExe, ['--version'], /(\S+)/)) || await ver('yt-dlp', ['--version'], /(\S+)/);
  add('yt-dlp (style sampling, benefic fetch)', 'M12/M14', !!yt, yt, 'engine\\py\\.venv\\Scripts\\python.exe -m pip install -U "yt-dlp[default]"  (stays on Z:)');
  { // M14: YouTube needs yt-dlp's JS challenge solver (yt-dlp-ejs) + a JS runtime (Benefic passes its own Node)
    const vpy = path.join(ROOT, 'engine', 'py', '.venv', 'Scripts', 'python.exe');
    const r = fs.existsSync(vpy) ? await run(vpy, ['-c', 'import importlib.metadata as m; print(m.version("yt-dlp-ejs"))']).catch(() => null) : null;
    const v = r && r.code === 0 ? r.stdout.trim() : null;
    add('yt-dlp-ejs (YouTube downloads)', 'M14', !!v, v || 'missing', 'engine\\py\\.venv\\Scripts\\python.exe -m pip install -U yt-dlp-ejs  (stays on Z:)');
  }
  { // M15: silero-vad (speech islands; the 2 MB model ships inside the pip package)
    const vpy = path.join(ROOT, 'engine', 'py', '.venv', 'Scripts', 'python.exe');
    const r = fs.existsSync(vpy) ? await run(vpy, ['-c', 'import importlib.metadata as m; print(m.version("silero-vad"))']).catch(() => null) : null;
    const v = r && r.code === 0 ? r.stdout.trim() : null;
    add('silero-vad (cut: speech islands)', 'M15', !!v, v || 'missing', 'engine\\py\\.venv\\Scripts\\python.exe -m pip install --no-deps silero-vad  (no deps: keeps torch / onnxruntime pinned)');
  }
  { const m = path.join(ROOT, 'engine', 'py', 'models', 'rnnoise', 'sh.rnnn'); add('RNNoise model (benefic audio --enhance)', 'M14', fs.existsSync(m), fs.existsSync(m) ? 'sh.rnnn' : 'missing',
    'Download https://raw.githubusercontent.com/GregorR/rnnoise-models/master/somnolent-hogwash-2018-09-01/sh.rnnn into engine\\py\\models\\rnnoise\\'); }
  const browser = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((f) => fs.existsSync(f));
  add('Browser (Studio)', 'M4', !!browser, browser ? path.basename(browser) : 'none found', 'Install Microsoft Edge or Google Chrome');
  { const idx = (() => { try { return JSON.parse(fs.readFileSync(`${ROOT}/assets/sfx/index.json`, 'utf8')).files.length; } catch { return 0; } })(); const n = idx || (fs.existsSync(`${ROOT}/assets/sfx`) ? fs.readdirSync(`${ROOT}/assets/sfx`).length : 0); add('SFX library (M9)', 'M9', n > 0, idx ? `${idx} sounds indexed in assets/sfx` : 'assets/sfx', 'Put sound effects under assets/sfx/ (the Digital Empire pack is in assets/sfx/digital-empire), then: benefic sound --roles'); }
  add('Face model (YuNet, M7)', 'M7', fs.existsSync(`${ROOT}/engine/py/models/face/face_detection_yunet_2023mar.onnx`), 'engine/py/models/face', 'Download face_detection_yunet_2023mar.onnx from github.com/opencv/opencv_zoo (models/face_detection_yunet) into engine/py/models/face/');
  const smi = await ver('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader'], /(.+)/);
  add('NVIDIA GPU', 'optional', !!smi, smi, 'No NVIDIA GPU found; WhisperX and encoding will use the CPU.');

  // Disk space: Benefic storage drive must have room; warn if C: is critically low.
  try {
    const free = (p) => { const s = fs.statfsSync(p); return (s.bavail * s.bsize) / 1e9; };
    const z = free(STORAGE), c = fs.existsSync('C:\\') ? free('C:\\') : null;
    add(`Storage drive (${STORAGE.slice(0, 2)})`, 'now', z > 20, `${z.toFixed(0)} GB free · temp, caches, models, projects all here`, 'Free space on the Benefic drive (projects/ proxies and engine/py/models are the big ones).');
    if (c != null && STORAGE.slice(0, 2).toUpperCase() !== 'C:') add('C: drive headroom', 'optional', c > 10, `${c.toFixed(1)} GB free (Benefic doesn't write here)`, 'C: is very low; Windows updates/drivers can fail. Clear space with Storage Sense / Disk Cleanup.');
  } catch {}

  add('Benefic folders', 'now', fs.existsSync(`${ROOT}/inbox`) && fs.existsSync(`${ROOT}/projects`), ROOT, 'Run: benefic new <job>  (creates inbox/ and projects/)');

  // M27: optional cloud services (off = fine; on without its key = falls back to local, so only a "·" with the fix)
  try {
    const { serviceStatus } = await import('./services.mjs');
    for (const x of await serviceStatus()) add(`Service: ${x.id}`, 'optional', !x.on || x.key, `${x.state}${x.on ? '' : ` (local: ${x.local})`}`, `Switched on but ${x.env} is not set: set it yourself with setx ${x.env} <key> in your own terminal and restart Claude Code, or benefic services --off ${x.id}. Until then: ${x.local}.`);
  } catch {}

  const nowFails = checks.filter((c) => !c.ok && c.need === 'now');
  return { ok: nowFails.length === 0, root: ROOT, checks };
}
