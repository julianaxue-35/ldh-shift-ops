# Pick up keeps its urgency - Plan (executed inline)
Spec: ../specs/2026-11-30-pickup-urgency-design.md
1. ldh-shift-ops vets.html handOffItems(): add `tier: LDHLogic.normTier(t.urgency)`. Test: tests/ui (hand-off URL carries tier).
2. ldh-shift-tools sick-injured.html: addOrMergeFromFlag(r) stores `a.tier` ('red_flag'|'urgent', absent = routine, higher wins); groupedListHtml() puts open tiered animals in Emergency then Urgent sections above everything. Test: tests/si-pickup-urgency.test.js. Bump APP_VERSION.
Review focus: older saved animals without a tier; animal already on the list; registered animal leaves its section; routine pick-up never lowers a level; old dashboard link without a tier.
