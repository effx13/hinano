import { NoahScript } from '@noah/bundler-plugin/next/script'

export const metadata = { title: 'noah + Next.js' }

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <NoahScript />
      </head>
      <body>{children}</body>
    </html>
  )
}
