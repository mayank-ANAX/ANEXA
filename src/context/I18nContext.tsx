import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type LanguageCode = 'en' | 'hi' | 'mr';

type Messages = Record<string, string>;

const DICTIONARIES: Record<LanguageCode, Messages> = {
  en: {
    'nav.home': 'Home',
    'nav.explore': 'Explore Hackathons',
    'nav.verify': 'Verify Certificate',
    'nav.login': 'Login',
    'nav.openWorkspace': 'Open Workspace',
    'nav.search': 'Search',
    'nav.searchPlaceholder': 'Search hackathons, teams, submissions, certificates...',
    'nav.settings': 'Preferences & Security',
    'nav.switchRole': 'Switch Role',
    'nav.assistant': 'Assistant',
    'nav.signOut': 'Sign out',
    'theme.light': 'Light',
    'theme.dark': 'Dark',
    'theme.system': 'System',
    'offline.banner': 'You are offline. Public pages remain viewable, and changes will resume once connected.',
    'online.restored': 'Connection restored.',
    'pwa.install': 'Install App',
    'prefs.title': 'Preferences & Security',
    'prefs.tabPreferences': 'Preferences',
    'prefs.tabSecurity': 'Security',
    'prefs.tabAccessibility': 'Accessibility & App',
    'prefs.save': 'Save Preferences',
    'prefs.saved': 'Preferences saved to your account.',
    'recent.label': 'Recent',
  },
  hi: {
    'nav.home': 'होम',
    'nav.explore': 'हैकथॉन खोजें',
    'nav.verify': 'प्रमाणपत्र सत्यापित करें',
    'nav.login': 'लॉगिन',
    'nav.openWorkspace': 'वर्कस्पेस खोलें',
    'nav.search': 'खोजें',
    'nav.searchPlaceholder': 'हैकथॉन, टीम, सबमिशन, प्रमाणपत्र खोजें...',
    'nav.settings': 'प्राथमिकताएँ और सुरक्षा',
    'nav.switchRole': 'भूमिका बदलें',
    'nav.assistant': 'सहायक',
    'nav.signOut': 'साइन आउट',
    'theme.light': 'लाइट',
    'theme.dark': 'डार्क',
    'theme.system': 'सिस्टम',
    'offline.banner': 'आप ऑफ़लाइन हैं। कनेक्शन वापस आने पर बदलाव फिर से शुरू होंगे।',
    'online.restored': 'कनेक्शन बहाल हो गया।',
    'pwa.install': 'ऐप इंस्टॉल करें',
    'prefs.title': 'प्राथमिकताएँ और सुरक्षा',
    'prefs.tabPreferences': 'प्राथमिकताएँ',
    'prefs.tabSecurity': 'सुरक्षा',
    'prefs.tabAccessibility': 'सुगम्यता और ऐप',
    'prefs.save': 'प्राथमिकताएँ सहेजें',
    'prefs.saved': 'प्राथमिकताएँ आपके खाते में सहेजी गईं।',
    'recent.label': 'हाल ही में',
  },
  mr: {
    'nav.home': 'मुख्यपृष्ठ',
    'nav.explore': 'हॅकॅथॉन शोधा',
    'nav.verify': 'प्रमाणपत्र पडताळा',
    'nav.login': 'लॉगिन',
    'nav.openWorkspace': 'वर्कस्पेस उघडा',
    'nav.search': 'शोधा',
    'nav.searchPlaceholder': 'हॅकॅथॉन, संघ, सबमिशन्स, प्रमाणपत्रे शोधा...',
    'nav.settings': 'प्राधान्ये आणि सुरक्षा',
    'nav.switchRole': 'भूमिका बदला',
    'nav.assistant': 'सहायक',
    'nav.signOut': 'साइन आउट',
    'theme.light': 'लाईट',
    'theme.dark': 'डार्क',
    'theme.system': 'सिस्टम',
    'offline.banner': 'तुम्ही ऑफलाइन आहात. कनेक्शन परत आल्यावर बदल पुन्हा सुरू होतील.',
    'online.restored': 'कनेक्शन पूर्ववत झाले.',
    'pwa.install': 'अॅप इंस्टॉल करा',
    'prefs.title': 'प्राधान्ये आणि सुरक्षा',
    'prefs.tabPreferences': 'प्राधान्ये',
    'prefs.tabSecurity': 'सुरक्षा',
    'prefs.tabAccessibility': 'सुगम्यता आणि अॅप',
    'prefs.save': 'प्राधान्ये जतन करा',
    'prefs.saved': 'प्राधान्ये तुमच्या खात्यात जतन केली.',
    'recent.label': 'अलीकडील',
  },
};

export const LANGUAGE_OPTIONS: { code: LanguageCode; label: string; nativeLabel: string }[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी (Hindi)' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी (Marathi)' },
];

interface I18nContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    if (typeof window === 'undefined') return 'en';
    const saved = window.localStorage.getItem('hacksphere-language');
    if (saved === 'en' || saved === 'hi' || saved === 'mr') return saved;
    return 'en';
  });

  useEffect(() => {
    const htmlLang = language === 'hi' ? 'hi-IN' : language === 'mr' ? 'mr-IN' : 'en-IN';
    document.documentElement.setAttribute('lang', htmlLang);
    window.localStorage.setItem('hacksphere-language', language);
  }, [language]);

  const setLanguage = useCallback((lang: LanguageCode) => setLanguageState(lang), []);

  const t = useCallback(
    (key: string) => DICTIONARIES[language]?.[key] || DICTIONARIES.en[key] || key,
    [language]
  );

  return (
    <I18nContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
