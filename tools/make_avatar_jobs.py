#!/usr/bin/env python3
"""Write tools/avatar_anim_jobs.json: four edit-the-portrait jobs (blink, talk, win, lose) per opponent avatar.
usage: python3 tools/make_avatar_jobs.py        (all opponents)
then:  node tools/gen_image.js tools/avatar_anim_jobs.json [job-id ...]  and  python3 tools/process_avatars.py"""
import json, os
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DEALERS = {'bubbles', 'chief', 'dale', 'pearl', 'sal', 'vex'}
ids = sorted(f[:-4] for f in os.listdir(os.path.join(root, 'assets/avatars')) if f.endswith('.jpg') and '_' not in f and f[:-4] not in DEALERS)
KEEP = ' Keep everything else pixel-identical: same face, pose, framing, crop, clothing, colours, background and ink style (keep any hat, glasses, props or cards exactly as they are).'
KINDS = {
  'blink': 'Edit this exact portrait: change ONLY the eyes so they are gently closed (a relaxed mid-blink, eyelids shut).' + KEEP,
  'talk': 'Edit this exact portrait: change ONLY the mouth so the lips are naturally parted as if mid-sentence while speaking (mouth slightly open, relaxed). Keep the eyes OPEN.' + KEEP,
  'win': 'Edit this exact portrait: change ONLY the facial expression to delighted and triumphant (a big gleeful grin, brows lifted, eyes bright and open).' + KEEP,
  'lose': 'Edit this exact portrait: change ONLY the facial expression to gutted disappointment (brows pinched together, a pained wince or grimace, mouth turned down, eyes open).' + KEEP,
}
jobs = [{'id': f'{k}_{i}', 'model': 'google/gemini-nano-banana-3', 'aspect_ratio': '1:1', 'refs': [f'assets/avatars/{i}.jpg'], 'out': f'assets/source/av_{i}_{k}_raw.png', 'prompt': p} for i in ids for k, p in KINDS.items()]
json.dump(jobs, open(os.path.join(root, 'tools/avatar_anim_jobs.json'), 'w'), indent=1)
print(len(ids), 'avatars,', len(jobs), 'jobs')
