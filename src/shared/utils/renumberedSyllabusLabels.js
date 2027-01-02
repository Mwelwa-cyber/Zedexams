/**
 * Topic and sub-topic labels whose numbers changed in curriculum-data-2013.json.
 *
 * Grade 10 and 11 Mathematics (2013) was first stored with the numbers of a
 * draft syllabus and was later corrected to the printed book. A label is how
 * saved work names its topic, so work saved under an old label has to be led to
 * the new one, and the lesson memory key has to stay what it was.
 *
 * Pure. Tests: renumberedSyllabusLabels.test.js, which also checks that every
 * new label is one the syllabus data really has.
 */

/** [as first stored, as printed and stored now] */
export const RENUMBERED_LABELS = [
  ['10.2 SETS', '10.1 SETS'],
  ['10.2.1 Set Operations', '10.1.1 Set Operations'],
  ['10.3 INDEX NOTATION', '10.2 INDEX NOTATION'],
  ['10.3.1 Indices', '10.2.1 Indices'],
  ['10.4 ALGEBRA', '10.3 ALGEBRA'],
  ['10.5 MATRICES', '10.4 MATRICES'],
  ['10.5.1 Transpose of a matrix 10.5.2 Multiplication of matrices 10.5.3 Inverse of a matrix', '10.4.1 Transpose of a matrix 10.4.2 Multiplication of matrices 10.4.3 Inverse of a matrix'],
  ['10.6 SIMILARITY AND CONGRUENCY', '10.5 SIMILARITY AND CONGRUENCY'],
  ['10.6.1 Application of Ratio and Proportion 10.6.2 Areas and Volumes of Similar figures', '10.5.1 Application of Ratio and Proportion 10.5.2 Areas and Volumes of Similar figures'],
  ['10.7 TRAVEL GRAPHS', '10.6 TRAVEL GRAPHS'],
  ['10.7.1 Distance time graphs 10.7.2 Velocity Time graphs', '10.6.1 Distance time graphs 10.6.2 Velocity Time graphs'],
  ['10.4.4 Bearings and Scale Drawing', '10.8.1 Bearings and Scale Drawing'],
  ['11.5.2 Symmetry of solids', '10.9.1 Symmetry of solids'],
  ['10.10.1 Functions on a Calculator 10.10.2 Basic components of a computer 10.2.2 Algorithms 10.2.3 Methods of implementing an algorithm', '10.10.1 Functions on a Calculator 10.10.2 Basic components of a computer 10.10.3 Algorithms 10.10.4 Methods of implementing an algorithm'],
  ['11.11.5 Relative and absolute error', '11.1.1 Relative and absolute error'],
  ['11.6.1 Length of a straight line between two points 11.6.2 The mid point 11.6.3 Gradient 11.6.4 Equation of a straight line', '11.3.1 Length of a straight line between two points 11.3.2 The mid point 11.3.3 Gradient 11.3.4 Equation of a straight line'],
  ['11.6.5 Parallel and perpendicular lines', '11.3.5 Parallel and perpendicular lines'],
  ['11.14.9 Inverse functions 11.4.3 Composite functions 11.14.11 Application', '11.4.1 Inverse functions 11.4.2 Composite functions 11.4.3 Application'],
  ['11.6.2 Introduction to Quadratic equations 11.6.2 Solutions of quadratic', '11.6.1 Introduction to Quadratic equations 11.6.2 Solutions of quadratic'],
  ['11.7.3 Properties of a circle 11.7.2 Angle properties', '11.8.1 Properties of a circle 11.8.2 Angle properties'],
  ['11.10.1 Introduction to Trigonometry 11.10.1 Trigonometric ratios 11.10.4 Sine and Cosine rules 11.10.5 Area of a triangle', '11.10.1 Introduction to Trigonometry 11.10.2 Trigonometric ratios 11.10.3 Sine and Cosine rules 11.10.4 Area of a triangle'],
  ['11.12.1 Area 11.8.2 Volume', '11.12.1 Area 11.12.2 Volume'],
  ['11.12.3 Laws of probability 11.12.4 Tree Diagrams and grid', '11.13.1 Laws of probability 11.13.2 Tree Diagrams and grid'],
  ['11.14.2 Cumulative frequency tables 11.14.3 Measures of dispersion', '11.14.1 Cumulative frequency tables 11.14.2 Measures of dispersion'],
]

const TO_CURRENT = new Map(RENUMBERED_LABELS)
const TO_ORIGINAL = new Map(RENUMBERED_LABELS.map(([before, now]) => [now, before]))

/** The label the syllabus uses today for one that saved work may still hold. */
export function currentSyllabusLabel(label) {
  return TO_CURRENT.get(label) ?? label
}

/** The label a topic was first stored under. Keys are built from it. */
export function originalSyllabusLabel(label) {
  return TO_ORIGINAL.get(label) ?? label
}
