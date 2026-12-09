POKERMANIA DEALER VOICE PACK  (2026-12-08)
=====================================================================
Models: Qwen3-TTS 12Hz 1.7B (Alibaba, Apache-2.0). Per dealer, a short reference clip was designed with the VoiceDesign model from the dealer's
voice description (verbatim from dealers.json) plus the performance notes. Every other clip was then rendered with the Base model using that one
reference as a voice-clone prompt, so each dealer keeps the same identity. QA: Whisper large-v3-turbo transcription, up to 4 attempts per clip.
Settings: bf16, batch of 6 lines per call, 24 kHz mono, 48 kbps CBR mp3, -16 LUFS (gated, per clip), limiter at -1 dBFS, 5 ms fades, no effects.

CHANGE FROM THE ORIGINAL PLAN (agreed with the user): numbers and units are NOT included and nothing is spliced.
 - Omitted: all 32 'number' fragments and the 4 'unit' fragments (ids listed in each manifest.json: omitted_number_unit_fragment_ids).
 - Why: independently rendered neural-TTS words (pitch/pace/energy differ per word) sounded rough when joined, even after levelling, matching and crossfading.
 - Added (additive folders): card/card_<rank>_<suit>.mp3 (52 whole card names, e.g. card_king_hearts) and namewin/win_<persona id>.mp3 (24 'X wins the pot.').
 - Fragment method: every remaining fragment is a standalone, natural, whole utterance (no carrier sentence, no cutting). Lead-in fragments therefore end with
   natural falling intonation and are not suitable for chaining mid-sentence.
Per dealer: 214 aside + 4 quip + 128 frag + 24 name + 52 card + 24 namewin = 446 files (x6 = 2,676).
Bubbles was redesigned after the first audition (original voice was too high-pitched); see bubbles/voice.json for the description used.
Names use the 'spoken' field from persona_names.json; qa_report.json shows where Whisper spells a name differently from the intended text.
See qa_report.json for per-clip attempts, ASR text and pass/fail. 'passed_qa' false means the best of 4 attempts still failed the automatic gate; the clip is shipped anyway.
