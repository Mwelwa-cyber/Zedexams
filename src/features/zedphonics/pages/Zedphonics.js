// One lazy chunk for all of Zedphonics, named after this file so the service
// worker can leave it out of every visitor's first download
// (scripts/lib/swPrecacheIgnores.mjs).
export { default as ZedphonicsHomePage } from './ZedphonicsHomePage'
export { default as ZedphonicsAlphabetPage } from './ZedphonicsAlphabetPage'
export { default as ZedphonicsLessonPage } from './ZedphonicsLessonPage'
