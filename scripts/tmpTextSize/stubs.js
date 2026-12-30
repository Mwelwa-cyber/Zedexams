// Temporary: what each server-facing module becomes. Key = import name or file.
const later = "async () => { const e = new Error('not here'); e.code = 'functions/unavailable'; throw e }"
export const MODULES = {
  'virtual:pwa-register': 'export const registerSW = () => async () => {}',
  'firebase/app': 'const a = { name: "[DEFAULT]", options: {} }; export const initializeApp = () => a; export const getApp = () => a; export const getApps = () => [a]; export const deleteApp = async () => {}',
  'firebase/functions': `
const TODAY = () => ({ date: new Date().toISOString().slice(0, 10), grade: '7', ranked: true, alreadyPlayed: false, result: null, attempt: null, answers: {}, questions: [
  { id: 'a', text: 'Which of the following is the best way to keep drinking water safe at home when there is no electricity?', options: ['Boil it and cover it', 'Leave it in the sun', 'Add some sugar', 'Pour it in a bucket'], subject: 'Integrated Science', topic: 'Diseases' },
  { id: 'b', text: 'Work out 3/4 + 1/8', options: ['7/8', '4/12', '1', '5/8'], subject: 'Mathematics' },
  { id: 'c', text: 'Choose the correct word: She ___ to school every day.', options: ['go', 'goes', 'going', 'gone'], subject: 'English Language' },
  { id: 'd', text: 'What is the capital city of Zambia?', options: ['Ndola', 'Lusaka', 'Kitwe', 'Livingstone'], subject: 'Social Studies' },
  { id: 'e', text: 'Which tool is used to cut wood?', options: ['Saw', 'Spanner', 'Chisel', 'Ruler'], subject: 'Technology Studies' } ] })
export const getFunctions = () => ({})
export const httpsCallable = (f, name) => async (p) => {
  if (name === 'getTodaysQuiz') return { data: TODAY() }
  if (name === 'answerDailyQuizQuestion') return { data: { correct: true, correctIndex: 0, explanation: 'Boiling kills the germs, and a cover keeps new ones out.', finalised: false } }
  const e = new Error('not here'); e.code = 'functions/unavailable'; throw e }
export const connectFunctionsEmulator = () => {}`,
  'firebase/storage': `export const getStorage = () => ({}); export const ref = (s, p) => ({ fullPath: p }); const no = ${later}; export const getDownloadURL = no, getBlob = no, getBytes = no, getMetadata = no, deleteObject = no, uploadBytes = no, uploadString = no, listAll = no; export const uploadBytesResumable = () => ({ on() {} })`,
  'firebase/ai': 'export const getAI = () => ({}); export const getGenerativeModel = () => ({}); export class GoogleAIBackend {}',
  'firebase/app-check': "export class CustomProvider {} export class ReCaptchaEnterpriseProvider {} export const getToken = async () => ({ token: '' }); export const initializeAppCheck = () => ({})",
  'firebase/messaging': "export const getMessaging = () => null, isSupported = async () => false, onMessage = () => () => {}, getToken = async () => null, deleteToken = async () => true",
  'firebase/performance': 'export const getPerformance = () => null',
  'firebase/auth': `const no = ${later}; const me = { uid: 'u1', email: 'c@example.com', emailVerified: true, providerData: [{ providerId: 'password' }], metadata: {}, getIdToken: async () => 'x', getIdTokenResult: async () => ({ claims: {} }), reload: async () => {} }
export const AUTH = { currentUser: me, authStateReady: async () => {}, onAuthStateChanged: (f) => { f(me); return () => {} }, onIdTokenChanged: (f) => { f(me); return () => {} } }
export const getAuth = () => AUTH; export const onAuthStateChanged = (a, f) => { setTimeout(() => f(me)); return () => {} }; export const onIdTokenChanged = onAuthStateChanged
export class GoogleAuthProvider { setCustomParameters() {} static credential() {} } export class EmailAuthProvider { static credential() {} }
export const browserLocalPersistence = {}, indexedDBLocalPersistence = {}, inMemoryPersistence = {}, browserSessionPersistence = {}; export const multiFactor = () => ({ enrolledFactors: [] })
export const setPersistence = async () => {}, signOut = async () => {}, fetchSignInMethodsForEmail = async () => ['password']
export const applyActionCode = no, checkActionCode = no, confirmPasswordReset = no, createUserWithEmailAndPassword = no, reauthenticateWithCredential = no, reauthenticateWithPopup = no, sendEmailVerification = no, sendPasswordResetEmail = no, signInWithCredential = no, signInWithEmailAndPassword = no, signInWithPopup = no, updatePassword = no, updateProfile = no, verifyPasswordResetCode = no, getMultiFactorResolver = no, linkWithCredential = no
export class TotpMultiFactorGenerator {} export class PhoneAuthProvider {} export class PhoneMultiFactorGenerator {} export class RecaptchaVerifier {}`,
}
export const FILES = {
  '/src/firebase/config.js': `import { AUTH } from 'firebase/auth'
const app = { name: '[DEFAULT]', options: {} }
export default app
export const auth = AUTH, db = {}, storage = {}, googleProvider = {}, messaging = Promise.resolve(null), perf = null
export const authPersistenceReady = Promise.resolve(), applyAuthPersistence = async () => {}
const yes = async () => true, blank = async () => ''
export const assertAuthAttested = yes, ensureAuthAttestation = yes, warmAuthAttestation = () => {}, whenAppCheckReady = yes, getAppCheckToken = blank, getAppCheckClientState = () => ({}), initAppCheck = () => {}, scheduleAppCheckInit = () => {}, ensureWriteAttestation = yes, assertWriteAttested = yes, ensureStorageWriteAttestation = yes, assertStorageWriteAttested = yes, AUTH_ATTESTATION_BLOCKED_MESSAGE = '', AUTH_ATTESTATION_PATIENCE_MS = 1`,
  '/src/contexts/AuthContext.jsx': `
export { hasAuthSessionHint } from '../firebase/authSessionHint'
import { markAuthReady } from '../utils/authReadyGate'
markAuthReady()
export const SESSION_EXPIRED_KEY = 'x'
const no = async () => null
const ends = new Date(Date.now() + 200 * 864e5)
const userProfile = { id: 'u1', uid: 'u1', role: 'learner', displayName: 'Christabel Mwansa', grade: '7', email: 'c@example.com', emailVerified: true, status: 'active', premium: true, isPremium: true, paymentStatus: 'active', subscriptionStatus: 'active', subscriptionPlan: 'monthly', plan: 'premium', subscriptionExpiry: ends, subscriptionEndsAt: ends, premiumUntil: ends, guardian: { consentStatus: 'granted', contact: 'mum@example.com', name: 'Mrs Mwansa' }, currentStreak: 6, createdAt: new Date(Date.now() - 60 * 864e5), learnerSettings: {} }
const currentUser = { uid: 'u1', email: 'c@example.com', emailVerified: true, displayName: 'Christabel Mwansa', providerData: [{ providerId: 'password' }], metadata: {}, getIdToken: async () => 'x', getIdTokenResult: async () => ({ claims: {} }), reload: no }
const it = { currentUser, userProfile, loading: false, authSettled: true, authReady: true, profileIssue: null, accountBlocked: null, setAccountBlocked() {}, emailVerified: true, needsEmailVerification: false,
  refreshEmailVerification: no, resendVerificationEmail: no, login: no, loginWithGoogle: no, finishGoogleSignUp: no, register: no, logout: no, resetPassword: no, fetchUserProfile: async () => userProfile, ensureUserProfile: async () => userProfile, refreshProfile: no, retrySession: no, updateProfileFields: no, updateLearnerGrade: no,
  isLearner: true, isTeacher: false, isAdmin: false, isAdminOnly: false, isSuperAdmin: false, isPremium: true, isPaidTeacher: false, canAccessFullContent: true, canAccessLearnerPortal: true, permissions: {}, userStatus: 'active', isSuspended: false, mfaEnrolled: false, mfaUnknown: false }
export const useAuth = () => it
export const AuthProvider = ({ children }) => children
export default null`,
}
