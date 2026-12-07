import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const { VITE_SITE_URL } = loadEnv(mode, process.cwd(), 'VITE_')

  return {
    plugins: [
      {
        name: 'lightnings-social-metadata',
        transformIndexHtml(html) {
          if (!VITE_SITE_URL) return
          const site = new URL(VITE_SITE_URL)
          if (
            !['https:', 'http:'].includes(site.protocol) ||
            site.search ||
            site.hash ||
            site.username ||
            site.password
          ) {
            throw new Error(
              'VITE_SITE_URL must be an HTTP(S) URL without credentials, a query, or a fragment.',
            )
          }
          if (!site.pathname.endsWith('/')) site.pathname += '/'
          const image = new URL('social-preview.jpg', site)
          return {
            html: html.replace(
              /(<meta property="og:image" content=")[^"]+(")/,
              (_, before, after) =>
                before + image.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;') + after,
            ),
            tags: [
              { tag: 'link', attrs: { rel: 'canonical', href: site.href } },
              { tag: 'meta', attrs: { property: 'og:url', content: site.href } },
              { tag: 'meta', attrs: { name: 'twitter:image', content: image.href } },
            ],
          }
        },
      },
    ],
  }
})
