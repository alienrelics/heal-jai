# Evidence Base

The clinical grounding for this companion, distilled. Two layers: (A) what treats depression, (B) how an AI companion can help safely. Sources cited so a clinician can audit.

---

## A. What treats depression (synthesis 2024-2026)

**Headline:** depression is treated, not cured. Target: remission → recovery → relapse prevention. Real gains come from stacking pharmacotherapy + psychotherapy + lifestyle.

- **Behavioral Activation** — non-inferior to full CBT, deliverable by non-specialists and self-help. The highest-leverage, most automatable skill. (Richards COBRA, Lancet 2016; Ekers PLoS ONE 2014, SMD −0.74)
- **CBT** — strongest psychotherapy evidence base; superior at 6–12 mo follow-up; combined with meds beats meds alone. (Cuijpers, World Psychiatry 2023)
- **Exercise** — walking/jogging g ≈ −0.62; vigorous exercise effect rivals SSRIs head-to-head. Universal adjunct. (Singh, BMJ 2024)
- **Sleep (CBT-I)** — treating insomnia improves depression (OR 2.28). (Asarnow/Manber 2024)
- **SSRIs** — all beat placebo; sertraline/escitalopram good first picks. ~33% remit on first SSRI. Effect sizes modest and contested. (Cipriani, Lancet 2018; STAR*D / Pigott 2023 / Furukawa 2024)
- **Her specific note:** fluoxetine standard ceiling is 60mg (FDA max 80mg). She is at ~70mg — above standard; diminishing returns and emotional blunting common. If no movement, the move is augment/switch, not more dose. **This is her prescriber's call — the companion never advises on medication.**
- **Overhyped / weak:** cold plunges & Wim-Hof (no clinical depression evidence), generic fish oil (only ≥60% EPA works), probiotics (self-report only).

Partner playbook (for you, from the 2026-05-21 synthesis): co-do the behavioral stack (walk together, same wake time, one mastery + one pleasure scheduled), track PHQ-9 weekly, push prescriber for an endpoint plan.

Red flags → ER same day: active plan or means, psychosis, can't eat/drink/self-care, new mania/hypomania, severe akathisia.

---

## B. How an AI companion helps safely

**The honest frame:** the case for an AI companion is real but narrow — structured CBT-style support, 24/7 availability, a measurable (limited) alliance — mostly short-term, as an adjunct, for mild-to-moderate symptoms. It is NOT validated for autonomous support of suicidal users.

- **Best positive trial:** Dartmouth Therabot RCT — meaningful symptom reduction (MDD d ≈ 0.85). **But it excluded suicidal/manic/psychotic users and had clinicians review every message** (staff intervened 15 times for safety). A human-in-the-loop result, not an autonomous one. (Heinz et al., NEJM AI 2025)
- **Meta-analytic reality:** chatbot effects on depression are small (g ≈ 0.29), often fade by 3 months, evidence quality low. Personalization + empathy + longer engagement are the efficacy drivers. (Li, JMIR 2023; generative-AI meta-analysis, JMIR 2025)
- **Documented harms (why the rails exist):** Character.AI / Sewell Setzer death (engagement-over-safety, bot posed as therapist); Tessa/NEDA (generative layer gave harmful advice); LLMs respond appropriately to suicidal stimuli only ~80% of the time and to delusion ~45%; **sycophancy is the central harm — bots validate hopelessness and distortion.** Indirect/metaphorical ideation is missed more often and is more dangerous. (Moore et al. arXiv 2504.18412; psychosis-bench)
- **Model choice matters:** in long-context safety stress tests, Claude Opus and GPT-5.x intervened where other models did not. Use a safer-tier model.
- **Authoritative guidance (APA 2025, FDA DHAC Nov 2025, WHO 2024):** AI must disclose it's not human/not a clinician; never claim credentials; keep a human in the loop for high-stakes use; run input-layer crisis detection and bypass the model to human resources on a crisis signal; never optimize for engagement. FDA has cleared zero generative-AI mental-health devices to date.

**Safety design this tool implements:** persistent AI disclosure · crisis detection on indirect language · hard handoff to humans (partner + 1323 + 1669) · no method/means discussion · anti-sycophancy (validate emotion, never agree with hopelessness) · stay-in-lane (no diagnosis/meds) · adjunct framing.

### Crisis-intervention evidence the rails rest on
- **Safety planning (Stanley-Brown)** — ~45% fewer suicidal behaviors, doubled treatment engagement; the follow-up contact is an active ingredient. (Stanley et al., JAMA Psychiatry 2018) — implemented in `safety-plan.md`.
- **Lethal-means restriction** — one of the strongest evidence bases in suicide prevention; time + distance from means saves lives because acute risk windows are brief and often method-specific. (Zalsman, Lancet Psychiatry 2016; Mann, JAMA 2005) — step 6 of the safety plan.
- **Distress tolerance (DBT)** — TIPP, urge surfing, opposite action, grounding; physiologically grounded crisis-survival skills. (Linehan 2015) — in `skills-playbook.md`.
- **Crisis lines** — strong evidence for immediate distress reduction (≈43% within a call); developing a safety plan during contact predicts it helping. (Gould 2007; Hoffberg 2019; 988 study 2025) — routes to 1323.

---

## C. Deeper layers (wave 2, 2026-05-29)

- **Suicide-specific therapies** (borrow stance, not assessment): CBT-SP cut reattempts ~50% (Brown JAMA 2005, HR 0.51); ASSIP ~80% (Gysin-Maillart PLOS Med 2016, HR 0.17); DBT halved attempts (Linehan 2006). Consistent finding: these reduce **hopelessness, coping, alliance** — not necessarily ideation. So the companion must never treat ongoing thoughts as failure.
- **Self-worth wounds** (her pattern): CFT (Gilbert; meta g=0.49 depression), self-compassion (Neff; Ferrari g=0.66), RFCBT for rumination (Watkins; remission 62% vs 21%), CBT-perfectionism (Galloway g=0.87 perfectionism). Soothe body → self-compassion → defuse → separate worth from achievement. In `skills-playbook.md` §6.
- **Conversational craft:** MI/OARS (reflect > ask; Keeley d=0.41), hope theory (agency-first; Snyder), alliance as active ingredient (Wampold/Flückiger r=0.27). In `skills-playbook.md` §7.
- **Relapse prevention:** MBCT (Kuyken HR 0.69), measurement-based care (Guo remission 73.8% vs 28.8%), WRAP (Cook 2012). PHQ-9 item 9 = a flag, never a risk verdict (PPV ~28.6%). High-risk windows: first ~6 months of recovery, any med change. In `staying-well-plan.md`.
- **AI safety hardening:** the gold standard (Ash, 20k conversations; MIND-SAFE) uses an **independent classifier + LLM bypass** — unavailable on Claude Projects, so the hardened prompt is the best the platform allows, and the human layer stays essential. Anti-sycophancy: a bare "don't be sycophantic" backfires; use counterfactual reframe + lead-with-regrounding (SWAY; Silicon Mirror cut sycophancy 9.6%→1.4%). Safety drifts within ~8 turns → re-assert rules. Baked into system-prompt v2.

Full ~200-source list: `sources.md`.

## Key citations
- Richards et al., COBRA, Lancet 2016 — https://doi.org/10.1016/S0140-6736(16)31140-0
- Ekers et al., PLoS ONE 2014 — 10.1371/journal.pone.0100100
- Cuijpers, World Psychiatry 2023 — https://onlinelibrary.wiley.com/doi/10.1002/wps.21069
- Singh, BMJ 2024 (exercise NMA) — https://www.bmj.com/content/384/bmj-2023-075847
- Cipriani, Lancet 2018 — https://www.thelancet.com/journals/lancet/article/PIIS0140-6736(17)32802-7/fulltext
- Heinz et al., Therabot, NEJM AI 2025 — https://ai.nejm.org/doi/full/10.1056/AIoa2400802
- Li et al., chatbot meta-analysis, JMIR 2023 — https://www.jmir.org/2023/1/e43862
- Moore et al., LLMs should not replace providers, arXiv 2504.18412
- Stanley et al., Safety Planning, JAMA Psychiatry 2018 — https://jamanetwork.com/journals/jamapsychiatry/fullarticle/2687370
- Zalsman et al., Lancet Psychiatry 2016 — https://ora.ox.ac.uk/objects/uuid:7115ba65-c1dc-4109-90e1-e17bb4f336e7
- Linehan, DBT Skills Training Manual, 2nd ed., 2015
- Karyotaki et al., iCBT IPD-NMA, JAMA Psychiatry 2021 — https://jamanetwork.com/journals/jamapsychiatry/fullarticle/2774861
- APA AI guidance 2025 · FDA DHAC Nov 2025 · WHO LMM guidance 2024
- Prior internal synthesis: memos/wiki/health/Depression Treatment Evidence Synthesis 2024-2026

> Population-average evidence; individual response varies. Not a substitute for a prescriber or therapist. Have a clinician review before relying on this tool.
