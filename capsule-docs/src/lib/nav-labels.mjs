// The site chrome's own words in every docs locale: the sidebar's top-level
// group labels, the header's section links, the version switcher and banner, and the footer's jump links. The
// pages themselves are translated in src/content/docs/<key>/ and Starlight's
// UI strings come from Starlight (or src/content/i18n/); these are the few
// labels this site adds. English is the key and the fallback.

import { DOCS_LOCALES, langOf } from './locales.mjs';

/**
 * Each English label's rendering per BCP-47 tag. Every label carries every
 * docs locale (src/lib/nav-labels.test.mjs).
 *
 * @type {Readonly<Record<string, Readonly<Record<string, string>>>>}
 */
export const NAV_LABELS = Object.freeze({
    Guides: {
        'zh-Hans': '指南',
        'zh-Hant': '指南',
        ja: 'ガイド',
        ko: '가이드',
        fr: 'Guides',
        de: 'Anleitungen',
        es: 'Guías',
        'pt-BR': 'Guias',
        it: 'Guide',
        ru: 'Руководства',
        hi: 'गाइड',
        ar: 'الأدلة',
    },
    Features: {
        'zh-Hans': '功能',
        'zh-Hant': '功能',
        ja: '機能',
        ko: '기능',
        fr: 'Fonctionnalités',
        de: 'Funktionen',
        es: 'Funciones',
        'pt-BR': 'Recursos',
        it: 'Funzionalità',
        ru: 'Возможности',
        hi: 'सुविधाएँ',
        ar: 'الميزات',
    },
    Design: {
        'zh-Hans': '设计',
        'zh-Hant': '設計',
        ja: '設計',
        ko: '설계',
        fr: 'Conception',
        de: 'Design',
        es: 'Diseño',
        'pt-BR': 'Design',
        it: 'Progettazione',
        ru: 'Архитектура',
        hi: 'डिज़ाइन',
        ar: 'التصميم',
    },
    Development: {
        'zh-Hans': '开发',
        'zh-Hant': '開發',
        ja: '開発',
        ko: '개발',
        fr: 'Développement',
        de: 'Entwicklung',
        es: 'Desarrollo',
        'pt-BR': 'Desenvolvimento',
        it: 'Sviluppo',
        ru: 'Разработка',
        hi: 'विकास',
        ar: 'التطوير',
    },
    Reference: {
        'zh-Hans': '参考',
        'zh-Hant': '參考',
        ja: 'リファレンス',
        ko: '레퍼런스',
        fr: 'Référence',
        de: 'Referenz',
        es: 'Referencia',
        'pt-BR': 'Referência',
        it: 'Riferimento',
        ru: 'Справочник',
        hi: 'संदर्भ',
        ar: 'المرجع',
    },
    'Suggest a change': {
        'zh-Hans': '建议修改',
        'zh-Hant': '建議修改',
        ja: '変更を提案',
        ko: '변경 제안',
        fr: 'Suggérer une modification',
        de: 'Änderung vorschlagen',
        es: 'Sugerir un cambio',
        'pt-BR': 'Sugerir uma alteração',
        it: 'Suggerisci una modifica',
        ru: 'Предложить изменение',
        hi: 'बदलाव सुझाएँ',
        ar: 'اقترح تعديلاً',
    },
    Blog: {
        'zh-Hans': '博客',
        'zh-Hant': '部落格',
        ja: 'ブログ',
        ko: '블로그',
        fr: 'Blog',
        de: 'Blog',
        es: 'Blog',
        'pt-BR': 'Blog',
        it: 'Blog',
        ru: 'Блог',
        hi: 'ब्लॉग',
        ar: 'المدونة',
    },
    // The narrow-screen section menu's name outside every section.
    Sections: {
        'zh-Hans': '栏目',
        'zh-Hant': '欄目',
        ja: 'セクション',
        ko: '섹션',
        fr: 'Rubriques',
        de: 'Bereiche',
        es: 'Secciones',
        'pt-BR': 'Seções',
        it: 'Sezioni',
        ru: 'Разделы',
        hi: 'अनुभाग',
        ar: 'الأقسام',
    },
    Documentation: {
        'zh-Hans': '文档',
        'zh-Hant': '文件',
        ja: 'ドキュメント',
        ko: '문서',
        fr: 'Documentation',
        de: 'Dokumentation',
        es: 'Documentación',
        'pt-BR': 'Documentação',
        it: 'Documentazione',
        ru: 'Документация',
        hi: 'दस्तावेज़',
        ar: 'التوثيق',
    },
    Roadmap: {
        'zh-Hans': '路线图',
        'zh-Hant': '路線圖',
        ja: 'ロードマップ',
        ko: '로드맵',
        fr: 'Feuille de route',
        de: 'Roadmap',
        es: 'Hoja de ruta',
        'pt-BR': 'Roteiro',
        it: 'Roadmap',
        ru: 'Дорожная карта',
        hi: 'रोडमैप',
        ar: 'خارطة الطريق',
    },
    Discussions: {
        'zh-Hans': '讨论',
        'zh-Hant': '討論',
        ja: 'ディスカッション',
        ko: '토론',
        fr: 'Discussions',
        de: 'Diskussionen',
        es: 'Debates',
        'pt-BR': 'Discussões',
        it: 'Discussioni',
        ru: 'Обсуждения',
        hi: 'चर्चाएँ',
        ar: 'النقاشات',
    },
    Downloads: {
        'zh-Hans': '下载',
        'zh-Hant': '下載',
        ja: 'ダウンロード',
        ko: '다운로드',
        fr: 'Téléchargements',
        de: 'Downloads',
        es: 'Descargas',
        'pt-BR': 'Downloads',
        it: 'Download',
        ru: 'Загрузки',
        hi: 'डाउनलोड',
        ar: 'التنزيلات',
    },
    Support: {
        'zh-Hans': '支持',
        'zh-Hant': '支援',
        ja: 'サポート',
        ko: '지원',
        fr: 'Assistance',
        de: 'Support',
        es: 'Soporte',
        'pt-BR': 'Suporte',
        it: 'Supporto',
        ru: 'Поддержка',
        hi: 'सहायता',
        ar: 'الدعم',
    },
    Unreleased: {
        'zh-Hans': '未发布',
        'zh-Hant': '未發布',
        ja: '未リリース',
        ko: '미출시',
        fr: 'Non publiée',
        de: 'Unveröffentlicht',
        es: 'Sin publicar',
        'pt-BR': 'Não lançada',
        it: 'Non rilasciata',
        ru: 'Не выпущено',
        hi: 'अप्रकाशित',
        ar: 'غير صادر',
    },
    latest: {
        'zh-Hans': '最新',
        'zh-Hant': '最新',
        ja: '最新',
        ko: '최신',
        fr: 'dernière',
        de: 'aktuell',
        es: 'última',
        'pt-BR': 'mais recente',
        it: 'ultima',
        ru: 'последняя',
        hi: 'नवीनतम',
        ar: 'الأحدث',
    },
    'You are reading the docs for v{current}.': {
        'zh-Hans': '您正在阅读 v{current} 的文档。',
        'zh-Hant': '您正在閱讀 v{current} 的文件。',
        ja: 'v{current} のドキュメントを表示しています。',
        ko: 'v{current} 문서를 보고 있습니다.',
        fr: 'Vous lisez la documentation de la v{current}.',
        de: 'Sie lesen die Dokumentation zu v{current}.',
        es: 'Está leyendo la documentación de v{current}.',
        'pt-BR': 'Você está lendo a documentação da v{current}.',
        it: 'Stai leggendo la documentazione della v{current}.',
        ru: 'Вы читаете документацию для v{current}.',
        hi: 'आप v{current} का दस्तावेज़ पढ़ रहे हैं।',
        ar: 'أنت تقرأ توثيق الإصدار v{current}.',
    },
    'These docs describe unreleased changes.': {
        'zh-Hans': '本文档描述的是尚未发布的更改。',
        'zh-Hant': '本文件描述的是尚未發布的變更。',
        ja: 'このドキュメントは未リリースの変更を説明しています。',
        ko: '이 문서는 아직 출시되지 않은 변경 사항을 설명합니다.',
        fr: 'Cette documentation décrit des changements non publiés.',
        de: 'Diese Dokumentation beschreibt unveröffentlichte Änderungen.',
        es: 'Esta documentación describe cambios sin publicar.',
        'pt-BR': 'Esta documentação descreve mudanças ainda não lançadas.',
        it: 'Questa documentazione descrive modifiche non ancora rilasciate.',
        ru: 'Эта документация описывает ещё не выпущенные изменения.',
        hi: 'यह दस्तावेज़ अप्रकाशित बदलावों का वर्णन करता है।',
        ar: 'يصف هذا التوثيق تغييرات لم تصدر بعد.',
    },
    'Read v{newest}, the newest release': {
        'zh-Hans': '阅读最新版本 v{newest}',
        'zh-Hant': '閱讀最新版本 v{newest}',
        ja: '最新リリース v{newest} を読む',
        ko: '최신 릴리스 v{newest} 보기',
        fr: 'Lire la v{newest}, dernière version publiée',
        de: 'v{newest} lesen, das neueste Release',
        es: 'Leer v{newest}, la versión más reciente',
        'pt-BR': 'Ler a v{newest}, a versão mais recente',
        it: 'Leggi la v{newest}, la versione più recente',
        ru: 'Читать v{newest}, последний выпуск',
        hi: 'नवीनतम रिलीज़ v{newest} पढ़ें',
        ar: 'اقرأ v{newest}، أحدث إصدار',
    },
});

/**
 * `label` in a locale's language, or `label` itself (English) for the root
 * locale or a label with no translation (a proper name such as GitHub).
 *
 * @param {string} label The English label.
 * @param {string | undefined} locale A docs locale key, or undefined for root.
 * @returns {string}
 */
export function localizeLabel(label, locale) {
    if (locale === undefined || locale === 'root') return label;
    return NAV_LABELS[label]?.[langOf(locale)] ?? label;
}

/**
 * A Starlight sidebar entry's `translations` for an English label: every
 * docs locale's rendering, keyed by BCP-47 tag.
 *
 * @param {string} label
 * @returns {Record<string, string>}
 */
export function sidebarTranslations(label) {
    const byLang = NAV_LABELS[label];
    if (!byLang) throw new Error(`no translations for the label "${label}"`);
    return Object.fromEntries(
        DOCS_LOCALES.map(({ lang }) => [lang, byLang[lang]]),
    );
}
