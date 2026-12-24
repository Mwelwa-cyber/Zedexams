/** Two names a teacher would read as the same one. */
export const sameText = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()
