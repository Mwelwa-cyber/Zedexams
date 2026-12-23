/**
 * questionReasons — one short "why" for the Grade 7 quiz and punctuation
 * questions, shown with the right answer after a miss.
 *
 * Bundled here and not on the game documents, because a change to a game
 * document reaches learners only when an admin presses update. Each reason
 * names the answer it explains, and is shown only while the question still has
 * that answer, so an edited question simply shows no reason.
 *
 * Tested by questionReasons.test.js.
 */

/** game id → [question, its right answer, why]. */
const QUIZ_REASONS = {
  math_ratio_percent_g7: [
    ['Simplify the ratio 12 : 18', '2 : 3', 'Divide both numbers by 6. 12 ÷ 6 = 2 and 18 ÷ 6 = 3.'],
    ['Share K200 between Mutale and Bwalya in the ratio 3 : 2. Mutale gets…', 'K120', 'There are 3 + 2 = 5 parts. One part is K200 ÷ 5 = K40, so 3 parts are K120.'],
    ['What is 15% of 300?', '45', '1% of 300 is 3, so 15% is 15 × 3 = 45.'],
    ['Express 3/5 as a percentage.', '60%', 'Multiply by 100: 3 ÷ 5 × 100 = 60.'],
    ['The ratio of boys to girls is 4 : 5. If there are 20 boys, how many girls?', '25', '4 parts are 20 boys, so 1 part is 5. The girls are 5 parts: 5 × 5 = 25.'],
    ['A shirt costs K80. The price rises by 25%. The new price is…', 'K100', '25% of K80 is K20. Add it on: K80 + K20 = K100.'],
    ['A bus travels 240 km in 3 hours. Its average speed is…', '80 km/h', 'Speed = distance ÷ time. 240 ÷ 3 = 80.'],
    ['Which fraction is equal to 0.375?', '3/8', '0.375 = 375/1000. Divide the top and bottom by 125 to get 3/8.'],
    ['What is the LCM of 8 and 12?', '24', '24 is the smallest number that both 8 and 12 divide into exactly.'],
    ['What is the HCF of 18 and 24?', '6', '6 is the biggest number that divides exactly into both 18 and 24.'],
  ],
  math_integers_g7: [
    ['(−5) + 3 = ?', '−2', 'Start at −5 and go up 3: −4, −3, −2.'],
    ['(−4) × (−6) = ?', '24', 'A negative times a negative is positive. 4 × 6 = 24.'],
    ['7 + (−9) = ?', '−2', 'Adding −9 is the same as taking away 9. 7 − 9 = −2.'],
    ['(−12) ÷ 4 = ?', '−3', 'A negative divided by a positive is negative. 12 ÷ 4 = 3, so the answer is −3.'],
    ['Which is smallest?', '−7', 'On a number line, −7 is the furthest to the left.'],
    ['|−8| = ?', '8', '|−8| means how far −8 is from 0. That is 8.'],
    ['(−3) × 5 = ?', '−15', 'A negative times a positive is negative. 3 × 5 = 15, so the answer is −15.'],
    ['6 − 10 = ?', '−4', 'Start at 6 and go down 10. You pass 0 and stop at −4.'],
  ],
  english_grammar_g7: [
    ['What is the plural of “crisis”?', 'crises', 'Words that end in -is change to -es: crisis, crises.'],
    ['If I ___ enough money, I would buy a bicycle.', 'had', '“Would” in the second part needs the past tense after “if”: If I had…'],
    ['Which word is the adverb? “She sang beautifully at the assembly.”', 'beautifully', 'An adverb tells you how something is done. She sang how? Beautifully.'],
    ['“The letter was written by Chanda.” This sentence is in the…', 'passive voice', 'The letter did not do anything. Something was done to it, by Chanda.'],
    ['What does “reluctant” mean?', 'unwilling', 'A reluctant person does not really want to do something.'],
    ['Which word is spelled correctly?', 'necessary', 'Necessary has one c and two s’s.'],
    ['Choose a synonym for “enormous”.', 'huge', 'A synonym means the same. Enormous and huge both mean very big.'],
    ['The prefix “pre-” means…', 'before', 'A preschool is a school you go to before primary school.'],
    ['Which sentence is correct?', 'Neither of the boys was late.', '“Neither” means not one and not the other, so it takes “was”, not “were”.'],
    ['What is the opposite of “scarce”?', 'plentiful', 'Scarce means there is very little. Plentiful means there is a lot.'],
  ],
  science_body_systems_g7: [
    ['Which organ pumps blood around the body?', 'The heart', 'The heart is a muscle. Each beat pushes blood around the body.'],
    ['Which gas do plants take in for photosynthesis?', 'Carbon dioxide', 'Plants use carbon dioxide, water and sunlight to make food. They give out oxygen.'],
    ['The main job of the kidneys is to…', 'remove waste from the blood', 'The kidneys clean the blood and make urine.'],
    ['Which blood cells fight infection?', 'White blood cells', 'White blood cells attack germs. Red blood cells carry oxygen.'],
    ['HIV attacks which system of the body?', 'The immune system', 'The immune system fights disease. HIV makes it weak.'],
    ['Which of these is a renewable source of energy?', 'Solar', 'Energy from the sun does not run out. Coal, diesel and petrol do.'],
    ['Pure water boils at sea level at…', '100 °C', 'Water freezes at 0 °C and boils at 100 °C.'],
    ['Animals that eat only plants are called…', 'herbivores', 'Carnivores eat meat. Omnivores eat both plants and meat.'],
    ['Which mineral is needed for strong bones and teeth?', 'Calcium', 'Bones and teeth are made mostly of calcium. Milk and kapenta have a lot of it.'],
    ['Which part of the plant takes in water from the soil?', 'The roots', 'The roots grow in the soil and take in water. The stem carries it up.'],
  ],
  social_zambia_civics_g7: [
    ['Zambia became independent on…', '24 October 1964', 'We celebrate Independence Day on 24 October every year.'],
    ['How many provinces does Zambia have today?', '10', 'Muchinga became the tenth province in 2011.'],
    ['The provincial capital of Muchinga is…', 'Chinsali', 'Kasama is the capital of Northern Province. Muchinga’s capital is Chinsali.'],
    ['The provincial capital of Southern Province is…', 'Choma', 'The capital used to be Livingstone. It moved to Choma.'],
    ['Which of these does NOT border Zambia?', 'Kenya', 'Tanzania lies between Zambia and Kenya.'],
    ['Which lake is shared by Zambia, DR Congo, Tanzania and Burundi?', 'Lake Tanganyika', 'Lake Tanganyika is in the far north of Zambia. It touches all four countries.'],
    ['The National Assembly of Zambia is the body that…', 'makes laws', 'Members of Parliament meet in the National Assembly to make laws. Courts judge cases.'],
    ['Zambia’s biggest export is…', 'Copper', 'Copper is mined mostly on the Copperbelt and in North-Western Province.'],
    ['The highest banknote in Zambia’s current currency is…', 'K500', 'There is no K1000 note now. The highest is K500.'],
    ['Zambia’s first President was…', 'Kenneth Kaunda', 'Kenneth Kaunda became President in 1964, when Zambia became independent.'],
  ],
}

/** right sentence → why. The items have no question text of their own. */
const PUNCTUATION_REASONS = {
  'She has a beautiful voice.': 'A sentence starts with a capital letter and ends with a full stop.',
  'The children are playing outside.': 'This tells you something, so it ends with a full stop.',
  'How many countries are there in Africa?': 'This is a question. It starts with a capital letter and ends with a question mark.',
  'Plums, pears, apples and bananas are good sources of vitamin C.': 'Put commas between the things in a list.',
  '“Are you a student here?” Tony asked.': 'Only the words Tony said go inside the speech marks, with the question mark.',
  'Where are you going, Mary?': 'Put a comma before the name of the person you are talking to.',
  'I bought sugar, salt and rice.': 'Put a comma in the list, and a full stop at the end.',
  'It is raining, so we stayed inside.': 'A comma goes before “so” when it joins two sentences.',
  'My uncle lives in Ndola, but he works in Kitwe.': 'A comma goes before “but” when it joins two sentences.',
  'The teacher said, “Open your books.”': 'Put a comma before the speech marks. The spoken words start with a capital letter.',
  'What a wonderful surprise!': 'This shows strong feeling, so it ends with an exclamation mark.',
}

// Some stored questions use a non-breaking space ("100 °C").
const plain = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()

/** Why the right answer is right, or '' when this question has no reason. */
export function quizReason(gameId, question, answer) {
  const row = (QUIZ_REASONS[gameId] || []).find(([q]) => plain(q) === plain(question))
  return row && plain(row[1]) === plain(answer) ? row[2] : ''
}

export function punctuationReason(answer) {
  return PUNCTUATION_REASONS[plain(answer)] || ''
}
