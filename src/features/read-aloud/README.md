# M8.5 — read aloud

Placeholder. Built after M8, once the baseline is accepted. See README.md.

Plan in brief:
- When the reader selects text, a small "Read aloud" button appears beside it (shadow root,
  keyboard-operable, Escape closes it). It shares the selection toolbar with M8's highlight
  and note tools.
- Speech uses the browser's Web Speech API (`speechSynthesis`) with **on-device voices only**
  (`voice.localService === true`). Some Chrome voices are online and would send the text to a
  server, which breaks the no-network rule. No new permission is needed.
- Controls: play/pause, stop, speed and voice; the choices are remembered like other options.
- Each sentence is highlighted while it is read, without changing the page's text.
- Works inside reader view too. AdaptLens may later learn to suggest it (selecting lots of
  text is already a sensing signal), but only after it has been used by hand.
