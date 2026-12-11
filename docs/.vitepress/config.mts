import { cpSync, createReadStream, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'
import type { DefaultTheme } from 'vitepress'

const repo = 'https://github.com/effx13/hinano'
const site = 'https://effx13.github.io/hinano/'
type Locale = 'en' | 'ko' | 'ja'

const tagline: Record<Locale, string> = {
  en: 'In-page DevTools for the mobile web',
  ko: '모바일 웹을 위한 인페이지 개발자 도구',
  ja: 'モバイルウェブのためのインページ DevTools',
}
const ogLocale: Record<Locale, string> = { en: 'en_US', ko: 'ko_KR', ja: 'ja_JP' }

// Every page runs the script-tag build, served next to the docs.
const devtools = fileURLToPath(new URL('../../packages/devtools/dist/', import.meta.url))
// Not deferred, so that it runs before the app and records page startup.
const devtoolsScript = { src: '/hinano/devtools/hinano.js', 'data-auto': 'false' }
const isScript = (path: string) => /^(plugins\/)?[\w.-]+\.js$/.test(path)

function localeOf(relativePath: string): Locale {
  if (relativePath.startsWith('ko/')) return 'ko'
  if (relativePath.startsWith('ja/')) return 'ja'
  return 'en'
}

function sidebar(prefix: string, locale: Locale): DefaultTheme.SidebarItem[] {
  const t = (en: string, ko: string, ja: string) => ({ en, ko, ja })[locale]
  return [
    {
      text: t('Guide', '가이드', 'ガイド'),
      items: [
        { text: t('Introduction', '소개', 'はじめに'), link: `${prefix}/guide/intro` },
        { text: t('Installation', '설치', 'インストール'), link: `${prefix}/guide/installation` },
        {
          text: t('Browser support', '브라우저 지원', 'ブラウザサポート'),
          link: `${prefix}/guide/browser-support`,
        },
        {
          text: t('Script tag (CDN)', '스크립트 태그 (CDN)', 'script タグ (CDN)'),
          link: `${prefix}/guide/script-tag`,
        },
        {
          text: t('Bookmarklet', '북마클릿', 'ブックマークレット'),
          link: `${prefix}/guide/bookmarklet`,
        },
        { text: t('npm package', 'npm 패키지', 'npm パッケージ'), link: `${prefix}/guide/npm` },
        {
          text: t('Bundler plugin', '번들러 플러그인', 'バンドラープラグイン'),
          link: `${prefix}/guide/bundlers`,
        },
        {
          text: t('Framework components', '프레임워크 컴포넌트', 'フレームワークコンポーネント'),
          link: `${prefix}/guide/frameworks`,
        },
      ],
    },
    {
      text: t('Panels', '패널', 'パネル'),
      items: [
        {
          text: t('Built-in panels', '기본 패널', '組み込みパネル'),
          link: `${prefix}/guide/panels`,
        },
        {
          text: t('Optional plugins', '추가 플러그인', 'オプションプラグイン'),
          link: `${prefix}/guide/plugins`,
        },
      ],
    },
    {
      text: t('Reference', '레퍼런스', 'リファレンス'),
      items: [
        { text: 'API', link: `${prefix}/reference/api` },
        {
          text: t('Writing a plugin', '플러그인 만들기', 'プラグインを作る'),
          link: `${prefix}/reference/writing-plugins`,
        },
      ],
    },
    {
      text: t('More', '더 보기', 'その他'),
      items: [
        {
          text: t('Security & isolation', '보안과 격리', 'セキュリティと分離'),
          link: `${prefix}/guide/security`,
        },
        { text: 'FAQ', link: `${prefix}/guide/faq` },
        {
          text: t('Migrating to 2.0', '2.0으로 옮기기', '2.0 への移行'),
          link: `${prefix}/guide/migration`,
        },
        {
          text: t('Contributing', '기여하기', 'コントリビューション'),
          link: `${prefix}/guide/contributing`,
        },
      ],
    },
  ]
}

function nav(prefix: string, locale: Locale): DefaultTheme.NavItem[] {
  const t = (en: string, ko: string, ja: string) => ({ en, ko, ja })[locale]
  return [
    { text: t('Guide', '가이드', 'ガイド'), link: `${prefix}/guide/intro` },
    { text: t('Panels', '패널', 'パネル'), link: `${prefix}/guide/panels` },
    { text: 'API', link: `${prefix}/reference/api` },
    { text: t('Playground', '플레이그라운드', 'プレイグラウンド'), link: `${prefix}/playground` },
    {
      text: 'npm',
      link: 'https://www.npmjs.com/package/@hinano/devtools',
    },
  ]
}

export default defineConfig({
  base: '/hinano/',
  title: 'Hinano',
  titleTemplate: ':title | Hinano',
  cleanUrls: true,
  lastUpdated: true,
  sitemap: { hostname: site },
  vite: {
    plugins: [
      {
        name: 'hinano-devtools',
        // The dev server ignores transformHead.
        transformIndexHtml: () => [
          { tag: 'script', attrs: devtoolsScript, injectTo: 'head-prepend' },
        ],
        configureServer(server) {
          server.middlewares.use('/hinano/devtools', (request, response, next) => {
            const path = (request.url ?? '').slice(1).replace(/\?.*$/, '')
            if (!isScript(path) || !existsSync(join(devtools, path))) return next()
            response.setHeader('content-type', 'text/javascript')
            createReadStream(join(devtools, path)).pipe(response)
          })
        },
      },
    ],
  },
  buildEnd({ outDir }) {
    cpSync(devtools, join(outDir, 'devtools'), {
      recursive: true,
      filter: (source) => !/\.(map|d\.ts)$/.test(source),
    })
  },
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/hinano/logo.svg' }],
    ['link', { rel: 'apple-touch-icon', href: '/hinano/apple-touch-icon.png' }],
    ['meta', { name: 'theme-color', content: '#fa96c8' }],
    ['meta', { name: 'author', content: 'hinano contributors' }],
    [
      'meta',
      {
        name: 'keywords',
        content:
          'devtools, mobile, debugging, console, eruda, webview, ios safari, chrome devtools, in-app browser',
      },
    ],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Hinano' }],
    ['meta', { property: 'og:image', content: `${site}og.png` }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    ['meta', { property: 'og:image:alt', content: `Hinano — ${tagline.en}` }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:image', content: `${site}og.png` }],
  ],
  transformHead({ pageData, siteData }) {
    const locale = localeOf(pageData.relativePath)
    const path = pageData.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')
    const url = `${site}${path}`
    const home = pageData.frontmatter.layout === 'home'
    const title = home ? `Hinano — ${tagline[locale]}` : `${pageData.title} | Hinano`
    const description =
      pageData.description || siteData.locales[locale === 'en' ? 'root' : locale]?.description || ''
    const alternate = path.replace(/^(ko|ja)\//, '')
    return [
      ['script', devtoolsScript],
      ['link', { rel: 'canonical', href: url }],
      ['link', { rel: 'alternate', hreflang: 'en', href: `${site}${alternate}` }],
      ['link', { rel: 'alternate', hreflang: 'ko', href: `${site}ko/${alternate}` }],
      ['link', { rel: 'alternate', hreflang: 'ja', href: `${site}ja/${alternate}` }],
      ['link', { rel: 'alternate', hreflang: 'x-default', href: `${site}${alternate}` }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:locale', content: ogLocale[locale] }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }],
    ]
  },
  themeConfig: {
    logo: '/logo.svg',
    socialLinks: [{ icon: 'github', link: repo }],
    search: { provider: 'local' },
    editLink: { pattern: `${repo}/edit/main/docs/:path` },
    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2026 Hinano contributors',
    },
  },
  locales: {
    root: {
      label: 'English',
      lang: 'en',
      title: 'Hinano',
      description:
        'In-page DevTools for the mobile web. Console, Elements, Network and more inside WebViews, in-app browsers and iOS Safari, inspired by eruda.',
      themeConfig: {
        nav: nav('', 'en'),
        sidebar: sidebar('', 'en'),
      },
    },
    ko: {
      label: '한국어',
      lang: 'ko',
      link: '/ko/',
      title: 'Hinano',
      description:
        '모바일 웹을 위한 인페이지 개발자 도구. WebView, 인앱 브라우저, iOS Safari에서 Console, Elements, Network 등을 쓸 수 있습니다. eruda에서 영감을 받아 만들었습니다.',
      themeConfig: {
        nav: nav('/ko', 'ko'),
        sidebar: sidebar('/ko', 'ko'),
        outline: { label: '목차' },
        docFooter: { prev: '이전', next: '다음' },
        editLink: {
          pattern: `${repo}/edit/main/docs/:path`,
          text: 'GitHub에서 이 페이지 수정',
        },
        lastUpdated: { text: '마지막 수정' },
        returnToTopLabel: '맨 위로',
        sidebarMenuLabel: '메뉴',
        darkModeSwitchLabel: '다크 모드',
        langMenuLabel: '언어 변경',
      },
    },
    ja: {
      label: '日本語',
      lang: 'ja',
      link: '/ja/',
      title: 'Hinano',
      description:
        'モバイルウェブのためのインページ DevTools。WebView、アプリ内ブラウザ、iOS Safari で Console、Elements、Network などを利用できます。eruda にインスパイアされています。',
      themeConfig: {
        nav: nav('/ja', 'ja'),
        sidebar: sidebar('/ja', 'ja'),
        outline: { label: '目次' },
        docFooter: { prev: '前のページ', next: '次のページ' },
        editLink: {
          pattern: `${repo}/edit/main/docs/:path`,
          text: 'GitHub でこのページを編集',
        },
        lastUpdated: { text: '最終更新' },
        returnToTopLabel: 'トップへ戻る',
        sidebarMenuLabel: 'メニュー',
        darkModeSwitchLabel: 'ダークモード',
        lightModeSwitchTitle: 'ライトモードに切り替え',
        darkModeSwitchTitle: 'ダークモードに切り替え',
        skipToContentLabel: '本文へスキップ',
        langMenuLabel: '言語を変更',
        notFound: {
          title: 'ページが見つかりません',
          quote: 'URL が変更されたか、ページが削除された可能性があります。',
          linkLabel: 'ホームへ戻る',
          linkText: 'ホームへ戻る',
        },
      },
    },
  },
})
