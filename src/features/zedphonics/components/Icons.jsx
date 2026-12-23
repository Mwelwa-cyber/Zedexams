/** The few line icons Zedphonics uses, drawn as in the mockup. */
const Line = ({ size = 24, width = 2.6, children }) => (
  <svg
    width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
  >
    {children}
  </svg>
)

export const CloseIcon = (p) => <Line size={22} width={2.8} {...p}><path d="M6 6l12 12M18 6 6 18" /></Line>
export const NextIcon = (p) => <Line size={22} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Line>
export const BackIcon = (p) => <Line size={22} {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></Line>
export const DownIcon = (p) => <Line size={20} width={2} {...p}><path d="m6 9 6 6 6-6" /></Line>
export const TickIcon = (p) => <Line size={22} width={3.4} {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Line>
export const LockIcon = (p) => <Line size={16} {...p}><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></Line>
export const PictureIcon = (p) => <Line size={44} width={2.2} {...p}><path d="M3.5 5h17v14h-17zM4 16.5l5-5.5 4 4 2.5-2.5 4.5 4.5" /><path d="M15.5 9.2h.01" strokeWidth="3.4" /></Line>
export const BookIcon = (p) => <Line size={44} width={2.4} {...p}><path d="M12 6.5c-2-1.7-5-2-8.5-1.7v13c3.5-.3 6.5 0 8.5 1.7 2-1.7 5-2 8.5-1.7v-13C17 4.5 14 4.8 12 6.5zM12 6.5v13" /></Line>
export const DownloadIcon = (p) => <Line size={18} width={2} {...p}><path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14" /></Line>
export const PrintIcon = (p) => <Line size={18} width={2} {...p}><path d="M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z" /></Line>
export const PlusIcon = (p) => <Line size={18} width={2} {...p}><path d="M12 5v14M5 12h14" /></Line>
export const PeopleIcon = (p) => <Line size={24} width={2} {...p}><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M15.5 5.4a3.3 3.3 0 0 1 0 6.2M18 14.6c2 .8 3.2 2.6 3.5 5.4" /></Line>
export const AgainIcon = (p) => <Line size={16} width={2.8} {...p}><path d="M20 12a8 8 0 1 1-2.5-5.8M20 3v4.5h-4.5" /></Line>
export const StarIcon = ({ size = 30, empty = false }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="m12 2.6 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.2 1.2-6.5L2.5 9.5l6.6-.9z" fill={empty ? '#eef1ff' : '#ffc542'} stroke={empty ? '#b9c0ec' : '#2b2d51'} strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
)
export const PlayIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z" /></svg>
export const SpeakerIcon = (p) => (
  <Line width={2.2} {...p}>
    <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor" />
    <path className="zph-wave" d="M15.5 9a4 4 0 0 1 0 6" /><path className="zph-wave" d="M18.3 6.5a8 8 0 0 1 0 11" />
  </Line>
)
