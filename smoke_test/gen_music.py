import math
import struct
import wave
import os

SAMPLE_RATE = 44100
DURATION = 60.0
NUM_SAMPLES = int(SAMPLE_RATE * DURATION)

# Romantic wedding chord progression in F Major / D Minor (warm, emotional, slightly Khmer pentatonic flavor)
# Each chord lasts 4 seconds (15 chords = 60s)
CHORDS = [
    [174.61, 220.00, 261.63, 329.63],  # Fmaj7
    [130.81, 196.00, 261.63, 329.63],  # C/E
    [146.83, 220.00, 261.63, 349.23],  # Dm7
    [116.54, 174.61, 220.00, 293.66],  # Bbmaj7
    [174.61, 220.00, 261.63, 349.23],  # F
    [130.81, 196.00, 246.94, 329.63],  # Cmaj7
    [146.83, 220.00, 293.66, 349.23],  # Dm
    [130.81, 174.61, 220.00, 261.63],  # F/C
    [116.54, 174.61, 233.08, 293.66],  # Bb
    [130.81, 196.00, 261.63, 329.63],  # C
    [174.61, 220.00, 261.63, 349.23],  # F
    [146.83, 220.00, 261.63, 329.63],  # Dm9
    [116.54, 174.61, 220.00, 293.66],  # Bbmaj7
    [130.81, 196.00, 261.63, 293.66],  # Csus2
    [174.61, 220.00, 261.63, 349.23],  # F (resolve)
]

# Pentatonic wedding melody notes (F4, G4, A4, C5, D5, F5, G5, A5)
MELODY_POOL = [349.23, 392.00, 440.00, 523.25, 587.33, 698.46, 783.99, 880.00]
MELODY_SEQ = [
    (0.5, 2, 2.2), (2.5, 3, 1.8), (4.5, 4, 2.2), (6.5, 3, 2.0),
    (8.5, 2, 2.0), (10.5, 1, 1.8), (12.5, 0, 2.8),
    (16.5, 3, 2.0), (18.5, 4, 1.8), (20.5, 5, 2.5), (23.0, 4, 1.5),
    (24.5, 3, 2.2), (26.5, 2, 2.0), (28.5, 1, 2.5),
    (32.5, 4, 2.2), (34.5, 5, 2.0), (36.5, 6, 2.4), (39.0, 5, 1.8),
    (40.5, 4, 2.2), (42.5, 3, 2.0), (44.5, 2, 2.6),
    (48.5, 3, 2.0), (50.5, 4, 1.8), (52.5, 5, 2.5), (55.0, 3, 2.0),
    (56.5, 2, 3.0)
]

def generate():
    out_path = os.path.join(os.path.dirname(__file__), "assets", "wedding_music.wav")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    # Render in stereo float buffers
    left = [0.0] * NUM_SAMPLES
    right = [0.0] * NUM_SAMPLES

    # 1. Lush warm string/pad chords + gentle harp arpeggios
    chord_dur = 4.0
    for ci, notes in enumerate(CHORDS):
        start_t = ci * chord_dur
        start_i = int(start_t * SAMPLE_RATE)
        end_i = min(NUM_SAMPLES, int((start_t + chord_dur + 0.6) * SAMPLE_RATE))

        # Warm pad
        for idx, freq in enumerate(notes):
            pan = 0.35 + 0.3 * (idx / max(1, len(notes) - 1))
            gl = math.cos(pan * math.pi * 0.5)
            gr = math.sin(pan * math.pi * 0.5)
            amp = 0.055 if idx == 0 else 0.04
            two_pi_f = 2.0 * math.pi * freq
            two_pi_f2 = 2.0 * math.pi * (freq * 1.003)  # slight warm chorus detune
            for i in range(start_i, end_i):
                t = (i - start_i) / SAMPLE_RATE
                # Smooth envelope
                if t < 0.8:
                    env = t / 0.8
                elif t > chord_dur:
                    env = max(0.0, 1.0 - (t - chord_dur) / 0.6)
                else:
                    env = 1.0
                val = (math.sin(two_pi_f * t) * 0.65 +
                       math.sin(two_pi_f2 * t) * 0.35 +
                       math.sin(two_pi_f * 2.0 * t) * 0.12) * env * amp
                left[i] += val * gl
                right[i] += val * gr

        # Gentle harp/piano arpeggio (8 notes per 4s bar)
        arp_notes = [notes[0] * 2, notes[1] * 2, notes[2] * 2, notes[3] * 2,
                     notes[2] * 2, notes[3] * 2, notes[1] * 2, notes[2] * 2]
        for step, freq in enumerate(arp_notes):
            note_t = start_t + step * 0.5
            ns = int(note_t * SAMPLE_RATE)
            ne = min(NUM_SAMPLES, int((note_t + 2.2) * SAMPLE_RATE))
            pan = 0.25 + 0.5 * ((step % 4) / 3.0)
            gl = math.cos(pan * math.pi * 0.5)
            gr = math.sin(pan * math.pi * 0.5)
            two_pi_f = 2.0 * math.pi * freq
            for i in range(ns, ne):
                t = (i - ns) / SAMPLE_RATE
                attack = min(1.0, t / 0.015)
                decay = math.exp(-t * 2.2)
                env = attack * decay * 0.075
                val = (math.sin(two_pi_f * t) +
                       0.28 * math.sin(two_pi_f * 2.0 * t) * math.exp(-t * 3.0) +
                       0.08 * math.sin(two_pi_f * 3.0 * t) * math.exp(-t * 5.0)) * env
                left[i] += val * gl
                right[i] += val * gr

    # 2. Expressive crystalline piano/bell wedding melody
    for start_t, pool_idx, dur in MELODY_SEQ:
        freq = MELODY_POOL[pool_idx]
        ns = int(start_t * SAMPLE_RATE)
        ne = min(NUM_SAMPLES, int((start_t + dur + 1.0) * SAMPLE_RATE))
        two_pi_f = 2.0 * math.pi * freq
        for i in range(ns, ne):
            t = (i - ns) / SAMPLE_RATE
            attack = min(1.0, t / 0.025)
            decay = math.exp(-t * 1.45)
            env = attack * decay * 0.11
            vib = 1.0 + 0.002 * math.sin(2.0 * math.pi * 4.5 * t)
            val = (math.sin(two_pi_f * t * vib) +
                   0.35 * math.sin(two_pi_f * 2.0 * t) * math.exp(-t * 2.5) +
                   0.12 * math.sin(two_pi_f * 3.0 * t) * math.exp(-t * 4.0)) * env
            left[i] += val * 0.72
            right[i] += val * 0.68

    # 3. Master fade-in (1.5s) & fade-out (3.5s) + soft limiter + write 16-bit PCM WAV
    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray(NUM_SAMPLES * 4)
        for i in range(NUM_SAMPLES):
            t = i / SAMPLE_RATE
            fade = 1.0
            if t < 1.5:
                fade = t / 1.5
            elif t > DURATION - 3.5:
                fade = max(0.0, (DURATION - t) / 3.5)
            l = math.tanh(left[i] * fade * 1.35)
            r = math.tanh(right[i] * fade * 1.35)
            struct.pack_into("<hh", frames, i * 4, int(l * 32000), int(r * 32000))
        wf.writeframes(frames)

    print(f"Generated wedding music: {out_path}")

if __name__ == "__main__":
    generate()
