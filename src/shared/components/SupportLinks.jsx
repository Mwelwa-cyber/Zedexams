import Button from './Button'

/** "Email us" and "WhatsApp us", side by side: the way to a person from any screen. */
export default function SupportLinks({ className = '' }) {
  return (
    <div className={`grid grid-cols-2 gap-2 ${className}`}>
      <Button as="a" variant="secondary" href="mailto:support@zedexams.com" className="min-h-[48px] !px-2">
        Email us
      </Button>
      <Button
        as="a"
        variant="secondary"
        href="https://wa.me/260977740465"
        target="_blank"
        rel="noopener noreferrer"
        className="min-h-[48px] !px-2"
      >
        WhatsApp us
      </Button>
    </div>
  )
}
