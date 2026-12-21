/**
 * AI callables that read, write or check QUIZ content.
 *
 * Phase 5 batch 2 (docs/phase5-plan.md): the BODIES live here; the builders
 * and their frozen options — region, timeout, memory, secrets, App Check —
 * stay in functions/index.js, where the frozen-surface guard reads them.
 * Moving an option here would move it out of the guard's sight, which is the
 * one thing this phase must not do.
 *
 * Bodies are moved VERBATIM. An extraction PR carries no behaviour change, so
 * that a failure can be attributed to relocation or to behaviour and never
 * both; audit burn-down items are separate PRs even on these same functions.
 *
 * Everything the bodies close over is INJECTED rather than re-required. The
 * secret params (`defineSecret` handles) must be the same instances the
 * builders bind — re-declaring them here would create different objects
 * bound to nothing.
 */
exports.buildQuizAiHandlers = (deps) => {
  const {
    HttpsError,
    LIMITS,
    MARKING_EQUIVALENCES,
    MAX_LEN,
    TEACHER_MARKING_SCHEME,
    anthropicApiKey,
    assertCallableRateLimit,
    assertDailyLimit,
    assertVerifiedAuth,
    buildEditQuestionMessages,
    buildExplainMessages,
    buildImportStructureMessages,
    buildQuizMessages,
    callAnthropic,
    checkLearnerText,
    cleanAiString,
    cleanString,
    getAnthropicApiKey,
    getApiKey,
    getFirestore,
    getUserRole,
    isEditQuestionAction,
    isStaffRole,
    openaiApiKey,
    parseEditedQuestion,
    parseGeneratedQuiz,
    parseMarkerResponse,
    parseStructuredImport,
    recordAppCheckCallable,
    resolveCbcContext,
    runScannedQuizImport,
    runSuggestQuizAnswers,
    runVex,
    toAnthropicShape,
  } = deps;

  return {
    editQuizQuestion: async (request) => {
      await assertVerifiedAuth(request);
      await assertCallableRateLimit(request, {action: "editQuizQuestion", userPerMin: 15});
      recordAppCheckCallable(request, "editQuizQuestion");

      const action = cleanAiString(request.data?.action, 30);
      if (!isEditQuestionAction(action)) {
        throw new HttpsError("invalid-argument", "Unknown AI edit action.");
      }
      const question = cleanAiString(request.data?.question, LIMITS.question);
      if (!question) {
        throw new HttpsError(
          "invalid-argument",
          "There is no question text to work with yet.",
        );
      }

      const role = await getUserRole(request.auth.uid);
      if (!isStaffRole(role)) {
        throw new HttpsError(
          "permission-denied",
          "Only teachers and admins can use the AI question editor.",
        );
      }
      await assertDailyLimit(request.auth.uid, role, "editQuestion");

      const options = Array.isArray(request.data?.options) ?
        request.data.options.slice(0, 6).map((opt) => cleanAiString(opt, 300)) :
        [];

      const {systemPrompt, messages} = toAnthropicShape(
        buildEditQuestionMessages({
          action,
          question,
          options,
          correctAnswer: cleanAiString(request.data?.correctAnswer, 40),
          subject: request.data?.subject,
          grade: request.data?.grade,
          topic: request.data?.topic,
          // Picture(s) so the model can SEE the diagram instead of guessing.
          // buildQuestionImageBlocks drops anything that isn't an https URL.
          imageUrl: request.data?.imageUrl,
          optionImages: Array.isArray(request.data?.optionImages) ?
            request.data.optionImages.slice(0, 6) : [],
          passageImageUrl: request.data?.passageImageUrl,
        }),
      );
      const raw = await callAnthropic(getAnthropicApiKey(anthropicApiKey), {
        systemPrompt,
        messages,
        maxTokens: 900,
        temperature: action === "suggest_answer" ? 0.1 : 0.4,
        json: true,
        track: {uid: request.auth.uid, tool: "editQuizQuestion"},
      });

      return {action, patch: parseEditedQuestion(raw)};
    },

    // AI-suggested topics for the Quiz Editor. Suggest only: the editor shows
    // each one unticked and writes a topic only when staff tick it. Prefers
    // topics already in use for the grade and subject (the topic quiz index
    // plus the quiz's own topics), so a suggestion joins an existing topic
    // quiz rather than starting a near-copy. Writes nothing.
    suggestQuestionTopics: async (request) => {
      await assertVerifiedAuth(request);
      await assertCallableRateLimit(request, {action: "suggestQuestionTopics", userPerMin: 6});
      recordAppCheckCallable(request, "suggestQuestionTopics");

      const role = await getUserRole(request.auth.uid);
      if (!isStaffRole(role)) {
        throw new HttpsError(
          "permission-denied",
          "Only teachers and admins can use AI topic suggestions.",
        );
      }
      const topicSuggest = require("./topicQuiz/topicSuggestCore");
      const {indexDocId} = require("./topicQuiz/topicQuizIndexCore");
      const {normalizeSubject} = require("./dailyQuiz/dailyQuizCore");

      const questions = topicSuggest.cleanQuestionsInput(request.data?.questions);
      if (!questions.length) {
        throw new HttpsError("invalid-argument", "There are no questions with text to tag yet.");
      }
      const subject = cleanAiString(request.data?.subject, LIMITS.subject);
      const grade = cleanAiString(request.data?.grade, LIMITS.grade);
      const notesOnly = request.data?.notesOnly === true;

      // Notes-only (the subject tagging page): the topic list is the
      // published notes' topics, read HERE rather than taken from the caller,
      // for the paper's grade and every lower primary grade that has notes.
      // Read before the daily limit is charged: a subject with no notes is a
      // refusal, not a used suggestion.
      let noteTopics = null;
      if (notesOnly) {
        const label = normalizeSubject(subject);
        const grades = topicSuggest.noteGradesFor(grade);
        if (!label || !grades.length) {
          throw new HttpsError("invalid-argument", "Pick a grade and a subject first.");
        }
        const notes = [];
        try {
          for (const g of grades) {
            const snap = await getFirestore().collection("lessons")
                .where("isPublished", "==", true)
                .where("grade", "==", g)
                .where("subject", "==", label)
                .limit(150)
                .get();
            for (const doc of snap.docs) notes.push({grade: g, title: doc.get("title")});
          }
        } catch (err) {
          console.warn("[suggestQuestionTopics] notes unreadable:", err?.message || err);
          throw new HttpsError("unavailable", "The notes could not be read just now. Please try again.");
        }
        noteTopics = topicSuggest.topicsFromNotes(notes, grades);
        if (!noteTopics.length) {
          throw new HttpsError(
              "failed-precondition",
              `There are no published ${label} notes for grade ${grade} or below yet, so there are no topics to pick from.`,
          );
        }
      }
      await assertDailyLimit(request.auth.uid, role, "suggestQuestionTopics");

      if (notesOnly) {
        const known = noteTopics.map((t) => t.label);
        const built = topicSuggest.buildSuggestMessages({subject, grade, questions, noteTopics});
        const rawNotes = await callAnthropic(getAnthropicApiKey(anthropicApiKey), {
          systemPrompt: built.systemPrompt,
          messages: built.messages,
          maxTokens: 1500,
          temperature: 0.1,
          json: true,
          track: {uid: request.auth.uid, tool: "suggestQuestionTopics"},
        });
        let fromNotes;
        try {
          fromNotes = topicSuggest.parseSuggestions(rawNotes, {
            ids: questions.map((q) => q.id),
            knownTopics: known,
            onlyKnown: true,
          });
        } catch {
          throw new HttpsError("internal", "The AI reply could not be read. Please try again.");
        }
        return {
          suggestions: fromNotes,
          knownTopicCount: known.length,
          noteTopics: noteTopics.map((t) => ({label: t.label, grade: t.grade})),
        };
      }

      let indexTopics = [];
      const docId = indexDocId(grade, normalizeSubject(subject));
      if (docId) {
        try {
          const snap = await getFirestore().collection("topicQuizIndex").doc(docId).get();
          if (snap.exists) indexTopics = topicSuggest.topicsFromIndexDoc(snap.data());
        } catch (err) {
          // The index only improves consistency; suggestions still work without it.
          console.warn("[suggestQuestionTopics] index unreadable:", err?.message || err);
        }
      }
      const knownTopics = topicSuggest.mergeKnownTopics(
          indexTopics,
          Array.isArray(request.data?.knownTopics) ? request.data.knownTopics.slice(0, 200) : [],
      );

      const {systemPrompt, messages} = topicSuggest.buildSuggestMessages({
        subject, grade, knownTopics, questions,
      });
      const raw = await callAnthropic(getAnthropicApiKey(anthropicApiKey), {
        systemPrompt,
        messages,
        maxTokens: 1500,
        temperature: 0.1,
        json: true,
        track: {uid: request.auth.uid, tool: "suggestQuestionTopics"},
      });
      let suggestions;
      try {
        suggestions = topicSuggest.parseSuggestions(raw, {
          ids: questions.map((q) => q.id),
          knownTopics,
        });
      } catch {
        throw new HttpsError("internal", "The AI reply could not be read. Please try again.");
      }
      return {suggestions, knownTopicCount: knownTopics.length};
    },

    generateQuizQuestions: async (request) => {
      await assertVerifiedAuth(request);
      await assertCallableRateLimit(request, {action: "generateQuizQuestions", userPerMin: 8});
      recordAppCheckCallable(request, "generateQuizQuestions");

      const role = await getUserRole(request.auth.uid);
      if (!isStaffRole(role)) {
        throw new HttpsError(
          "permission-denied",
          "Only teachers and admins can generate quiz questions.",
        );
      }
      // Free teachers and ended plans cannot use the Zed AI question writer
      // (2026-12-21); it had no plan check, so it was unlimited for them.
      // Lazy require: keeps the usage meter off this module's load path.
      await require("./teacherTools/usageMeter").assertPaidTeacherPlan(request.auth.uid);

      const subject = cleanAiString(request.data?.subject, LIMITS.subject);
      const grade = cleanAiString(request.data?.grade, LIMITS.grade);
      const topic = cleanAiString(request.data?.topic, LIMITS.topic);
      if (!subject || !grade || !topic) {
        throw new HttpsError(
          "invalid-argument",
          "Subject, grade, and topic are required.",
        );
      }

      await assertDailyLimit(request.auth.uid, role, "generateQuiz");

      // Resolve the authoritative CBC context for this (grade, subject, topic).
      // Matches the pipeline the other teacher tools use — pulls verified
      // sub-topics, Specific Outcomes, Key Competencies and Values from the
      // Firestore KB and in-code seed. Falls back to a grounded "use your CBC
      // knowledge" note if the topic isn't catalogued yet. kbWarning is a
      // human-readable heads-up (e.g. "Nearest verified topics: X, Y") that
      // the UI can surface to the teacher.
      const subtopic = cleanAiString(request.data?.subtopic, LIMITS.topic);
      // Curriculum framework the studio chose — "2013" grounds on the old
      // syllabus data file; anything else resolves to the 2023 CBC default.
      const framework = String(request.data?.framework) === "2013" ?
        "2013" : "2023";
      const {contextBlock, kbWarning} = await resolveCbcContext({
        grade,
        subject,
        topic,
        subtopic,
        framework,
      });

      const {messages: rawMessages} = buildQuizMessages({
        ...request.data,
        subject,
        grade,
        topic,
        subtopic,
        cbcContextBlock: contextBlock,
      });
      const {systemPrompt, messages} = toAnthropicShape(rawMessages);
      const raw = await callAnthropic(getAnthropicApiKey(anthropicApiKey), {
        systemPrompt,
        messages,
        // Sized for the top of the count range (LIMITS.quizCount = 25
        // questions with options + explanations); billed only as used.
        maxTokens: 6000,
        temperature: 0.3,
        json: true,
        track: {uid: request.auth.uid, tool: "generateQuizQuestions"},
      });

      const parsedQuestions = parseGeneratedQuiz(raw, topic, {
        topic,
        subject,
        grade,
        subtopic,
      });
      // The notation ladder (Phase 5): mechanically repair computer-style maths
      // ("3/5", "x^2") into the markup the quiz editor renders as real stacked
      // fractions via importRichText, then floor anything still broken to clean
      // plain text — a teacher may meet unformatted maths, never raw markup.
      // A short_answer's answer key is not in QUIZ_EDITOR_FIELDS: it is compared
      // against what a learner types, so it stays exactly as generated.
      // String work only — no model calls, no change to the usage charge.
      try {
        const {enforceNotation, applyPlainTextFloor, QUIZ_EDITOR_FIELDS} =
          require("./teacherTools/notationEnforcement");
        // CreateQuizV2 submits display casing ("Mathematics"); the enforcement
        // keys are canonical lowercase, so normalise or it silently no-ops.
        const subjectKey = String(subject).toLowerCase()
            .replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
        const notationOpts = {subject: subjectKey, fields: QUIZ_EDITOR_FIELDS};
        const report = await enforceNotation(parsedQuestions, notationOpts);
        if (report.applied) {
          const {flattened} = await applyPlainTextFloor(
              parsedQuestions, notationOpts);
          if (report.repaired || flattened) {
            console.info("[generateQuizQuestions] notation:", {
              repaired: report.repaired, flattened,
              violations: report.violations.length,
            });
          }
        }
      } catch (err) {
        console.error("[generateQuizQuestions] notation enforcement failed", err);
      }

      return {
        questions: parsedQuestions,
        warning: kbWarning || null,
      };
    },

    verifyQuiz: async (request) => {
      await assertVerifiedAuth(request);
      await assertCallableRateLimit(request, {action: "verifyQuiz", userPerMin: 15});
      const role = await getUserRole(request.auth.uid);
      if (!isStaffRole(role)) {
        throw new HttpsError(
          "permission-denied",
          "Only teachers and admins can verify quizzes.",
        );
      }
      await assertDailyLimit(request.auth.uid, role, "verifyQuiz");

      const data = request.data || {};
      const questions = Array.isArray(data.questions) ? data.questions : [];
      const passages = Array.isArray(data.passages) ? data.passages : [];
      if (!questions.length) {
        throw new HttpsError(
          "invalid-argument",
          "No questions to verify.",
        );
      }
      if (questions.length > 50) {
        throw new HttpsError(
          "invalid-argument",
          "Quiz too large to verify (max 50 questions).",
        );
      }
      let payloadSize;
      try {
        payloadSize = JSON.stringify(questions).length +
          JSON.stringify(passages).length;
      } catch {
        throw new HttpsError("invalid-argument", "Quiz payload is not serialisable.");
      }
      if (payloadSize > 60_000) {
        throw new HttpsError(
          "invalid-argument",
          "Quiz payload too large — trim long questions before verifying.",
        );
      }

      // Sanitise passages. Image URLs must be https — Anthropic fetches them
      // server-side, and any non-https reference is ignored. We deliberately
      // do not download images here; passing the URL keeps the payload small.
      const cleanedPassages = passages.slice(0, 20).map((p) => {
        const rawUrl = typeof p?.imageUrl === "string" ? p.imageUrl.trim() : "";
        const imageUrl = /^https:\/\//i.test(rawUrl) ? rawUrl : null;
        return {
          id: cleanAiString(p?.id, 80),
          title: cleanAiString(p?.title, 200),
          passageKind: p?.passageKind === "map" ? "map" : "comprehension",
          instructions: cleanAiString(p?.instructions, 1500),
          passageText: cleanAiString(p?.passageText, 4000),
          imageUrl,
        };
      }).filter((p) => p.id);

      const meta = data.meta || {};
      const grade = cleanAiString(meta.grade, LIMITS.grade);
      const subject = cleanAiString(meta.subject, LIMITS.subject);
      const topic = cleanAiString(meta.topic, LIMITS.topic);
      const subtopic = cleanAiString(meta.subtopic, LIMITS.topic);
      const difficulty = cleanAiString(meta.difficulty, 24);

      let cbcContextBlock = "";
      try {
        const cbc = await resolveCbcContext({grade, subject, topic, subtopic});
        cbcContextBlock = cbc?.contextBlock || "";
      } catch (err) {
        console.warn("verifyQuiz: CBC context unavailable", err?.message);
      }

      return await runVex({
        input: {
          quizId: cleanAiString(data.quizId, 80),
          questions,
          passages: cleanedPassages,
          meta: {grade, subject, topic, subtopic, difficulty},
          cbcContextBlock,
        },
        anthropicApiKeySecret: anthropicApiKey,
      });
    },

    suggestQuizAnswers: async (request) => {
      await assertVerifiedAuth(request);
      await assertCallableRateLimit(request, {action: "suggestQuizAnswers", userPerMin: 6});
      recordAppCheckCallable(request, "suggestQuizAnswers");

      const role = await getUserRole(request.auth.uid);
      if (!isStaffRole(role)) {
        throw new HttpsError(
          "permission-denied",
          "Only teachers and admins can suggest answers.",
        );
      }

      const questions = Array.isArray(request.data?.questions) ?
        request.data.questions : [];
      if (!questions.length) {
        throw new HttpsError(
          "invalid-argument",
          "No questions were supplied for answer suggestion.",
        );
      }

      // One AI action for the whole batch.
      await assertDailyLimit(request.auth.uid, role, "suggestAnswers");

      return runSuggestQuizAnswers({
        questions,
        subject: cleanAiString(request.data?.subject, 80),
        grade: cleanAiString(request.data?.grade, 20),
        anthropicKey: getAnthropicApiKey(anthropicApiKey),
        uid: request.auth.uid,
      });
    },

    structureImportedQuiz: async (request) => {
      await assertVerifiedAuth(request);
      await assertCallableRateLimit(request, {action: "structureImportedQuiz", userPerMin: 8});
      recordAppCheckCallable(request, "structureImportedQuiz");

      const role = await getUserRole(request.auth.uid);
      if (!isStaffRole(role)) {
        throw new HttpsError(
          "permission-denied",
          "Only teachers and admins can use smart quiz import.",
        );
      }

      const fileName = cleanAiString(
        request.data?.fileName,
        LIMITS.importFileName,
      );
      const documentText = cleanAiString(
        request.data?.documentText,
        LIMITS.importDocumentText,
      );
      const localDraft = cleanAiString(
        request.data?.localDraft,
        LIMITS.importLocalDraft,
      );

      if (!documentText || documentText.length < 120) {
        throw new HttpsError(
          "invalid-argument",
          "Not enough document text was available for smart import.",
        );
      }

      await assertDailyLimit(request.auth.uid, role, "smartImport");

      const {systemPrompt, messages} = toAnthropicShape(buildImportStructureMessages({
        fileName,
        documentText,
        localDraft,
      }));
      const raw = await callAnthropic(getAnthropicApiKey(anthropicApiKey), {
        systemPrompt,
        messages,
        // 24000 tokens (~90K chars) fits a full 60-question past paper with
        // options, passages, and per-question explanations. The earlier 4000
        // and 8000 caps truncated the JSON mid-array on real ECZ/PSLE papers,
        // which is why parseStructuredImport failed with "The smart import
        // response could not be read" — provider tokens billed, nothing usable
        // returned.
        maxTokens: 24000,
        temperature: 0.2,
        json: true,
        track: {uid: request.auth.uid, tool: "structureImportedQuiz"},
      });

      return parseStructuredImport(raw);
    },

    structureScannedQuiz: async (request) => {
      await assertVerifiedAuth(request);
      await assertCallableRateLimit(request, {action: "structureScannedQuiz", userPerMin: 40});
      recordAppCheckCallable(request, "structureScannedQuiz");

      const role = await getUserRole(request.auth.uid);
      if (!isStaffRole(role)) {
        throw new HttpsError(
          "permission-denied",
          "Only teachers and admins can import scanned papers.",
        );
      }

      const pages = Array.isArray(request.data?.pages) ? request.data.pages : [];
      if (!pages.length) {
        throw new HttpsError(
          "invalid-argument",
          "No page images were supplied for scanned import.",
        );
      }

      // Counts as one AI action per page batch (same meter as smart import).
      // Metering stays fully server-authoritative — never gate it on a
      // client-supplied flag, or a modified client could send the flag to skip
      // its own daily cap. A single scanned paper maxes at ~40 batches (the
      // 120-page ceiling), comfortably under the 150/day staff limit, so one
      // import never caps out on its own; the client-side per-batch resilience
      // is what stops a mid-import failure from discarding the whole upload.
      await assertDailyLimit(request.auth.uid, role, "scannedImport");

      return runScannedQuizImport({
        pages,
        fileName: cleanAiString(request.data?.fileName, LIMITS.importFileName),
        subjectHint: cleanAiString(request.data?.subjectHint, 80),
        gradeHint: cleanAiString(request.data?.gradeHint, 20),
        anthropicKey: getAnthropicApiKey(anthropicApiKey),
        openaiKey: openaiApiKey.value() || process.env.OPENAI_API_KEY || "",
        uid: request.auth.uid,
      });
    },

    checkShortAnswer: async (request) => {
      await assertVerifiedAuth(request);
      await assertCallableRateLimit(request, {action: "checkShortAnswer", userPerMin: 30});
      recordAppCheckCallable(request, "checkShortAnswer");

      const question = cleanString(request.data?.question, MAX_LEN.question);
      const correctAnswer = cleanString(
        request.data?.correctAnswer,
        MAX_LEN.correctAnswer,
      );
      const studentAnswer = cleanString(
        request.data?.studentAnswer,
        MAX_LEN.studentAnswer,
      );
      const subject = cleanString(request.data?.subject, MAX_LEN.subject);
      const grade = cleanString(request.data?.grade, MAX_LEN.grade);

      if (!question || !studentAnswer) {
        throw new HttpsError(
          "invalid-argument",
          "Question and student answer are required.",
        );
      }

      // Per-user daily cap (denial-of-wallet guard). This learner-facing marker
      // hits Anthropic on every call, so it must share the same daily ceiling as
      // its sibling markers (explainAnswer / generateNoteInsights) — without it a
      // single account could loop the callable and run up spend until the GLOBAL
      // monthly budget trips and pauses AI for everyone.
      const role = await getUserRole(request.auth.uid);
      await assertDailyLimit(request.auth.uid, role, "markAnswer");

      // Learner-safety moderation (AI-003): screen the child's free-text answer.
      // A positive unsafe verdict returns a gentle redirect rather than marking
      // it; a moderation-service outage fails open.
      const answerModeration = await checkLearnerText(
        getApiKey(openaiApiKey), studentAnswer, {label: "checkShortAnswer:input"});
      if (answerModeration.blocked) {
        return {correct: false, feedback: "Let's keep answers about the question. Try again."};
      }

      const context = [grade ? `Grade ${grade}` : "", subject]
        .filter(Boolean)
        .join(", ");
      const systemPrompt =
        "You are a helpful exam marker for Zambian primary school students" +
        `${context ? ` (${context})` : ""}. ` +
        (correctAnswer
          ? "Mark answers as correct if they match the expected answer, including " +
            "minor spelling mistakes, synonyms, equivalent phrasing, or valid " +
            "abbreviations. " +
            TEACHER_MARKING_SCHEME
          : "No expected answer was provided. Use the question, grade, subject, " +
            "and standard primary-school knowledge to judge whether the student's " +
            "answer is factually correct. If the question is ambiguous, mark it " +
            "incorrect and tell the learner to review the question. ") +
        MARKING_EQUIVALENCES +
        "Always respond with only valid JSON. No prose, no code fences, just the JSON object.";

      const userPrompt = `Question: "${question}"
  Expected answer: "${correctAnswer || "Not provided"}"
  Student's answer: "${studentAnswer}"

  Respond in this exact JSON format:
  {"correct": true, "feedback": "Short encouraging message (max 15 words)"}
  or
  {"correct": false, "feedback": "Short explanation of correct answer (max 15 words)"}`;

      const raw = await callAnthropic(getAnthropicApiKey(anthropicApiKey), {
        systemPrompt,
        messages: [{role: "user", content: userPrompt}],
        maxTokens: 200,
        temperature: 0.1,
        json: true,
        track: {uid: request.auth.uid, tool: "markAnswer"},
      });
      return parseMarkerResponse(raw);
    },

    explainAnswer: async (request) => {
      await assertVerifiedAuth(request);
      await assertCallableRateLimit(request, {action: "explainAnswer", userPerMin: 15});
      recordAppCheckCallable(request, "explainAnswer");

      const question = cleanAiString(request.data?.question, LIMITS.question);
      const correctAnswer = cleanAiString(
        request.data?.correctAnswer,
        LIMITS.answer,
      );
      if (!question || !correctAnswer) {
        throw new HttpsError(
          "invalid-argument",
          "Question and correct answer are required.",
        );
      }

      const role = await getUserRole(request.auth.uid);
      await assertDailyLimit(request.auth.uid, role, "explain");

      const {systemPrompt, messages} = toAnthropicShape(buildExplainMessages({
        ...request.data,
        question,
        correctAnswer,
      }));
      const explanation = await callAnthropic(getAnthropicApiKey(anthropicApiKey), {
        systemPrompt,
        messages,
        maxTokens: 400,
        temperature: 0.25,
        track: {uid: request.auth.uid, tool: "explainAnswer"},
      });

      return {explanation};
    },
  };
};
