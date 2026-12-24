import { Helmet } from 'react-helmet-async'
import { SITE, sharePictureFor } from '../utils/sharePicture'

/**
 * Per-route head metadata.
 *
 * `index.html` ships one set of meta tags for the whole SPA, so every
 * Twitter/WhatsApp share preview looks identical regardless of which page
 * was actually shared. This component lets each route declare its own
 * title, description, canonical, and Open Graph tags. Helmet replaces
 * matching tags from index.html on every navigation.
 *
 * Pass `path` as the route path (no origin) — we build the absolute
 * canonical and og:url from it. `image` is for a page with a picture of its
 * own (a blog cover); every other page gets one of ours (sharePicture.js).
 *
 *   <SeoHelmet
 *     title="Games"
 *     description="Play CBC-aligned learning games."
 *     path="/games"
 *   />
 */
export default function SeoHelmet({
  title,
  description,
  path,
  image,
  type = 'website',
  noIndex = false,
  jsonLd = null,
}) {
  const fullTitle = title ? `${title} — ZedExams` : 'ZedExams'
  const url = path ? `${SITE}${path}` : SITE
  const picture = sharePictureFor({ image, path })

  return (
    <Helmet>
      <title>{fullTitle}</title>
      {description && <meta name="description" content={description} />}
      <link rel="canonical" href={url} />

      <meta property="og:title" content={fullTitle} />
      {description && <meta property="og:description" content={description} />}
      <meta property="og:url" content={url} />
      <meta property="og:type" content={type} />
      <meta property="og:image" content={picture.url} />
      {picture.type && <meta property="og:image:type" content={picture.type} />}
      {picture.width && <meta property="og:image:width" content={String(picture.width)} />}
      {picture.height && <meta property="og:image:height" content={String(picture.height)} />}
      {picture.alt && <meta property="og:image:alt" content={picture.alt} />}

      <meta name="twitter:title" content={fullTitle} />
      {description && <meta name="twitter:description" content={description} />}
      <meta name="twitter:image" content={picture.url} />

      {noIndex && <meta name="robots" content="noindex" />}

      {jsonLd && (
        <script type="application/ld+json">
          {JSON.stringify(jsonLd)}
        </script>
      )}
    </Helmet>
  )
}
