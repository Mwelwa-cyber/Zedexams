/**
 * /blog/:slug — single blog post page (audit C5).
 *
 * Renders the markdown HTML produced at build time by blogPosts.js
 * (via marked). Its links are plain <a> tags, so one click handler on the
 * body opens the same-site ones inside the app instead of loading it again.
 *
 * SEO:
 *   - SeoHelmet feeds title + description + canonical.
 *   - JSON-LD `Article` block carries author, datePublished, headline.
 *   - 404 → friendly "post not found" panel with a link back to /blog.
 */

import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { getPostBySlug } from '../services/blogPosts'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Button from '../../../shared/components/Button'
import PublicFooter from '../../../shared/components/PublicFooter'
import PublicHeader from '../../../shared/components/PublicHeader'

// Posts that were taken down. Their old addresses were shared, so they send
// the reader to the blog index instead of a "Post not found" page.
// Grade 9 English (2026-12): ECZ no longer sets a Grade 9 examination.
const RETIRED_SLUGS = new Set(['top-mistakes-grade-9-english'])

function fmtDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
}

/** Where a click on the post's text should go inside the app, or null to leave it to the browser. */
function inAppTarget(event) {
  if (event.defaultPrevented || event.button !== 0) return null
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const link = event.target.closest('a[href]')
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return null
  if (link.origin !== window.location.origin) return null
  if (link.hash && link.pathname === window.location.pathname) return null
  if (/\.[a-z0-9]+$/i.test(link.pathname)) return null
  return link.pathname + link.search + link.hash
}

function NextStep({ tags }) {
  const step = tags.includes('teachers')
    ? { to: '/teachers', title: 'Teaching this week?', button: 'Make a lesson plan free' }
    : { to: '/papers', title: 'Ready to practise?', button: 'Try a Grade 7 past paper free' }
  return (
    <aside className="mt-10 rounded-2xl border theme-border theme-card p-5 text-center">
      <p className="font-display text-lg font-black theme-text">{step.title}</p>
      <Button as={Link} to={step.to} variant="primary" className="mt-3 min-h-[48px]">{step.button}</Button>
    </aside>
  )
}

function NotFound() {
  return (
    <div className="min-h-screen theme-bg flex flex-col">
      <SeoHelmet title="Page not found" noIndex />
      <PublicHeader />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-16 text-center">
        <h1 className="theme-text font-display font-black text-2xl">We can’t find this post</h1>
        <p className="theme-text-muted text-sm mt-2 max-w-sm">
          It may have been moved or taken down.
        </p>
        <Button as={Link} to="/blog" variant="primary" className="mt-6 min-h-[48px]">See all posts</Button>
      </main>
      <PublicFooter />
    </div>
  )
}

export default function BlogPost() {
  const { slug } = useParams()
  const navigate = useNavigate()
  if (RETIRED_SLUGS.has(slug)) return <Navigate to="/blog" replace />
  const post = getPostBySlug(slug)
  if (!post) return <NotFound />

  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.description || undefined,
    datePublished: post.publishedAt || undefined,
    dateModified: post.updatedAt || undefined,
    author: {
      '@type': 'Organization',
      name: post.author || 'ZedExams',
    },
    publisher: {
      '@type': 'Organization',
      name: 'ZedExams',
      logo: {
        '@type': 'ImageObject',
        url: 'https://zedexams.com/zedexams-logo.png?v=5',
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `https://zedexams.com/blog/${post.slug}`,
    },
    inLanguage: 'en-ZM',
    keywords: post.tags.join(', '),
  }

  return (
    <div className="min-h-screen theme-bg">
      <SeoHelmet
        title={post.title}
        description={post.description || undefined}
        path={`/blog/${post.slug}`}
        type="article"
        image={post.image ? `https://zedexams.com${post.image}` : undefined}
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(articleJsonLd)}</script>
      </Helmet>

      <PublicHeader />

      <main>
      <article className="max-w-2xl mx-auto px-4 py-8">
        <p className="theme-text-muted text-[11px] uppercase tracking-widest font-bold">
          {fmtDate(post.publishedAt)}
          {post.updatedAt ? ` · updated ${fmtDate(post.updatedAt)}` : ''}
          {post.readingMinutes ? ` · ${post.readingMinutes} min read` : ''}
        </p>
        <h1 className="theme-text font-display font-black text-3xl sm:text-4xl mt-2 leading-tight">
          {post.title}
        </h1>
        {post.description && (
          <p className="theme-text-muted text-base mt-3 leading-relaxed">{post.description}</p>
        )}
        {post.tags.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {post.tags.map((t) => (
              <span key={t} className="text-[10px] font-bold theme-bg-subtle theme-text-muted px-2 py-0.5 rounded-full">
                {t}
              </span>
            ))}
          </div>
        )}

        {post.image && (
          <img
            src={post.image}
            alt={post.imageAlt}
            className="mt-6 w-full aspect-video object-cover rounded-2xl"
            width="1600"
            height="900"
          />
        )}

        <div
          // The two extras: a gap between paragraphs, and tables that fit a 320px phone.
          className="blog-prose mt-8 theme-text [&_p+p]:!mt-4 max-[359px]:[&_td]:!px-1.5 max-[359px]:[&_th]:!px-1.5"
          onClick={(event) => {
            const to = inAppTarget(event)
            if (!to) return
            event.preventDefault()
            navigate(to)
          }}
          // Posts are author-written and built into the bundle: no user
          // content reaches this.
          dangerouslySetInnerHTML={{ __html: post.html }}
        />

        <NextStep tags={post.tags} />
        <p className="mt-6 text-center text-sm">
          <Link to="/blog" className="theme-accent-text inline-flex min-h-[44px] items-center font-bold underline">See all posts</Link>
        </p>
      </article>
      </main>
      <PublicFooter />
    </div>
  )
}
