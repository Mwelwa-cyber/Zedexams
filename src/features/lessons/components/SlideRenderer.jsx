import { SLIDE_TYPE_MAP } from '../lib/lessonConstants'
import './slide.css'

function LessonIllustration({ slide }) {
  return (
    <div className="ls-art relative flex h-full min-h-[220px] items-center justify-center overflow-hidden rounded-2xl p-6">
      <div className="ls-chip rounded-full px-4 py-2 text-center text-sm font-black">
        {slide.imageAlt || 'No picture yet'}
      </div>
    </div>
  )
}

function SlideShell({ children, lesson, slide, compact }) {
  return (
    <article
      data-slide-theme={lesson?.theme || 'fresh'}
      className={`ls-slide relative overflow-hidden rounded-3xl shadow-sm ${
        compact ? 'min-h-[280px] p-5' : 'min-h-[520px] p-6 sm:p-8 lg:p-10'
      }`}
    >
      <div className="ls-quiet absolute right-6 top-2 text-xs font-bold">
        {SLIDE_TYPE_MAP[slide.type]?.label || ''}
      </div>
      <div className="relative z-10 h-full">{children}</div>
    </article>
  )
}

function MetaLine({ lesson }) {
  return (
    <div className="flex flex-wrap gap-2">
      {lesson?.grade && <span className="ls-chip rounded-full px-3 py-1 text-xs font-black">Grade {lesson.grade}</span>}
      {lesson?.subject && <span className="ls-chip rounded-full px-3 py-1 text-xs font-black">{lesson.subject}</span>}
      {lesson?.topic && <span className="ls-chip rounded-full px-3 py-1 text-xs font-black">{lesson.topic}</span>}
    </div>
  )
}

function BulletList({ bullets = [] }) {
  return (
    <ul className="space-y-3">
      {bullets.filter(Boolean).map((bullet, index) => (
        <li key={`${bullet}-${index}`} className="ls-body flex gap-3">
          <span className="mt-1 flex h-7 w-7 flex-shrink-0 items-center justify-center ls-solid rounded-full text-xs font-black">
            {index + 1}
          </span>
          <span className="text-base font-bold leading-relaxed sm:text-lg">{bullet}</span>
        </li>
      ))}
    </ul>
  )
}

export default function SlideRenderer({ lesson, slide, index = 0, total = 1, showAnswer = false, compact = false }) {
  const safeSlide = slide || { type: 'text', title: 'No slide selected', body: 'Add a slide to preview it.' }

  if (safeSlide.type === 'title') {
    return (
      <SlideShell lesson={lesson} slide={safeSlide} compact={compact}>
        <div className="flex min-h-[240px] flex-col justify-center gap-6">
          <MetaLine lesson={lesson} />
          <div>
            <p className="ls-accent mb-3 text-sm font-black uppercase">{safeSlide.subtitle || lesson?.topic || 'Lesson'}</p>
            <h1 className="ls-ink max-w-3xl text-4xl font-black leading-tight sm:text-5xl">
              {safeSlide.title || lesson?.title || 'Untitled Lesson'}
            </h1>
            {safeSlide.body && <p className="ls-quiet mt-5 max-w-2xl text-lg font-bold leading-relaxed">{safeSlide.body}</p>}
          </div>
          <div className="ls-quiet flex items-center gap-3 text-sm font-black">
            <span className="ls-solid h-2 w-16 rounded-full" />
            Slide {index + 1} of {total}
          </div>
        </div>
      </SlideShell>
    )
  }

  if (safeSlide.type === 'bullets') {
    return (
      <SlideShell lesson={lesson} slide={safeSlide} compact={compact}>
        <div className="grid h-full gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
          <div>
            <p className="ls-accent mb-3 text-sm font-black uppercase">Key points</p>
            <h2 className="ls-ink text-3xl font-black leading-tight sm:text-4xl">{safeSlide.title || 'Important Points'}</h2>
            {safeSlide.body && <p className="ls-quiet mt-4 text-base font-bold leading-relaxed">{safeSlide.body}</p>}
          </div>
          <div className="ls-panel rounded-2xl p-5 shadow-sm">
            <BulletList bullets={safeSlide.bullets} />
          </div>
        </div>
      </SlideShell>
    )
  }

  if (safeSlide.type === 'imageText') {
    return (
      <SlideShell lesson={lesson} slide={safeSlide} compact={compact}>
        <div className="grid h-full gap-6 lg:grid-cols-[1fr_1fr] lg:items-center">
          <div className="min-h-[240px]">
            {safeSlide.imageUrl ? (
              // Keyed by address: onError hides this element, and the next
              // picture must not reuse a hidden one.
              <img
                key={safeSlide.imageUrl}
                src={safeSlide.imageUrl}
                alt={safeSlide.imageAlt || safeSlide.title || 'Lesson image'}
                onError={event => { event.currentTarget.style.display = 'none' }}
                className="h-full max-h-[360px] w-full rounded-2xl object-cover shadow-sm"
              />
            ) : (
              <LessonIllustration slide={safeSlide} />
            )}
          </div>
          <div>
            <p className="ls-accent mb-3 text-sm font-black uppercase">Look closely</p>
            <h2 className="ls-ink text-3xl font-black leading-tight sm:text-4xl">{safeSlide.title || 'Lesson Visual'}</h2>
            <p className="ls-body mt-4 text-lg font-bold leading-relaxed">{safeSlide.body || 'Add a short explanation for this visual.'}</p>
          </div>
        </div>
      </SlideShell>
    )
  }

  if (safeSlide.type === 'example') {
    return (
      <SlideShell lesson={lesson} slide={safeSlide} compact={compact}>
        <div className="mx-auto flex max-w-3xl flex-col justify-center gap-6">
          <div>
            <p className="ls-accent mb-3 text-sm font-black uppercase">Worked example</p>
            <h2 className="ls-ink text-3xl font-black leading-tight sm:text-4xl">{safeSlide.title || 'Example'}</h2>
            {safeSlide.body && <p className="ls-quiet mt-4 text-lg font-bold leading-relaxed">{safeSlide.body}</p>}
          </div>
          <div className="ls-example rounded-2xl p-5">
            <p className="ls-example-label text-base font-black">Example</p>
            <p className="ls-ink mt-2 text-lg font-bold leading-relaxed">{safeSlide.example || 'Add the example here.'}</p>
          </div>
          {safeSlide.explanation && <p className="ls-good rounded-2xl p-4 text-base font-bold leading-relaxed">{safeSlide.explanation}</p>}
        </div>
      </SlideShell>
    )
  }

  if (safeSlide.type === 'question') {
    return (
      <SlideShell lesson={lesson} slide={safeSlide} compact={compact}>
        <div className="mx-auto flex max-w-3xl flex-col justify-center gap-6">
          <div>
            <p className="ls-accent mb-3 text-sm font-black uppercase">Activity</p>
            <h2 className="ls-ink text-3xl font-black leading-tight sm:text-4xl">{safeSlide.title || 'Try It'}</h2>
          </div>
          <div className="ls-panel rounded-2xl p-6 shadow-sm">
            <p className="ls-ink text-xl font-black leading-relaxed">{safeSlide.prompt || safeSlide.body || 'Add a learner activity.'}</p>
          </div>
          {showAnswer && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="ls-good rounded-2xl p-4">
                <p className="text-xs font-black uppercase">Answer</p>
                <p className="mt-2 text-sm font-bold leading-relaxed">{safeSlide.answer || 'No answer added yet.'}</p>
              </div>
              <div className="ls-note rounded-2xl p-4">
                <p className="text-xs font-black uppercase">Explanation</p>
                <p className="mt-2 text-sm font-bold leading-relaxed">{safeSlide.explanation || 'No explanation added yet.'}</p>
              </div>
            </div>
          )}
        </div>
      </SlideShell>
    )
  }

  if (safeSlide.type === 'summary') {
    return (
      <SlideShell lesson={lesson} slide={safeSlide} compact={compact}>
        <div className="grid h-full gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
          <div>
            <p className="ls-accent mb-3 text-sm font-black uppercase">Recap</p>
            <h2 className="ls-ink text-3xl font-black leading-tight sm:text-4xl">{safeSlide.title || 'Summary'}</h2>
            {safeSlide.body && <p className="ls-quiet mt-4 text-lg font-bold leading-relaxed">{safeSlide.body}</p>}
          </div>
          <div className="ls-panel rounded-2xl p-5 shadow-sm">
            <BulletList bullets={safeSlide.bullets} />
          </div>
        </div>
      </SlideShell>
    )
  }

  if (safeSlide.type === 'end') {
    return (
      <SlideShell lesson={lesson} slide={safeSlide} compact={compact}>
        <div className="flex min-h-[280px] flex-col items-center justify-center text-center">
          <div className="ls-solid mb-5 flex h-16 w-16 items-center justify-center rounded-2xl text-3xl font-black">✓</div>
          <p className="ls-accent mb-3 text-sm font-black uppercase">End of lesson</p>
          <h2 className="ls-ink text-4xl font-black leading-tight sm:text-5xl">{safeSlide.title || 'Lesson Complete'}</h2>
          {safeSlide.subtitle && <p className="ls-body mt-3 text-xl font-black">{safeSlide.subtitle}</p>}
          {safeSlide.body && <p className="ls-quiet mt-4 max-w-2xl text-lg font-bold leading-relaxed">{safeSlide.body}</p>}
        </div>
      </SlideShell>
    )
  }

  return (
    <SlideShell lesson={lesson} slide={safeSlide} compact={compact}>
      <div className="mx-auto flex max-w-3xl flex-col justify-center">
        <p className="ls-accent mb-3 text-sm font-black uppercase">Lesson note</p>
        <h2 className="ls-ink text-3xl font-black leading-tight sm:text-4xl">{safeSlide.title || 'Key Idea'}</h2>
        <p className="ls-body mt-5 text-xl font-bold leading-relaxed">{safeSlide.body || 'Add lesson text here.'}</p>
      </div>
    </SlideShell>
  )
}
