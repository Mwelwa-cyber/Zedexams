/**
 * Unauthenticated, public-facing HTTP surfaces: the Zed chat SSE endpoint and the
 * inbound Meta WhatsApp webhook (Bonga).
 *
 * Phase 5 batch 3 (docs/phase5-plan.md): the BODIES live here; the builders
 * and their frozen options — region, timeout, memory, secrets, App Check —
 * stay in functions/index.js, where the frozen-surface guard reads them.
 * Moving an option here would move it out of the guard's sight, which is the
 * one thing this phase must not do.
 *
 * Bodies are moved VERBATIM. An extraction PR carries no behaviour change, so
 * that a failure can be attributed to relocation or to behaviour and never
 * both; the audit burn-down items on these same functions are separate PRs.
 *
 * Everything the bodies close over is INJECTED rather than re-required. The
 * secret params (`defineSecret` handles) must be the same instances the
 * builders bind — re-declaring them here would create different objects bound
 * to nothing.
 *
 * Both are reached through Hosting rewrites (/api/ai/chat, /api/whatsapp/webhook)
 * rather than by callable SDK, so their auth is hand-rolled inside the body —
 * which is exactly why they are classified audit-surface and why the audit
 * burn-down on them is a SEPARATE PR from this relocation.
 */
exports.buildHttpSurfaceHandlers = (deps) => {
  const {
    CAPABILITY_AI_CHAT,
    CHAT_HEARTBEAT_MS,
    HttpsError,
    LEARNER_BLOCK_MESSAGE,
    LIMITS,
    ZED_CHAT_MODEL,
    FieldValue,
    getFirestore,
    anthropicApiKey,
    applyCors,
    assertDailyLimit,
    assertDecodedVerified,
    assertHttpRateLimit,
    assertLearnerCapability,
    buildAnthropicChat,
    callAnthropic,
    callOpenAIStream,
    checkLearnerText,
    checkLearnerTextWindowed,
    cleanAiString,
    getAnthropicApiKey,
    getApiKey,
    getUserRole,
    httpStatusForError,
    isStaffRole,
    openaiApiKey,
    redactForLogs,
    softVerifyAppCheckHttp,
  } = deps;

  // Durable dedupe (SECURITY_ENDPOINT_AUDIT §4.1). `lastInboundId` only
  // remembers the LAST id per conversation, so Meta redelivering A after B has
  // already arrived gets A processed a second time — and neither of the two
  // things that follow is idempotent: an Anthropic call and an outbound
  // WhatsApp send to a real person. The ledger remembers every id, and the
  // claim happens BEFORE either cost is incurred. Fails open, so a Firestore
  // blip degrades to the single-id check rather than dropping a message.
  async function claimMessage(db, msg) {
    const {claimWebhookEvent} = require("./webhookEventLedger");
    const {whatsappEventParts, PROVIDERS} = require("./webhookEventLedgerCore");
    return await claimWebhookEvent({
      db,
      provider: PROVIDERS.WHATSAPP,
      parts: whatsappEventParts(msg),
      meta: {messageId: msg.messageId || null},
    });
  }

  return {
    apiWhatsAppWebhook: async (req, res) => {
      const meta = require("./metaWhatsApp");

      // GET — Meta subscription verification handshake.
      if (req.method === "GET") {
        const result = meta.verifyWebhookSubscription(req.query || {});
        if (result.ok) {
          res.status(200).send(result.challenge);
        } else {
          console.warn("[whatsappWebhook] verify handshake rejected", result.reason);
          res.status(403).send("verification failed");
        }
        return;
      }
      if (req.method !== "POST") {
        res.status(405).send("Use POST.");
        return;
      }

      // Authenticate the payload. Fail-closed in both directions:
      //   • secret set + bad signature   → 403
      //   • secret unset (cannot verify) → 403, unconditionally
      // An unset META_WHATSAPP_APP_SECRET would otherwise let any caller forge a
      // payload that triggers Anthropic spend, auto-sent WhatsApp replies, and
      // Firestore writes — the public webhook must never accept unverified data.
      // (The WHATSAPP_ALLOW_UNVERIFIED staged-rollout escape hatch was removed: the
      // secret is bound in production, and a "trust everyone" mode on a webhook
      // that can emit outbound sends should not exist to be left on by accident.)
      const auth = meta.verifyInboundSignature({
        rawBody: req.rawBody,
        signature: req.get("x-hub-signature-256") || req.get("X-Hub-Signature-256"),
      });
      if (auth.configured && !auth.ok) {
        console.warn("[whatsappWebhook] rejected: bad X-Hub-Signature-256");
        res.status(403).send("invalid signature");
        return;
      }
      if (!auth.configured) {
        console.error("[whatsappWebhook] rejected: META_WHATSAPP_APP_SECRET unset — refusing unverified payload");
        res.status(403).send("signature verification not configured");
        return;
      }

      // Ack Meta with 200 at the end so it doesn't retry a payload we've already
      // accepted; processing errors are logged, not surfaced as non-200. The one
      // exception is when we could not save who is writing (503, claims released).
      try {
        const inbound = meta.parseInboundMessages(req.body || {});
        // Voice messages and photos with no words, and what a person at ZedExams
        // sent from the phone app on the same number.
        const wordless = meta.parseWordlessMessages(req.body || {});
        const staffReplies = meta.parseStaffReplies(req.body || {});
        if (!inbound.length && !wordless.length && !staffReplies.length) {
          // Status callbacks (delivered/read) land here.
          res.status(200).send("ok");
          return;
        }

        const db = getFirestore();
        const {normalizeToWhatsApp, sendWhatsAppText} = meta;
        const chatOf = (phone) => db.collection("whatsappConversations").doc(phone);

        // Child safety first, for every message and before anything about the AI
        // helper is read: a child who writes that they are being hurt gets the
        // helpline and a person, whether or not the helper is paused or has a key.
        const {handleUnsafeWhatsApp} = require("./learnerSafety/childSafetyReport");
        const unsafe = await Promise.all(inbound.map((msg) => handleUnsafeWhatsApp({
          msg,
          db,
          now: FieldValue.serverTimestamp(),
          send: (body) => sendWhatsAppText({to: normalizeToWhatsApp(msg.from), body}),
          claim: async () => (await claimMessage(db, msg)).shouldProcess,
          sendAlert: (alert) => require("./opsAlert").sendOpsAlert({
            ...alert, fallbackSender: process.env.EMAIL_SMTP_USER || undefined,
          }),
        })));
        // Off unless an admin has switched it on. A setting that cannot be read
        // is off. While it is off nothing is answered and nothing is kept.
        const {
          isHelperOn, mayUseAi, runBongaReply, ASK_WHO, ASK_AGAIN, LEARNER_REPLY,
        } = require("./agents/runners/bonga");
        const {
          readyAnswer, menuText, NOT_SURE, CANNOT_OPEN, PERSON_FAILED, STAFF_QUIET_MS,
        } = require("./agents/runners/bongaAnswers");
        const {resolveAudience, isOnlyAnswer} = require("./agents/runners/bongaAudience");
        const {COLLECTION: CHAT_LOG, chatRow, forgetSitting} = require("./agents/whatsappChatLog");
        let control = null;
        try {
          const snap = await db.collection("agentControl").doc("bonga").get();
          control = (snap.exists && snap.data()) || null;
        } catch (_e) { control = null; }
        if (!isHelperOn(control)) {
          console.log("[whatsappWebhook] helper is off", {messages: inbound.length});
          res.status(200).send("ok");
          return;
        }

        // A person at ZedExams is writing to these numbers: note it, so that the
        // helper does not talk over them.
        const now = Date.now();
        for (const phone of staffReplies) {
          try {
            await db.runTransaction(async (tx) => {
              const snap = await tx.get(chatOf(phone));
              tx.set(chatOf(phone), {...((snap.exists && snap.data()) || {}), phone, staffAt: now});
            });
          } catch (err) {
            console.error("[whatsappWebhook] a staff reply could not be noted", err);
          }
        }
        const withStaff = (live) => now - (Number(live.staffAt) || 0) < STAFF_QUIET_MS;

        // The AI is a second switch. Without it no key is read.
        const aiOn = mayUseAi(control);
        // Resolve the Anthropic key once; degrade to the templated reply if unbound.
        let apiKey = "";
        try {
          apiKey = (aiOn && getAnthropicApiKey(anthropicApiKey)) || "";
        } catch (_e) { apiKey = ""; }

        const draftReply = async ({systemPrompt, messages}) => {
          if (!apiKey) return "";
          return await callAnthropic(apiKey, {
            systemPrompt,
            messages,
            model: "claude-haiku-4-5-20251001",
            maxTokens: 600,
            temperature: 0.4,
            track: {tool: "bonga-whatsapp"},
          });
        };

        // One number at a time, so that "I am a learner" in the last message of a
        // delivery also covers the ones before it.
        const byPhone = new Map();
        inbound.forEach((msg, i) => {
          byPhone.set(msg.from, [...(byPhone.get(msg.from) || []), {...msg, unsafe: unsafe[i]}]);
        });
        let left = 5; // At most a handful of answers per delivery (Meta batches; abuse-bound).
        let deliverAgain = false;

        for (const [phone, sentNow] of byPhone) {
          const convRef = chatOf(phone);
          const claims = [];
          const fresh = [];
          for (const msg of sentNow) {
            if (msg.unsafe) continue; // answered and filed above, under its own claim
            const claim = await claimMessage(db, msg);
            if (!claim.shouldProcess) continue;
            claims.push(claim.key);
            fresh.push(msg);
          }
          const unsafeHere = sentNow.some((msg) => msg.unsafe);
          if (!fresh.length && !unsafeHere) continue;

          // Who is writing is settled and SAVED before anything is sent, from the
          // record as it is at that moment. So "I am a learner" holds for the
          // next message, however quickly it follows.
          let settled;
          try {
            const settle = () => db.runTransaction(async (tx) => {
              const snap = await tx.get(convRef);
              const live = (snap.exists && snap.data()) || {};
              // For the time the ledger is down: the last id at least is known.
              const texts = sentNow.filter((m) => m.unsafe || (fresh.includes(m) && !(m.messageId && m.messageId === live.lastInboundId)));
              if (!texts.length) return null;
              const who = resolveAudience({
                texts: texts.map((m) => m.text),
                stored: live.audience || null,
                storedAt: live.audienceAt || null,
                seenAt: live.seenAt || null,
                askedAt: live.askedAt || null,
                now,
              });
              // After a cry for help the helper keeps quiet and forgets a parent's
              // answer: whoever writes next is asked first.
              const audience = unsafeHere && who.audience !== "learner" ? null : who.audience;
              const toAnswer = unsafeHere || withStaff(live) ? [] : texts;
              const record = {
                phone,
                audience,
                audienceAt: who.saidNow ? now : (live.audienceAt || null),
                seenAt: now,
                askedAt: !audience && toAnswer.length ? now : null,
                lastInboundId: texts[texts.length - 1].messageId || null,
                ...(live.staffAt ? {staffAt: live.staffAt} : {}),
              };
              // Nothing said by a learner or a stranger is kept, nor what was
              // kept before; a parent's or teacher's chat carries on.
              const known = audience === "parent" || audience === "teacher";
              tx.set(convRef, known ? {...live, ...record} : record);
              return {audience, toAnswer, askedBefore: Boolean(live.askedAt), saidNow: who.saidNow};
            });
            settled = await settle().catch(settle);
          } catch (err) {
            // This number may have said "learner". Not knowing means no reply:
            // the claims go back and Meta is asked to deliver it again.
            console.error("[whatsappWebhook] who is writing could not be settled", err);
            const {releaseWebhookEvent} = require("./webhookEventLedger");
            await Promise.all(claims.map((key) => releaseWebhookEvent({db, key})));
            deliverAgain = true;
            continue;
          }
          // They answered "parent" a moment ago and are a learner after all: what
          // this sitting left on the chats page goes.
          if (settled?.audience === "learner" && settled.saidNow) {
            await forgetSitting({db, phone, now}).catch((err) => {
              console.error("[whatsappWebhook] a learner's sitting could not be removed", (err && err.message) || err);
            });
          }
          if (!settled || !settled.toAnswer.length) continue;

          const {audience, toAnswer, askedBefore, saidNow} = settled;
          const to = normalizeToWhatsApp(phone);
          const say = async (body) => (to ? await sendWhatsAppText({to, body}) : {status: "skipped", reason: "no-recipient"});

          // A learner is pointed to the site. Somebody who has not said who they
          // are is asked, once per delivery. The AI sees neither.
          if (audience === "learner" || !audience) {
            const sent = await say(audience ? LEARNER_REPLY : askedBefore ? ASK_AGAIN : ASK_WHO);
            console.log("[whatsappWebhook] fixed reply", {kind: audience || "who", status: sent.status});
            continue;
          }

          // Another message may have changed who is writing since then.
          const stillThem = async () => {
            try {
              const snap = await convRef.get();
              const live = (snap.exists && snap.data()) || {};
              return live.audience === audience ? live : null;
            } catch (err) {
              console.error("[whatsappWebhook] conversation read failed", err);
              return null;
            }
          };

          // Hand a message to the team: a row in the Reports inbox, once.
          const passOn = async (msg) => {
            const {fileWhatsAppMessage} = require("./agents/bongaHandover");
            try {
              await fileWhatsAppMessage({db, msg, audience, now: FieldValue.serverTimestamp()});
              return true;
            } catch (err) {
              console.error("[whatsappWebhook] a message could not be passed to a person", (err && err.message) || err);
              return false;
            }
          };

          for (const msg of toAnswer.slice(0, left)) {
            left -= 1;
            const conv = await stillThem();
            if (!conv) break;
            const typed = msg.type === "text";
            // A ready answer first: it is free and always says the same thing.
            // Then the AI, when that is on, but never for words under a photo it
            // cannot see. Then the menu.
            const ready = readyAnswer({
              text: msg.text, audience, now,
              justSaidWho: saidNow && isOnlyAnswer(msg.text),
              personAskedAt: conv.personAskedAt || null,
            });
            const {kind, reply, usedFallback} = ready ? {...ready, usedFallback: true} :
              !typed ? {kind: "picture", reply: CANNOT_OPEN, usedFallback: true} :
              aiOn ? await runBongaReply({inbound: msg, history: Array.isArray(conv.history) ? conv.history : [], draftReply}) :
              {kind: "unsure", reply: menuText(NOT_SURE), usedFallback: true};
            if (!(await stillThem())) break;
            const passedOn = ready?.toPerson ? await passOn(msg) : null;
            const answer = passedOn === false ? PERSON_FAILED : reply;
            const sent = answer ? await say(answer) : {status: "not-needed"};

            try {
              await db.runTransaction(async (tx) => {
                const snap = await tx.get(convRef);
                const live = (snap.exists && snap.data()) || {};
                if (live.audience !== audience) return;
                // For the admin's chats page, in the same step as the check above
                // that this is still a parent or teacher.
                const row = chatRow({msg, audience, kind, answer, status: sent.status, now: Date.now()});
                tx.set(db.collection(CHAT_LOG).doc(row.id), row.data);
                tx.set(convRef, {
                  ...live,
                  // The next message is for a person, or no longer is.
                  personAskedAt: ready?.askingPerson || passedOn === false ? now : null,
                  lastInboundAt: FieldValue.serverTimestamp(),
                  lastKind: kind,
                  lastReplyStatus: sent.status,
                  lastReplyError: sent.error || null,
                  lastReplyUsedFallback: Boolean(usedFallback),
                  lastReplyAt: FieldValue.serverTimestamp(),
                  // Words are kept HERE only for the AI, which needs the last few turns.
                  ...(aiOn ? {
                    name: msg.name || live.name || null,
                    lastInboundText: msg.text.slice(0, 500),
                    lastReplyText: answer.slice(0, 1000),
                    history: [
                      ...(Array.isArray(live.history) ? live.history : []),
                      {role: "user", text: msg.text, at: msg.timestamp || Date.now()},
                      {role: "assistant", text: answer, at: Date.now()},
                    ].filter((turn) => turn.text).slice(-16),
                  } : {}),
                });
              });
            } catch (err) {
              console.error("[whatsappWebhook] conversation write failed", err);
            }
            console.log("[whatsappWebhook] replied", {kind, status: sent.status, usedFallback});
          }
        }

        // A voice message or a photo with no words: say it cannot be opened, once
        // in ten minutes, because an album arrives as many messages.
        const typedToo = new Set(byPhone.keys());
        for (const msg of wordless) {
          if (typedToo.has(msg.from)) continue;
          typedToo.add(msg.from);
          if (!(await claimMessage(db, msg)).shouldProcess) continue;
          try {
            const tell = await db.runTransaction(async (tx) => {
              const snap = await tx.get(chatOf(msg.from));
              const live = (snap.exists && snap.data()) || {};
              if (withStaff(live) || now - (Number(live.wordlessAt) || 0) < 10 * 60 * 1000) return false;
              tx.set(chatOf(msg.from), {...live, phone: msg.from, wordlessAt: now});
              return true;
            });
            const to = normalizeToWhatsApp(msg.from);
            if (tell && to) {
              const sent = await sendWhatsAppText({to, body: CANNOT_OPEN});
              console.log("[whatsappWebhook] fixed reply", {kind: "wordless", status: sent.status});
            }
          } catch (err) {
            console.error("[whatsappWebhook] a wordless message could not be answered", err);
          }
        }

        if (deliverAgain) {
          res.status(503).send("try again");
          return;
        }
        res.status(200).send("ok");
      } catch (err) {
        console.error("[whatsappWebhook] processing error", err);
        // 200 so Meta doesn't hammer us with retries for an already-read payload.
        res.status(200).send("ok");
      }
    },
  };
};
