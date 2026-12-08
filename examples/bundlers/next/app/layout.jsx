import { HinanoScript } from '@hinano/bundler-plugin/next/script'

export const metadata = { title: 'hinano + Next.js' }

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <HinanoScript />
      </head>
      <body>{children}</body>
    </html>
  )
}
