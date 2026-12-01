# Scaffmate – questions for the owner

These are the construction rules the engine currently has to assume. Each one says what the
app does today. Every assumption is a single labelled setting in `src/engine/rulebook.ts`, so
once you answer, the change is made in one place and every job recalculates. The app shows
the question number (Q1, Q2 …) next to anything that depends on it.

## Most important (these change quantities on most jobs)

**Q1. What does "a 26ft scaffold" measure?**
Is it the board/ledger run end to end, or centre to centre of the end standards?
*Currently:* the length you type is the overall run (boards and ledgers run the full length),
with the end standards set in 50mm from each end. Ledgers and boards are picked to cover the full length.

**Q2. Bay size for each duty, and where the short bay goes.**
An 8ft run in one bay is only possible with 2.4m bays. At general purpose (2.0m) the app gives
two bays. Your 16ft example has three bays, which fits 2.0m bays but not 2.4m. So what duty or bay
size were the 8ft and 16ft examples? Is general purpose 2.0m or 1.8m? When the length doesn't divide
evenly, do you put one short bay at an end (which end – the ladder end?) or space all bays equally?
*Currently:* very light/light 2.4m, general purpose 2.0m, heavy 1.8m. Full bays from the left and one
shorter bay at the right-hand end. If that bay would be under 600mm, it is shared with the bay next to it.
The 8ft regression test is run at light duty so that it comes out as one bay.

**Q3. Standard lengths on 3-lift and taller jobs.**
Your 3-lift examples use 16ft starters with 16ft extensions and 10ft starters with 21ft extensions
(32ft and 31ft, about 9.5m). With a 200mm kicker, 2m lifts and 1.1m for handrails, three lifts only
need 7.3m, so the shortest tubes that reach would be 16+8 and 10+16. A top handrail at about 9.3m
(for example four 2m lifts, or taller lifts) gives exactly your 16+16 / 10+21. What were the lift heights
in those examples? Do you always extend with 21ft and 16ft? How do you make up 4, 5 and 6 lifts?
*Currently:* 16ft and 10ft starters alternate in a checkerboard (every standard's neighbours have the
other starter, so joints are staggered). Then 21ft extensions until the rest fits one tube, then the
shortest tube that reaches. One sleeve per joint. The job is flagged whenever standards are jointed.

**Q4. How high do intermediate inside standards go?**
On the 26ft one-lift job they are 10ft, not 8ft. What decides that? In your 13ft 3-lift example, all
three 16ft starters got 16ft extensions, including the middle inside standard. Does that mean
intermediate inside standards go full height on multi-lift jobs?
*Currently:* the top boarded lift + 500mm (gives 10ft on one 2m lift), on every job.

**Q5. Board-support transoms where boards butt end to end.**
For 2 × 13ft boards on a 26ft run, do you put a transom under each board end at the joint (10 per lift),
or lap the boards over one shared transom (9 per lift)? And how many transoms go under an 8ft board:
3 (about 1.2m apart) or 4 (about 1m apart)?
*Currently:* butt joints with two transoms, and supports about every 1m with a 75mm board overhang.
That gives 5 under a 13ft board (your rule), 4 under an 8ft board and 10 for 13+13.

**Q6. Choosing boards and tubes when nothing fits exactly.**
*Currently:* boards use the fewest boards, then the least overrun, then the most even lengths
(16ft → 8+8, 32ft → 13+13+6). Ledgers and handrails use the fewest tubes, then the least overrun,
then the longest tube first (26ft → 21+5, 23ft → 13+10). A run may overrun by up to 300mm, or by
150mm into a ladder opening. Is that right? For example, would you rather run 13+10+10 than 13+13+6
on 32ft? How far may a ledger stick past the end standard before you add a tube?

**Q7. The kicker boxed handrail and intermediate kicker handrails.**
What exactly is the boxed handrail at the kicker? At what height, and does it clamp to every standard,
including intermediate inside standards? When are "intermediate kicker handrails" needed?
*Currently:* as in your 13ft example: two full-length tubes (inside and outside) plus two stop-end
tubes, with a double at every standard they pass. Intermediate kicker handrails are not added.

**Q8. When is a dropper needed?**
You gave the make-up (one 5ft tube, two doubles, one wrap) but not when to fit one.
*Currently:* one dropper at each stop end on every boarded lift when there are inside boards (the
stop-end toe board runs past the inside standard), plus one at the toe-board end at a front ladder opening.

**Q9. Ledger braces: count, length and fittings.**
*Currently:* braces at pairs 1, 3, 5 … plus the last pair, one brace per lift from the kicker up to
the top lift. Each brace is the diagonal + 100mm at each end (8ft for 38in × 2m). Where the lower end
sits on a boarded lift: swivel at the bottom and double at the top. Otherwise double + double. Is double
+ double right on unboarded lifts and at the kicker? On boarded lifts, should it be double + swivel or
swivel + swivel?

**Q10. Sway (façade) bracing.**
"Every six bays": does that mean one zig-zag line per 6 bays (or part of 6)? One tube per lift across
one bay, or long tubes through several lifts? What fittings?
*Currently:* ceil(bays ÷ 6) lines. Each line is one brace per lift, stepping one bay along each lift,
from the kicker to the top lift (not up to the top handrail), with a swivel at each end.

**Q11. Ladders and the ladder-support tube.**
*Currently:* one ladder from the ground to the landing, plus one between each pair of boarded lifts,
through the hatches. Length is the rise ÷ sin 75° + 1.05m above the landing, rounded up to 3, 4, 5, 6,
7 or 8m (2m rise → 4m ladder; 4.2m → 6m, as in your example). There is one 8ft ladder-support tube at
the ground ladder with two doubles. Is that right? Do the internal ladders need support tubes? Does
stop-end access use one?

**Q12. Handrails and toe boards around the ladder, and inside-board handrails.**
How many short handrails go around a front ladder opening, a stop-end ladder and a hatch, and how
long are they? Which handrails protect the inside boards, and where? With stop-end access, does the
gate replace that end's stop-end handrails and toe board?
*Currently:* short access handrails and inside-board handrails are NOT calculated (flagged on every
job). With stop-end access, the gate replaces that end's stop-end handrails and toe board on the
landing lift. With internal access, the ladder comes up through a hatch in the landing lift and there
is no gate.

**Q13. What goes on an unboarded lift?**
*Currently:* ledgers, structural transoms, ledger braces and sway braces only. No handrails, toe
boards, board-support transoms or boards. If the top lift is unboarded, the standards still reach
that lift + 300mm.

**Q14. Ties.**
How should ties be counted: spacing (you mentioned about 4m), pattern, tie type, and the tubes and
fittings for each type?
*Currently:* ties are NOT designed. A tie count you type is listed as-is, with no tie tubes or
fittings, and every job is flagged.

**Q15. Width and transom length for other board widths.**
*Currently:* 38in (965mm) between rows for 4 outside boards. Other widths are boards × 225mm + 65mm
(5 boards = 1.19m). A transom is 50mm outside + row width + inside boards + 50mm. That gives 5ft for
4 + 2, 6ft for 5 + 2 or 4 + 3, and 8ft for 4 + 4. Is that how you size them?

## Other questions (lower impact, grouped)

16. **Heavy duty boards:** should board supports be closer than about 1m (max 1.2m) on heavy duty? *Currently: the same spacing.*
17. **Joints:** do you use sleeves or spigots (joint pins) for standards and ledgers? *Currently: sleeves for both.* Should ledger joints be kept out of the same bay in adjacent lifts? *Currently the tube order alternates lift to lift; quantities are the same either way.*
18. **Hatch details:** do the shortened hatch boards need an extra support transom at the hatch edge? *Currently: no extra.* Which board positions take the hatch? *Currently: the two outside-platform boards next to the inside standard.* If the end board is too short for a 3ft hatch, the hatch moves to the other end and is flagged.
19. **Toe-board clips and other small fittings:** should toe-board clips be counted? *Currently: not counted.*
20. **Kicker height and handrail allowance:** is 1.1m above the platform the figure you always use for the top of the standards? *Currently: 200mm kicker and 1.1m, both editable.*
21. **Stock:** which board and tube lengths does your yard actually stock? *Currently: tubes 3, 5, 6, 8, 10, 13, 16, 21ft; boards 3, 5, 6, 8, 10, 13ft.*
22. **Rakers:** more than 3 inside boards is flagged as needing rakers and check fittings, which are not calculated. What arrangement do you use?
23. **Corners and returns:** not calculated yet. To add them I need your rules for corner standards, ledger and transom connections at the corner, and how the boards and bracing turn the corner.
24. **The Oxford tower list (§23):** towers are not built yet. Its drawing dimensions would be needed before it could become a test.
