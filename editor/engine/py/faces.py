"""Face boxes over a video (M7 face-safe placement). YuNet (OpenCV zoo, 230 KB ONNX) on onnxruntime CPU.
usage: python faces.py <video> <out.json> [step_seconds] [ffmpeg]
Writes {"step", "w", "h", "frames": [{"t", "face": {x,y,w,h} (0-1 of the frame) or null, "score", "n"}]}.
Only the biggest face per frame is kept (talking head)."""
import json, os, subprocess, sys
import numpy as np
import onnxruntime as ort

video, out = sys.argv[1], sys.argv[2]
step = float(sys.argv[3]) if len(sys.argv) > 3 else 0.5
ffmpeg = sys.argv[4] if len(sys.argv) > 4 else 'ffmpeg'
MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models', 'face', 'face_detection_yunet_2023mar.onnx')
S = 640

probe = subprocess.run([os.path.join(os.path.dirname(ffmpeg), os.path.basename(ffmpeg).replace('ffmpeg', 'ffprobe')), '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
                        '-of', 'csv=p=0', video], capture_output=True, text=True).stdout.strip().split(',')
W, H = int(probe[0]), int(probe[1])
k = S / max(W, H); sw, sh = int(round(W * k)) // 2 * 2, int(round(H * k)) // 2 * 2

sess = ort.InferenceSession(MODEL, providers=['CPUExecutionProvider'])
proc = subprocess.Popen([ffmpeg, '-v', 'error', '-nostdin', '-i', video, '-vf', f'fps=1/{step},scale={sw}:{sh},pad={S}:{S}:0:0',
                         '-pix_fmt', 'bgr24', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)

def nms(boxes, scores, thr=0.3):
    order = scores.argsort()[::-1]; keep = []
    while order.size:
        i = order[0]; keep.append(i)
        xx1 = np.maximum(boxes[i, 0], boxes[order[1:], 0]); yy1 = np.maximum(boxes[i, 1], boxes[order[1:], 1])
        xx2 = np.minimum(boxes[i, 0] + boxes[i, 2], boxes[order[1:], 0] + boxes[order[1:], 2])
        yy2 = np.minimum(boxes[i, 1] + boxes[i, 3], boxes[order[1:], 1] + boxes[order[1:], 3])
        inter = np.clip(xx2 - xx1, 0, None) * np.clip(yy2 - yy1, 0, None)
        iou = inter / (boxes[i, 2] * boxes[i, 3] + boxes[order[1:], 2] * boxes[order[1:], 3] - inter + 1e-9)
        order = order[1:][iou < thr]
    return keep

frames = []; n = 0
while True:
    raw = proc.stdout.read(S * S * 3)
    if len(raw) < S * S * 3: break
    img = np.frombuffer(raw, np.uint8).reshape(S, S, 3).transpose(2, 0, 1)[None].astype(np.float32)
    o = dict(zip([x.name for x in sess.get_outputs()], sess.run(None, {'input': img})))
    B, SC = [], []
    for s in (8, 16, 32):
        cols = S // s
        cls, obj, bb = o[f'cls_{s}'][0, :, 0], o[f'obj_{s}'][0, :, 0], o[f'bbox_{s}'][0]
        score = np.sqrt(np.clip(cls, 0, 1) * np.clip(obj, 0, 1))
        idx = np.where(score > 0.6)[0]
        for i in idx:
            r, c = divmod(int(i), cols)
            cx, cy = (c + bb[i, 0]) * s, (r + bb[i, 1]) * s
            w, h = np.exp(bb[i, 2]) * s, np.exp(bb[i, 3]) * s
            B.append([cx - w / 2, cy - h / 2, w, h]); SC.append(score[i])
    face, best = None, 0.0
    if B:
        B, SC = np.array(B), np.array(SC); keep = nms(B, SC)
        j = max(keep, key=lambda q: B[q, 2] * B[q, 3])
        x, y, w, h = B[j]
        x0, y0 = max(0, x) / sw, max(0, y) / sh
        face = {'x': round(float(x0), 4), 'y': round(float(y0), 4), 'w': round(float(min(w, sw - max(0, x)) / sw), 4), 'h': round(float(min(h, sh - max(0, y)) / sh), 4)}
        best = float(SC[j]); nf = len(keep)
    else: nf = 0
    frames.append({'t': round(n * step, 3), 'face': face, 'score': round(best, 3), 'n': nf}); n += 1
proc.wait()
with open(out, 'w', encoding='utf-8') as f: json.dump({'step': step, 'w': W, 'h': H, 'model': 'yunet-2023mar', 'frames': frames}, f)
print(json.dumps({'frames': len(frames), 'withFace': sum(1 for f in frames if f['face'])}))
