"""M51: music beat grid with librosa (ISC). Own venv engine/py/.venv-audio (pins: requirements-audio.txt).

    python beats.py <audio> [--ffmpeg <path>] [--out <file.json>]

Prints (or writes) the same shape as engine/lib/musicbeats.mjs beatGrid() plus librosa's extras:
  duration, bpm, beat, firstDownbeat, confidence, solid, beats, bars, barEnergy, drops   (the JS shape)
  onsets [{t, s}]  every onset, s = strength 0..1 (1 = the track's 99th-percentile onset)
  beatStrength [..] one per beat, same scale
  plp {hop, bpm: [..]} local tempo once a second (PLP / tempogram), for drift
  finder 'librosa', version, ms (run time)
Audio is decoded by ffmpeg (same decode as the JS finder: mono, 22050 Hz) so both finders hear identical samples.
"""
import json, os, subprocess, sys, time

T0 = time.time()
SR, HOP = 22050, 256   # 11.6 ms frames (512 quantises beats to 23 ms)
LAG = 0.025            # M51: librosa's beats/onsets came out 22-30 ms late against exact synthetic truth (median 25 ms); subtracted from every time


def decode(path, ffmpeg):
    import numpy as np
    r = subprocess.run([ffmpeg, '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True)
    if r.returncode != 0:
        raise SystemExit(f'ffmpeg failed: {r.stderr.decode(errors="replace")[-300:]}')
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def main():
    args = sys.argv[1:]
    if not args:
        raise SystemExit(__doc__)
    src = args[0]
    ffmpeg = args[args.index('--ffmpeg') + 1] if '--ffmpeg' in args else os.environ.get('BENEFIC_FFMPEG', 'ffmpeg')
    out = args[args.index('--out') + 1] if '--out' in args else None
    import numpy as np
    import librosa

    y = decode(src, ffmpeg)
    n = len(y)
    duration = n / SR
    fps = SR / HOP
    # onset strength: librosa's default (mean spectral flux of the dB mel spectrogram). The median-aggregated variant
    # from the docs was tried in M51 and picked 2/3 or double tempo on the synthetic tracks.
    S = librosa.feature.melspectrogram(y=y, sr=SR, hop_length=HOP, n_mels=128, fmax=11025)
    S_db = librosa.power_to_db(S, ref=np.max)
    oenv = librosa.onset.onset_strength(S=S_db, sr=SR, hop_length=HOP)
    # low band (mel bins under ~150 Hz): the kick, for downbeats
    mel_f = librosa.mel_frequencies(n_mels=128, fmax=11025)
    low = S_db[mel_f < 150]
    olow = np.maximum(0, np.diff(low, axis=1, prepend=low[:, :1])).mean(axis=0) if len(low) else oenv

    # trim=True drops the weak made-up beats before the music starts (they shifted the bar count by one on the synthetic tracks)
    tempo, bf = librosa.beat.beat_track(onset_envelope=oenv, sr=SR, hop_length=HOP, trim=True)
    btimes = librosa.frames_to_time(bf, sr=SR, hop_length=HOP)
    ref = np.percentile(oenv, 99) or 1.0
    at = lambda env, t: float(env[min(len(env) - 1, max(0, int(round(t * fps))))])
    if len(btimes) >= 2:   # mean of the steady intervals: the median of frame-quantised intervals is only good to ~1 %
        d = np.diff(btimes); m = float(np.median(d)); good = d[np.abs(d - m) <= 0.15 * m]
        beat = float(good.mean()) if len(good) else m
    else:
        beat = 60.0 / float(np.atleast_1d(tempo)[0] or 120)
    bpm = round(60.0 / beat, 2)
    # S3 (review 2026-12-13): trim=True also drops real beats at both ends (~2 s on a 120 BPM track that starts on beat 1).
    # Extend the steady grid back and forward on the beat length while each new beat sits on an onset (±70 ms), stopping at
    # the first one that doesn't, so a silent intro or a ringing tail gets no made-up beats. The detector cannot see a hit
    # on the very first frames, so a beat in the first 0.1 s counts when the track is already sounding there.
    if len(btimes) >= 2:
        otimes = librosa.frames_to_time(librosa.onset.onset_detect(onset_envelope=oenv, sr=SR, hop_length=HOP, backtrack=False, units='frames'), sr=SR, hop_length=HOP)
        rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=HOP)[0]
        loud0 = float(rms[:max(1, int(0.1 * fps))].max()) > 0.03 * float(rms.max() or 1.0)
        hit = lambda t: bool(len(otimes)) and float(np.min(np.abs(otimes - t))) <= 0.07
        head, t = [], float(btimes[0]) - beat
        while t >= -0.03 and (hit(t) or (t < 0.1 and loud0)):
            head.append(max(0.0, t)); t -= beat
        tail, t = [], float(btimes[-1]) + beat
        while t < duration - 0.02 and hit(t):
            tail.append(t); t += beat
        btimes = np.concatenate([np.array(head[::-1]), btimes, np.array(tail)])
    # downbeat: of the 4 beat phases, the one with the most kick + the most harmonic change (chroma novelty)
    chroma = librosa.feature.chroma_stft(S=np.abs(librosa.stft(y, hop_length=HOP)) ** 2, sr=SR, hop_length=HOP)
    cnov = np.concatenate([[0], np.sqrt((np.diff(chroma, axis=1) ** 2).sum(axis=0))])
    cnov = librosa.util.normalize(np.convolve(cnov, np.ones(5) / 5, mode='same'))
    olow_n = olow / (np.percentile(olow, 99) or 1.0)
    win = lambda env, t: float(env[max(0, int(round(t * fps)) - 3):int(round(t * fps)) + 4].max())   # ±35 ms: the peak, not the frame
    score = [0.0] * 4
    for k, t in enumerate(btimes):
        score[k % 4] += win(olow_n, t) + 0.5 * win(cnov, t)
    ph = int(np.argmax(score)) if len(btimes) >= 4 else 0
    bars = [float(t) for t in btimes[ph::4]]
    first_down = bars[0] if bars else 0.0
    bar_energy = []
    for i, t in enumerate(bars):
        t1 = bars[i + 1] if i + 1 < len(bars) else t + 4 * beat
        a, b = int(t * SR), min(n, int(t1 * SR))
        seg = y[a:b]
        bar_energy.append(round(float(10 * np.log10(1e-9 + float(np.mean(seg * seg)) if len(seg) else 1e-9)), 1))
    drops = [i for i in range(1, len(bar_energy)) if bar_energy[i] - max(bar_energy[max(0, i - 2):i]) >= 3]
    on = sum(at(oenv, t) for t in btimes)
    off = sum(at(oenv, t + beat / 4) for t in btimes)
    confidence = round(min(99.0, on / max(1e-9, off)), 2)
    # onsets with strength
    of = librosa.onset.onset_detect(onset_envelope=oenv, sr=SR, hop_length=HOP, backtrack=False, units='frames')
    onsets = [{'t': round(float(librosa.frames_to_time(f, sr=SR, hop_length=HOP)), 4), 's': round(float(min(1.0, float(oenv[f]) / float(ref))), 3)} for f in of]
    beat_strength = [round(float(min(1.0, at(oenv, t) / float(ref))), 3) for t in btimes]
    # local tempo (PLP-style): tempogram tempo per frame, sampled once a second
    lt = librosa.feature.tempo(onset_envelope=oenv, sr=SR, hop_length=HOP, aggregate=None)
    step = int(round(fps))
    plp = {'hop': 1.0, 'bpm': [round(float(v), 1) for v in lt[::step]]}
    sh = lambda t: max(0.0, float(t) - LAG)
    btimes = [sh(t) for t in btimes]; bars = [sh(t) for t in bars]; first_down = sh(first_down)
    for o in onsets:
        o['t'] = round(sh(o['t']), 4)
    res = {
        'duration': round(duration, 2), 'bpm': bpm, 'beat': round(beat, 5), 'firstDownbeat': round(first_down, 4),
        'confidence': confidence, 'solid': confidence >= 1.5, 'beats': [round(float(t), 4) for t in btimes],
        'bars': [round(t, 4) for t in bars], 'barEnergy': bar_energy, 'drops': drops,
        'onsets': onsets, 'beatStrength': beat_strength, 'plp': plp,
        'finder': 'librosa', 'version': librosa.__version__, 'ms': int((time.time() - T0) * 1000),
    }
    txt = json.dumps(res, separators=(',', ':'))
    if out:
        with open(out, 'w', encoding='utf-8') as f:
            f.write(txt)
    else:
        sys.stdout.write(txt)


if __name__ == '__main__':
    main()
