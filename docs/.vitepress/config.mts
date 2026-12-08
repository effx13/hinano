import { defineConfig } from 'vitepress'
import type { DefaultTheme } from 'vitepress'

const repo = 'https://github.com/eFFx/hinano'

function sidebar(prefix: string, ko: boolean): DefaultTheme.SidebarItem[] {
  const t = (en: string, kr: string) => (ko ? kr : en)
  return [
    {
      text: t('Guide', '가이드'),
      items: [
        { text: t('Introduction', '소개'), link: `${prefix}/guide/intro` },
        { text: t('Installation', '설치'), link: `${prefix}/guide/installation` },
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
        { text: t('Accessibility', '접근성'), link: `${prefix}/guide/accessibility` },
        { text: 'FAQ', link: `${prefix}/guide/faq` },
      ],
    },
  ]
}

function nav(prefix: string, ko: boolean): DefaultTheme.NavItem[] {
  return [
    { text: ko ? '가이드' : 'Guide', link: `${prefix}/guide/intro` },
    { text: ko ? '패널' : 'Panels', link: `${prefix}/guide/panels` },
    { text: 'API', link: `${prefix}/reference/api` },
    {
      text: 'npm',
      link: 'https://www.npmjs.com/package/@hinano/devtools',
    },
  ]
}

export default defineConfig({
  base: '/hinano/',
  title: 'hinano',
  cleanUrls: true,
  lastUpdated: true,
  head: [
    ['meta', { name: 'theme-color', content: '#e05a8a' }],
    ['meta', { property: 'og:title', content: 'hinano' }],
  ],
  themeConfig: {
    socialLinks: [{ icon: 'github', link: repo }],
    search: { provider: 'local' },
    editLink: { pattern: `${repo}/edit/main/docs/:path` },
    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2026 hinano contributors',
    },
  },
  locales: {
    root: {
      label: 'English',
      lang: 'en',
      description: 'Chrome DevTools-like devtools that run inside any page, built for phones.',
      themeConfig: {
        nav: nav('', false),
        sidebar: sidebar('', false),
      },
    },
    ko: {
      label: '한국어',
      lang: 'ko',
      link: '/ko/',
      description: '어떤 페이지 안에서든 동작하는 모바일 우선 Chrome DevTools 스타일 개발자 도구.',
      themeConfig: {
        nav: nav('/ko', true),
        sidebar: sidebar('/ko', true),
        outline: { label: '이 페이지에서' },
        docFooter: { prev: '이전', next: '다음' },
        editLink: {
          pattern: `${repo}/edit/main/docs/:path`,
          text: 'GitHub에서 이 페이지 수정하기',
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
