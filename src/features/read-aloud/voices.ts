// Which voices AdaptLens may use, and which one to pick.
//
// Why on-device only: Chrome also lists "Google ..." voices that are synthesised
// on a Google server, so the selected text would leave the computer. AdaptLens
// promises no network use (rule 3), so only voices with localService === true are
// offered. If the computer has none, read aloud says so instead of using an online one.

/** The parts of SpeechSynthesisVoice that AdaptLens reads (easy to fake in tests). */
export interface VoiceLike {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
}

/** Keeps on-device voices only, sorted by language then name so the list is stable. */
export function localVoices<V extends VoiceLike>(voices: readonly V[]): V[] {
  return voices
    .filter((voice) => voice.localService === true)
    .sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
}

/** "en-GB" -> "en". Language tags compare case-insensitively. */
function primaryLanguage(tag: string): string {
  return tag.split(/[-_]/)[0]!.toLowerCase();
}

/**
 * Picks the voice to read with, from on-device voices only:
 * 1. the one the user chose before (if it still exists),
 * 2. the system default, if it speaks the page's language,
 * 3. any voice that speaks the page's language (exact region first),
 * 4. the system default, 5. the first voice.
 * Returns null when there is no on-device voice at all.
 */
export function pickVoice<V extends VoiceLike>(
  voices: readonly V[],
  savedURI: string | null,
  pageLang: string,
): V | null {
  const local = localVoices(voices);
  if (local.length === 0) return null;

  const saved = savedURI === null ? undefined : local.find((voice) => voice.voiceURI === savedURI);
  if (saved) return saved;

  const wanted = primaryLanguage(pageLang || 'en');
  const speaksPage = (voice: V) => primaryLanguage(voice.lang) === wanted;
  const systemDefault = local.find((voice) => voice.default);
  if (systemDefault && speaksPage(systemDefault)) return systemDefault;

  const exact = local.find((voice) => voice.lang.toLowerCase() === pageLang.toLowerCase());
  return exact ?? local.find(speaksPage) ?? systemDefault ?? local[0]!;
}

/**
 * Chrome fills the voice list asynchronously: getVoices() is often empty at first
 * and a voiceschanged event follows. Waits for that, but never longer than `ms`
 * (some systems never fire it).
 */
export function loadVoices(synth: SpeechSynthesis, ms = 1500): Promise<SpeechSynthesisVoice[]> {
  const now = synth.getVoices();
  if (now.length > 0) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      synth.removeEventListener('voiceschanged', done);
      resolve(synth.getVoices());
    };
    const timer = window.setTimeout(done, ms);
    synth.addEventListener('voiceschanged', done);
  });
}

/** A heading in the voice menu ("English (United Kingdom)") and the voices under it. */
export interface VoiceGroup<V extends VoiceLike = VoiceLike> {
  lang: string;
  label: string;
  voices: V[];
}

/** "en-GB" -> "English (United Kingdom)"; the tag itself if the browser cannot name it. */
export function languageName(tag: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language', languageDisplay: 'standard' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/**
 * Windows names voices "Microsoft Hazel - English (United Kingdom)". Under a
 * language heading the part after the dash only repeats it, so it is dropped.
 */
export function shortVoiceName(name: string): string {
  return name.replace(/\s+-\s+[^-]*\([^)]*\)\s*$/, '').trim() || name;
}

/**
 * On-device voices grouped by language and accent (en-US and en-GB are
 * separate groups, so accents are easy to compare). Groups in the page's
 * language come first, then the rest alphabetically.
 */
export function groupVoices<V extends VoiceLike>(voices: readonly V[], pageLang: string): VoiceGroup<V>[] {
  const groups = new Map<string, VoiceGroup<V>>();
  for (const voice of localVoices(voices)) {
    const key = voice.lang.replace('_', '-').toLowerCase();
    let group = groups.get(key);
    if (!group) {
      group = { lang: voice.lang, label: languageName(voice.lang.replace('_', '-')), voices: [] };
      groups.set(key, group);
    }
    group.voices.push(voice);
  }
  const wanted = primaryLanguage(pageLang || 'en');
  const rank = (group: VoiceGroup<V>) => (primaryLanguage(group.lang) === wanted ? 0 : 1);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
}
