import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Square, Volume2 } from 'lucide-react';
import { Button } from '../../components/Button';

/** Reads text aloud with the phone's own voice. Hidden when the phone has no voice for the language. */
export function ListenButton({ text, lang }: { text: string; lang: 'ur' | 'en' }) {
  const { t } = useTranslation();
  const [voice, setVoice] = useState<SpeechSynthesisVoice>();
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const pick = () => setVoice(window.speechSynthesis.getVoices().find((v) => v.lang.startsWith(lang)));
    pick();
    window.speechSynthesis.addEventListener('voiceschanged', pick);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', pick);
      window.speechSynthesis.cancel();
    };
  }, [lang]);

  if (!voice) return null;

  function toggle() {
    window.speechSynthesis.cancel();
    if (speaking) return setSpeaking(false);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice ?? null;
    utterance.lang = voice?.lang ?? lang;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  return (
    <Button variant="soft" onClick={toggle}>
      {speaking ? <Square aria-hidden="true" className="size-5" /> : <Volume2 aria-hidden="true" className="size-5" />}
      {t(speaking ? 'result.stop' : 'result.listen')}
    </Button>
  );
}
