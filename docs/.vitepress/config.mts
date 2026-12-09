import { defineConfig } from 'vitepress'
import type { DefaultTheme } from 'vitepress'

const repo = 'https://github.com/eFFx/hinano'
const site = 'https://effx.github.io/hinano/'
const tagline = {
  en: 'In-page DevTools for the mobile web',
  ko: '모바일 웹을 위한 인페이지 개발자 도구',
}

function sidebar(prefix: string, ko: boolean): DefaultTheme.SidebarItem[] {
  const t = (en: string, kr: string) => (ko ? kr : en)
  return [
    {
      text: t('Guide', '가이드'),
      items: [
        { text: t('Introduction', '소개'), link: `${prefix}/guide/intro` },
        { text: t('Installation', '설치'), link: `${prefix}/guide/installation` },
        { text: t('Browser support', '브라우저 지원'), link: `${prefix}/guide/browser-support` },
        { text: t('Script tag (CDN)', '스크립트 태그 (CDN)'), link: `${prefix}/guide/script-tag` },
        { text: t('Bookmarklet', '북마클릿'), link: `${prefix}/guide/bookmarklet` },
        { text: t('npm package', 'npm 패키지'), link: `${prefix}/guide/npm` },
        { text: t('Bundler plugin', '번들러 플러그인'), link: `${prefix}/guide/bundlers` },
        {
          text: t('Framework components', '프레임워크 컴포넌트'),
          link: `${prefix}/guide/frameworks`,
        },
      ],
    },
    {
      text: t('Panels', '패널'),
      items: [
        { text: t('Built-in panels', '기본 패널'), link: `${prefix}/guide/panels` },
        { text: t('Optional plugins', '추가 플러그인'), link: `${prefix}/guide/plugins` },
      ],
    },
    {
      text: t('Reference', '레퍼런스'),
      items: [
        { text: t('API', 'API'), link: `${prefix}/reference/api` },
        {
          text: t('Writing a plugin', '플러그인 만들기'),
          link: `${prefix}/reference/writing-plugins`,
        },
      ],
    },
    {
      text: t('More', '더 보기'),
      items: [
        {
          text: t('Security & isolation', '보안과 격리'),
          link: `${prefix}/guide/security`,
        },
        { text: 'FAQ', link: `${prefix}/guide/faq` },
        { text: t('Contributing', '기여하기'), link: `${prefix}/guide/contributing` },
      ],
    },
  ]
}

function nav(prefix: string, ko: boolean): DefaultTheme.NavItem[] {
  return [
    { text: ko ? '가이드' : 'Guide', link: `${prefix}/guide/intro` },
    { text: ko ? '패널' : 'Panels', link: `${prefix}/guide/panels` },
    { text: 'API', link: `${prefix}/reference/api` },
    { text: ko ? '플레이그라운드' : 'Playground', link: `${prefix}/playground` },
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
    const ko = pageData.relativePath.startsWith('ko/')
    const path = pageData.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')
    const url = `${site}${path}`
    const home = pageData.frontmatter.layout === 'home'
    const title = home ? `Hinano — ${ko ? tagline.ko : tagline.en}` : `${pageData.title} | Hinano`
    const description =
      pageData.description || siteData.locales[ko ? 'ko' : 'root']?.description || ''
    const alternate = path.replace(/^ko\//, '')
    return [
      ['link', { rel: 'canonical', href: url }],
      ['link', { rel: 'alternate', hreflang: 'en', href: `${site}${alternate}` }],
      ['link', { rel: 'alternate', hreflang: 'ko', href: `${site}ko/${alternate}` }],
      ['link', { rel: 'alternate', hreflang: 'x-default', href: `${site}${alternate}` }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:locale', content: ko ? 'ko_KR' : 'en_US' }],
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
        nav: nav('', false),
        sidebar: sidebar('', false),
      },
    },
    ko: {
      label: '한국어',
      lang: 'ko',
      link: '/ko/',
      title: 'Hinano',
      description:
        '모바일 웹을 위한 인페이지 개발자 도구. WebView, 인앱 브라우저, iOS Safari에서 Console, Elements, Network 등을 쓸 수 있어요. eruda에서 영감을 받았어요.',
      themeConfig: {
        nav: nav('/ko', true),
        sidebar: sidebar('/ko', true),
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
  },
})
