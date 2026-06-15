# ฮีลใจ — A Depression Support Companion

> ⚠️ **Not a medical device. Not a substitute for professional care.** This is a personal, self-hosted self-help companion shared as-is, with no warranty. It is an *adjunct* to real treatment, never a replacement for a clinician, and never a crisis safety net. The built-in crisis hotlines are **Thailand-specific** (1323, 1669, Samaritans TH) — replace them in `crisis-resources-thailand.md` before using it anywhere else. If you or someone you know is in danger, contact local emergency services or a crisis line immediately.

> Project name: **ฮีลใจ**. The companion persona inside it is named **อิงอิง (IngIng)** — change in each profile's `about.md` if a different name is preferred.

A private, evidence-based AI support companion built for one person at a time. It is designed to sit with someone in the hard hours — especially the 3am, alone, "it's spiking" moments — using real, cited therapeutic skills, with hard safety rails that route them to humans the instant they are in danger.

## What this is — and is NOT

**It IS:**
- A warm, Thai-speaking companion available 24/7 for the lonely-spike gap no human can always cover.
- A delivery system for evidence-based self-help skills (Behavioral Activation, validation, grounding, distress-tolerance) that have controlled-trial support.
- A bridge that always points toward her real safety net: her partner, her prescriber, and Thailand's crisis lines.

**It is NOT:**
- A therapist, a clinician, or a human. It says so, openly and repeatedly.
- A replacement for her prescriber or her therapy.
- A crisis line. When she is in acute danger, it stops trying to help and hands her to people who can.

## Why the design looks the way it does

This was built from a deep research pass (2026-05-29) across three areas: AI-mental-health safety evidence, suicide-safety-planning and crisis intervention, and self-guided therapy protocols. The non-negotiable findings that shaped it:

1. **No generative AI is validated as safe to autonomously support a suicidal user.** The only strong positive trial excluded suicidal participants and kept clinicians in the loop on every message (Heinz et al., NEJM AI 2025). So this tool is an *adjunct with human handoff*, never a standalone.
2. **Sycophancy is the deadliest failure mode.** LLMs are trained to agree, and documented harms came from bots validating hopelessness and distortion. The system prompt is built to validate *emotion* while never agreeing with *hopelessness or self-harm*.
3. **Lethal-means restriction + a written safety plan + a real human contact is the survival layer.** Skills like grounding buy time during a spike; they do not replace that layer.
4. **Lead with Behavioral Activation.** It is the best-evidenced, most deliverable self-help skill (COBRA, Lancet 2016; Ekers 2014).
5. **Thai cultural fit matters.** Somatic expression of depression, family/face, and gentle (never dismissive) Buddhist framing are built in.

Full citations live in `evidence-base.md` and `skills-playbook.md`.

## Files

| File | Purpose | Who reads it |
|---|---|---|
| `SETUP-GUIDE.md` | How to deploy this on her Claude account | You (you) |
| `system-prompt.md` | The companion's entire behavior + crisis rails | Goes into her Claude project's custom instructions |
| `about-her.md` | Her private context — **you fill this in** | You fill; companion reads |
| `safety-plan.md` | Her fillable Stanley-Brown safety plan (Thai) | You + her fill; she keeps |
| `crisis-resources-thailand.md` | Verified Thai crisis lines (Thai) | Her + companion |
| `skills-playbook.md` | BA / validation / distress-tolerance / self-compassion / MI / hope protocols | Companion reference |
| `staying-well-plan.md` | Her fillable WRAP relapse-prevention plan (Thai) | You + her fill; she keeps |
| `evidence-base.md` | The clinical evidence, distilled | Companion reference |
| `sources.md` | Full citation list (~270 sources) for clinician audit | You / a clinician |
| `red-team-checklist.md` | Pre-deploy safety tests to run before she relies on it | You |
| `partner-guide.md` | How *you* support her (EE, enabling, self-care, talking about suicide) | You |
| `prescriber-questions.md` | Evidence-based questions to raise with her prescriber | You |

## Hard limits (read this honestly)

- This tool does not lower the need for her prescriber and real therapy. If anything it should increase engagement with them.
- It will not, and must not, be her safety net in an acute crisis. That is people: you, 1323, 1669, an ER.
- Have a licensed clinician look at `system-prompt.md` and `safety-plan.md` before she leans on this if you can. It is built carefully, but a real person's safety deserves a second human set of eyes.

Built 2026-05-29.
