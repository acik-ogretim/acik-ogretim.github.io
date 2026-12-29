/** An empty or unavailable voice leaves the device in charge of Turkish speech. */
export function sesSec(utter: SpeechSynthesisUtterance, voiceURI: string): void {
  utter.lang = "tr-TR";
  if (!voiceURI) return;
  const voice = speechSynthesis.getVoices().find((v) => v.voiceURI === voiceURI);
  if (voice) utter.voice = voice;
}
