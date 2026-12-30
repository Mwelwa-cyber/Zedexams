/**
 * What Puff says in the welcome, the profile and the look around, and round
 * the parts. Each is recorded (voices/welcome.js): change a word here and that
 * line goes back to the device's own voice until it is recorded again.
 */
export const LINES = {
  hello: 'Hello, and welcome to ZedExams. I’m Puff. Let’s set up your profile, so that your papers fill in your details for you.',
  name: 'First, your name. This is how it will print on your papers. Check it, then press Next.',
  nameEmpty: 'Please type your name, so that your papers can carry it.',
  school: 'Now your school. Type its name, and choose the level.',
  schoolEmpty: 'I still need your school’s name and its level. Then we can go on.',
  teach: 'What do you teach? Press Add teaching assignment.',
  form: 'Choose the curriculum first. Then choose your grade and your subject. The rest you can leave as it is.',
  added: 'That one is saved. Add another if you teach more, or press Next.',
  teachEmpty: 'Please add at least one class, so that your lesson plans know who they are for.',
  term: 'The school calendar works out the term and the week for you. There is nothing to type here.',
  review: 'Choose the class you want to see first. Check your details, and then press Save.',
  plan: 'Your profile is ready. Here is a new lesson plan. Your name, school, class and subject are already filled in.',
  planEce: 'Your profile is ready. Here is a new lesson plan. Your name and school are already filled in. Choose the class and the subject here.',
  topic: 'You choose the topic, and ZedExams writes the plan. Always read it through before you teach.',
  planning: 'This is Home. Your schemes of work, weekly forecasts, lesson plans and records of work are here, under Planning.',
  tests: 'Tests, mark schedules and school-based assessment are under Assessment.',
  bar: 'Your class register, your library and the school calendar are always here.',
  finish: 'That is everything you need to begin. Would you like to make your first lesson plan now?',
  make: 'Good. Choose your topic next. I’ll stay quiet while you work.',
  quiet: 'No problem. I’ll stay quiet in this corner. Press me whenever you want help.',
  help: 'I’m here. What would you like?',
  off: 'All right, I’m off. You can bring me back here, in Settings.',
  on: 'I’m back. Press me whenever you want help.',
  pick: 'Which part would you like? Press one, and I will open it and explain it there.',
  places: 'What are you looking for? Press its name, and I will put a light on it.',
  asks: 'What would you like to know?',
  more: 'That is how it works. What would you like now?',
}

/** New lines, only written until they are recorded: Puff shows them and does not speak. */
export const WRITTEN = {
  known: 'You know this part already. What would you like to do here?',
  offer: 'Want me to show you how?',
}

const TITLES = /^(mr|mrs|ms|miss|dr|sir|madam|tr|teacher|rev|fr|sr|bro)\.?$/i
/** "Mrs Grace Phiri" → "Grace". */
export const firstNameOf = (name) => (typeof name === 'string' ? name.trim().split(/\s+/).find((w) => !TITLES.test(w)) ?? '' : '')

/** Everything after "welcome to ZedExams" is the same for everyone, so the name is only written. */
export const withName = (words, firstName) => (firstName && words === LINES.hello ? words.replace('welcome to ZedExams', `welcome to ZedExams, ${firstName}`) : words)
