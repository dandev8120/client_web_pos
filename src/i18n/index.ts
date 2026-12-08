import en from '@/i18n/locales/en.json';
import vi from '@/i18n/locales/vi.json';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

const resources = { en, vi };

try {
  await i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      resources,
      fallbackLng: 'vi',
      supportedLngs: ['vi', 'en'],
      interpolation: { escapeValue: false },
    });
} catch (error) {
  console.warn('i18n: Không khởi tạo được ngôn ngữ ứng dụng.', error);
}

export default i18n;
