/**
 * THE RULEBOOK
 * ------------
 * Every construction rule the engine applies, in one place, in plain English.
 * Each rule carries a status tag:
 *   - confirmed  : confirmed by the owner (estimating rule or a direct answer from him)
 *   - example    : configuration-specific example the owner taught (the engine generalises it)
 *   - sg4        : NASC SG4:22 "Preventing Falls in Scaffolding Operations", supplied by the
 *                  owner (page = the document's printed page number)
 *   - guidance   : TG20 / industry guidance from a PUBLIC source (TG20 itself is a paid NASC
 *                  publication; these come from published summaries, compliance sheets, HSE and
 *                  NASC guidance). The source URL is on the rule. NOT a claim of TG20 compliance.
 *   - photo      : read from the owner's site photos; awaiting his confirmation of the counts
 *   - assumption : unverified assumption: a labelled default keeps the engine running and the
 *                  output flags it (see QUESTIONS.md)
 * Where guidance and an owner-confirmed rule disagree, the owner's rule is kept and the
 * conflict is flagged.
 *
 * All tunable numbers live in DEFAULTS below. Change a number there and the whole
 * arrangement recalculates; nothing is hardcoded per scaffold size.
 */
import type { Duty, RuleStatus } from './types';

export interface Rule {
  id: string;
  title: string;
  status: RuleStatus;
  /** Section of the handover spec the rule comes from. */
  spec: string;
  text: string;
  /** Question number in QUESTIONS.md, when the rule still needs the owner's answer. */
  question?: string;
  /** Public guidance / SG4 references backing the rule. */
  sources?: string[];
}

/** Public sources used by the guidance rules. */
export const SOURCES = {
  sg4p15: 'SG4:22 (owner-supplied) §4.2 Working platforms, p15 and Fig 17',
  sg4p16: 'SG4:22 (owner-supplied) §4.2, p16',
  sg4p35: 'SG4:22 (owner-supplied) §4.3.4, p35 (additional guardrail for the base lift)',
  sg4p40: 'SG4:22 (owner-supplied) §6 Methods of access and egress, pp39-41 (Figs 66-68)',
  nascPoster: 'https://d37iyw84027v1q.cloudfront.net/Common/WS01_Scaffold_Inspection_Guide_Poster.pdf (Scafftag inspection guide, NASC material reproduced)',
  smartScaffolder: 'https://smartscaffolder.com/help-centre/smart-compliance/independent-compliance-check-module-2/ (summary of TG20:21 Operational Guide §6.2)',
  complianceSheet: 'https://docs.planning.org.uk/20230824/27/RZH29UBCM0P00/cwfgqzkg4gj6ekgw.pdf (published TG20:21 compliance sheet, tied independent)',
  tg20DesignP27: 'https://fliphtml5.com/jgqdh/zrpr/TG20-13_design_guide/27/ (TG20:13 Design Guide §2.1.6–2.1.7, previous edition)',
  tg20OpSlides: 'https://www.safetyaccess.co.uk/wp-content/uploads/2025/04/TG20-Operational-Guide-Rev-000-29-08-24.pdf (TG20:21 Operational Guide overview)',
  hbf: 'https://www.hbf.co.uk/documents/6160/Scaffold_Specification_Rev_2_Final_Draft_for_approval_3rd_October_2014.pdf (HBF scaffold specification §7)',
  taylorWimpey: 'https://www.taylorwimpey.co.uk/-/twdxmedia/Files/Head-Office/Commercial/ScaffoldingFreeStandingLadders.pdf (§5.1.14 TG20:21 inspection points)',
  hseLadders: 'https://www.hse.gov.uk/work-at-height/ladders/securing-ladders-used-for-access.htm',
  smartScaffolderBirdcage: 'https://smartscaffolder.com/help-centre/smart-compliance/internal-birdcage-scaffolding-module-2/ (summary of TG20:21 Operational Guide §13.1, §13.2, Table 13.2)',
  smartScaffolderLoadingBay: 'https://smartscaffolder.com/help-centre/smart-compliance/loading-bay-module-2/ (summary of TG20:21 Operational Guide §12.1, §12.2, §6.10)',
  hseScaffolds: 'https://www.hse.gov.uk/Construction/safetytopics/scaffoldinginfo.htm (HSE, Scaffolds: cantilevers and loading bays)',
  sg25: 'https://www.hbf.co.uk/documents/10412/NASC_SG25-20-Access-and-Egress-from-Scaffolding-FINAL.pdf (NASC SG25:20)',
};

export const RULES: Rule[] = [
  // ---- Geometry -------------------------------------------------------------
  { id: 'G1-run-length', title: 'Run length = whole length', status: 'confirmed', spec: '§5, §8, §14; owner answer',
    text: 'The entered length is the whole length of the scaffold (owner: "the whole length 26ft"): ledgers and boards run end to end. End standards are set in from each end by DEFAULTS.standardSetInMm.' },
  { id: 'G2-bays', title: 'Bays from length and duty', status: 'confirmed', spec: '§5',
    sources: ['nascPoster', 'smartScaffolder'],
    text: 'Bays = standards span ÷ maximum bay length, rounded up. Very light/light 2.4m, general purpose 2.0m, heavy 1.8m (owner\'s estimating defaults). Public TG20 summaries agree: class 3 general purpose 2.0m, class 4 heavy 1.8m.' },
  { id: 'G2b-light-bay-conditions', title: '2.4m bays only when conditions allow', status: 'confirmed', spec: '§5; owner answers 1 Dec 2026 (Q3) and 2 Dec 2026 (t71: follow TG20)',
    sources: ['smartScaffolder', 'complianceSheet'],
    text: 'Owner confirmed the 2.4m conditions, then said to follow TG20 for which coverings count as sheeted. Public TG20:21 Operational Guide §6.2 (Smart Scaffolder summary of that section): load class 1–2 may use 2.4m bays when the top lift is no higher than 10m, there is no more than one inside board, and “the scaffold must not be sheeted, but may be debris-netted” (also façade not permeable and wind factor not over 30; those two are not entered here). The same summary’s cladding list is: unclad; unclad with brick guards; high-permeability debris-netting; sheeting or low-permeability debris-netting (TG20:21 Operational Guide §§6.24–6.25). A published TG20:21 compliance sheet states “Fully or partially clad with high-permeability debris netting” as its own clause, separate from sheeting. So: none or high-permeability debris netting can keep 2.4m bays; sheeting (monoflex, or low-permeability netting) drops bays to 2.0m. Tin or corrugated sheets are not listed in those cladding types: they are treated as sheeting (2.0m) until the owner confirms. A maximum bay you type still overrides. No sheeting, netting or tins are added to the gear list. This is not a TG20 compliance check.' },
  { id: 'G3-equal-bays', title: 'Equal bays', status: 'confirmed', spec: '§5; owner answer 1 Dec 2026 (Q3)',
    text: 'Owner: "just equal the bays out". Number of bays = standards span ÷ maximum bay, rounded up; every bay the same length (no short remainder bay).' },
  { id: 'G4-standard-pairs', title: 'One pair of standards per bay plus one', status: 'confirmed', spec: '§5, §22',
    text: 'On a straight independent run every bay adds a pair of standards (inside + outside): pairs = bays + 1.' },
  { id: 'G5-width', title: 'Width between standard rows', status: 'confirmed', spec: '§9; owner answer 1 Dec 2026 (Q10)',
    text: '38in (965mm) between rows for 4 outside boards; each extra board adds a board width (225mm).' },
  { id: 'G6-lift-levels', title: 'Lift levels', status: 'example', spec: '§6',
    text: 'Kicker lift at 200mm by default (ledgers, transoms and a boxed handrail), optional (owner t80). Lifts at 2m by default, each measured from the level below (from the base when there is no kicker). Every lift height is editable.' },
  { id: 'G7-lift-height-limits', title: 'Lift heights in standard configurations', status: 'guidance', spec: '§6',
    sources: ['nascPoster'],
    text: 'TG20 compliance sheets cover lift heights up to 2.0m, with the base lift up to 2.7m. Taller lifts are flagged as possibly needing a design.' },

  // ---- Standards ------------------------------------------------------------
  { id: 'S1-full-height', title: 'Full-height standards', status: 'example', spec: '§6',
    sources: ['sg4p15'],
    text: 'Outside standards and inside stop-end standards reach the highest guarded lift + 1.1m for handrails (one 2m lift with 200mm kicker = 3.3m → 13ft). Shortest stock tube that is physically long enough. 1.1m leaves room above the 950mm minimum guardrail (SG4:22 p15).' },
  { id: 'S2-inside-stop-end', title: 'Inside stop-end standards full height', status: 'confirmed', spec: '§6, §13, §22',
    text: 'Inside standards at both stop ends go full height for stop-end handrails, inside-board handrails and ladder gates, even when the ladder is at that stop end.' },
  { id: 'S3-intermediate-inside', title: 'Intermediate inside standards', status: 'confirmed', spec: '§6; owner answer 1 Dec 2026 (Q2)',
    text: 'Intermediate inside standards stop 500mm above the highest boarded lift (no handrail on them), e.g. 10ft on a one-lift job. On 3-lift jobs the 16/10 pattern covers every standard. They go full height when an inside guardrail is fixed to the inside standards (based-out inside protection).' },
  { id: 'S4-top-unboarded', title: 'Unboarded top lift', status: 'confirmed', spec: '§6; owner answer 1 Dec 2026 (Q11)',
    sources: ['complianceSheet', 'sg4p15'],
    text: 'An unboarded top lift still carries a single guardrail, so outside and stop-end standards reach that lift + 1.1m. Intermediate inside standards reach it + DEFAULTS.topLiftConnectionMm.' },
  { id: 'S5-three-lift-pattern', title: '3-lift standards: 16/10 with the opposite on top', status: 'confirmed', spec: '§6; owner answer',
    text: 'Owner: "3 lifts 16 10 16 / 10 16 10 with the opposite on top". Starters alternate 16ft/10ft along each row and are opposite between the rows (checkerboard). A 10ft goes on each 16ft starter and a 16ft on each 10ft starter: every standard is 26ft and neighbouring joints are 6ft apart. Applies to every standard on a 3-lift job, provided 26ft reaches the required height.' },
  { id: 'S5b-stagger-general', title: 'Jointed standards (not 3 lifts)', status: 'confirmed', spec: '§6; owner answer 1 Dec 2026 (Q1)',
    text: 'Owner confirmed: 4+ lifts (and any other jointed job) use the same checkerboard of 16ft/10ft starters, then 21ft extensions until the rest fits one tube, then the shortest tube that reaches. At four 2m lifts this gives 16+16 and 10+21.' },
  { id: 'S6-standard-joint', title: 'Standard joint connection', status: 'guidance', spec: '§6',
    sources: ['taylorWimpey'],
    text: 'Each joint in a standard uses one load-bearing sleeve coupler; joints are staggered between lifts and bays.' },

  // ---- Kicker ---------------------------------------------------------------
  { id: 'K1-base', title: 'Base plate and sole board per standard', status: 'confirmed', spec: '§7, §19, §20',
    text: 'One base plate and one sole board for each standard position.' },
  { id: 'K2-kicker-ledgers', title: 'Kicker ledgers', status: 'confirmed', spec: '§7, §20',
    text: 'Inside and outside kicker ledgers along the full run.' },
  { id: 'K3-kicker-transoms', title: 'Kicker structural transoms', status: 'confirmed', spec: '§7, §20',
    text: 'One structural transom per standard pair at kicker level.' },
  { id: 'K4-boxed-handrail', title: 'Kicker boxed handrail (base-lift guardrail)', status: 'confirmed', spec: '§7, §20; owner answer 1 Dec 2026 (Q4)',
    sources: ['sg4p35'],
    text: 'Owner confirmed: the kicker boxed handrail is the extra base-lift guardrail (SG4:22 §4.3.4, p35), for protection while standing on the ground. Two longitudinal tubes (full run) and two stop-end tubes, a double at every standard they pass.' },
  { id: 'K5-no-temp-kicker-boards', title: 'No temporary kicker boards', status: 'confirmed', spec: '§7',
    text: 'Temporary kicker boards are reused on the first boarded lift, so they are never counted, listed or warned about.' },

  // ---- Lifts ----------------------------------------------------------------
  { id: 'L1-ledgers', title: 'Ledgers every lift', status: 'confirmed', spec: '§8, §20',
    text: 'Inside and outside ledgers along the full run at every lift, from stock combinations (26ft → 21ft + 5ft).' },
  { id: 'L2-ledger-doubles', title: 'Double per ledger connection', status: 'confirmed', spec: '§8',
    text: 'Each ledger connection to a standard needs one double (right-angle coupler).' },
  { id: 'L3-structural-transoms', title: 'Structural transoms', status: 'confirmed', spec: '§9, §20',
    sources: ['tg20DesignP27', 'tg20OpSlides'],
    text: 'One structural transom per standard pair per lift, beneath the ledgers, one double at the inside and one at the outside connection. Guidance describes the same layout: structural transoms with right-angle couplers below the ledgers, board transoms on the ledgers with putlog couplers.' },
  { id: 'L4-transom-length', title: 'Transom length', status: 'confirmed', spec: '§9; owner answer 1 Dec 2026 (Q10)',
    text: 'Transoms span 50mm outside projection + row spacing + inside boards + 50mm (38in + 2 inside boards → 5ft).' },
  { id: 'L5-unboarded-lift', title: 'Unboarded lift content', status: 'confirmed', spec: '§15; owner answer 1 Dec 2026 (Q11)',
    sources: ['complianceSheet', 'sg4p15'],
    text: 'An unboarded lift gets ledgers, structural transoms, bracing and a single guardrail (no boards, board transoms or toe boards), plus a single inside guardrail when the gap to the building is over 225mm.' },
  { id: 'L6-tube-joints', title: 'Joints in longitudinal tubes', status: 'guidance', spec: '§8',
    sources: ['taylorWimpey'],
    text: 'Where a ledger or handrail run uses more than one tube, each joint has one sleeve coupler. Tube order alternates lift to lift so ledger joints are staggered between lifts and bays.' },
  { id: 'L7-tube-selection', title: 'Longitudinal tube stock selection', status: 'confirmed', spec: '§8, §12; owner answer 1 Dec 2026',
    text: 'Fewest tubes that physically reach; then least overrun; then longest tube first (26ft → 21+5; 23ft handrail → 13+10, never 21 + an overrun into the ladder opening). Owner confirmed; any overhang is evened out on site, so quantities do not change.' },

  // ---- Boards ---------------------------------------------------------------
  { id: 'B1-board-support', title: 'Board-support transoms', status: 'confirmed', spec: '§10, §20',
    sources: ['sg4p16', 'tg20DesignP27', 'nascPoster'],
    text: 'Separate from structural transoms; two wraps (putlog couplers) each. Owner: about 1m apart (a 13ft board gets 5). Guidance maximum for 38mm boards: 1.2m for load classes 1–3 (SG4:22 p16) and 0.9m for heavy duty (class 4). Board overhang 50–150mm (SG4:22 p16).' },
  { id: 'B2-butt-joints', title: 'Supports at board joints', status: 'sg4', spec: '§10, §14',
    sources: ['sg4p16'],
    text: 'Every board end needs at least 50mm overhang past its own support (SG4:22 p16), so where boards butt end to end each board end gets its own support transom (two at a joint).' },
  { id: 'B3-board-selection', title: 'Board stock selection', status: 'confirmed', spec: '§14; owner answer 1 Dec 2026',
    text: 'Fewest boards that cover the run, then least overrun, then the most even lengths (13ft → 13; 16ft → 8+8 not 13+5; 26ft → 13+13). Owner confirmed (fewest first, overhang evened out on site).' },
  { id: 'B4-platform-boards', title: 'Platform boards', status: 'confirmed', spec: '§14, §19, §20',
    sources: ['sg4p16'],
    text: 'Every boarded lift: one board run per longitudinal board position (outside boards + inside boards). The platform is fully boarded without gaps (SG4:22 p16).' },
  { id: 'B5-outside-toe-board', title: 'Outside toe board', status: 'confirmed', spec: '§14, §19, §20',
    sources: ['sg4p15'],
    text: 'One outside toe-board run per boarded lift, shortened by the ladder opening where the front ladder lands (13ft run → 10ft). Toe boards at least 150mm high (SG4:22 Fig 17).' },
  { id: 'B6-stop-end-toe-boards', title: 'Stop-end toe boards', status: 'confirmed', spec: '§13, §19, §20',
    text: 'One stop-end toe board at each end of every boarded lift, long enough for the full platform width (5ft for 38in + 2 inside boards).' },
  { id: 'B7-hatch', title: 'Ladder hatch boards', status: 'confirmed', spec: '§16, §19, §20',
    sources: ['sg4p16', 'sg4p40'],
    text: 'Each boarded lift the ladder passes up through: two full-length boards in the end board length are replaced (not added to) by short boards covering the remaining length after the 3ft opening, rounded up to stock, never undersized (owner t117: no 10ft boards for the ladder gap; 8ft → 5ft, 13ft → 5ft + 5ft, not 10ft). Hatches alternate ends. Ladder traps must be protected (SG4:22 p16, Fig 67).' },
  { id: 'B8-brc', title: 'BRCs (board retaining clips)', status: 'confirmed', spec: '§16; owner answer 1 Dec 2026 (t12)',
    text: 'Owner: "a BRC (board clip) needs 1 every 2 as long as the board is shorter than 13. 13 don\'t need BRC". On each boarded lift, count the platform boards (outside and inside, including the shortened hatch boards) shorter than 13ft: BRCs = that count ÷ 2, rounded up. 13ft boards get none. Toe boards are not counted here; they get wraps (B9).' },
  { id: 'B9-toe-board-clips', title: 'Toe-board fixings (wraps)', status: 'confirmed', spec: '§14; owner t117 (supersedes 1 Dec 2026 clip rule)',
    text: 'Owner t117: toe-board fixings "are just wraps", not toe-board clips. Every toe board on every boarded lift (outside, stop-end and the little sole board behind the ladder, any length) gets 2 wraps (the same 2-every-1-board count as before). A dropper already has its own wrap to the toe board (H4 / A10); that wrap is in addition to these two. Open question: whether a dropper wrap should count as one of the two.' },

  // ---- Handrails ------------------------------------------------------------
  { id: 'H1-outside-handrails', title: 'Outside double guardrails', status: 'confirmed', spec: '§12, §20',
    sources: ['sg4p15'],
    text: 'Each boarded lift: main guardrail and intermediate guardrail along the outside, each a full run less any front ladder opening (13ft with 3ft opening → two 10ft). SG4:22 p15: main guardrail at least 950mm above the platform, no gap over 470mm.' },
  { id: 'H1b-single-guardrail', title: 'Single guardrail on unboarded lifts', status: 'confirmed', spec: '§12; owner answer 1 Dec 2026 (Q11)',
    sources: ['complianceSheet', 'sg4p15'],
    text: 'Unboarded lifts: one guardrail along the outside and across both stop ends, fixed with a double at each standard. Owner: "yes but would need an inside handrail if gap from building is bigger than 225".' },
  { id: 'H2-handrail-doubles', title: 'Handrail fittings', status: 'assumption', spec: '§12',
    text: 'Handrails fix to each standard they pass with one double.' },
  { id: 'H3-stop-end-handrails', title: 'Stop-end handrails', status: 'confirmed', spec: '§12, §13',
    sources: ['sg4p16'],
    text: 'Each boarded lift: main and intermediate guardrail across both stop ends (double guardrails including stop-ends, SG4:22 p16), long enough for the full platform width, one double at each standard.' },
  { id: 'H4-droppers', title: 'Toe-board droppers', status: 'confirmed', spec: '§13; owner answer 1 Dec 2026 (Q5)',
    text: 'Owner: "all toe boards need 2 uprights or droppers on them, so can be fixed each end". Every toe-board end that does not land at a standard (within 150mm) gets a dropper: one 5ft tube, two doubles (to the main and intermediate guardrail), one wrap (to the toe board). Two toe boards butting at the same point share one dropper.' },
  { id: 'H5-inside-guardrail', title: 'Inside guardrail (gap to building over 225mm)', status: 'confirmed', spec: '§12, §13; owner answer 1 Dec 2026 (Q6, Q11)',
    sources: ['sg4p15'],
    text: 'When the gap to the building is over 225mm (SG4:22 p15), every boarded lift gets a main and intermediate inside guardrail; unboarded lifts a single one — unless the user chooses None, in which case no inside guardrail is added. Owner: they "come off each stop end" (default: along the inside board edge, joined to the stop-end guardrails with a double each end, sleeves at joints), or "base it out so it didn\'t have inside boards and fix to inside uprights" (option: a double at every inside standard). A third option, None, skips the inside rail (owner t50/t51).' },
  { id: 'H6-kicker-intermediate', title: 'Advance guardrail after the kicker lift', status: 'confirmed', spec: '§7, §12; owner answer 1 Dec 2026 (follow-up 5)',
    sources: ['sg4p35'],
    text: 'Owner: "after the kicker lift ... It needs to block you and use scaff steps to put the advance handrail in". No intermediate handrail is added at the kicker lift: the kicker boxed handrail blocks you, and the next lift\'s guardrails go in first as an advance guardrail, fitted from scaff steps. Those guardrails are already counted on lift 1 (H1/H3), so nothing extra in tube or fittings.' },
  { id: 'H6b-scaff-steps', title: 'Scaff steps for the advance guardrail', status: 'confirmed', spec: 'owner answers 1 Dec 2026 (follow-up 5, t15)',
    text: 'Owner: "use scaff steps to put the advance handrail in" and "scaff steps doesn\'t need a number, just a tick box". A yes/no tick box (ticked by default). When ticked the gear list shows "Scaff steps" with a tick and no quantity.' },

  // ---- Bracing --------------------------------------------------------------
  { id: 'BR1-ledger-brace-positions', title: 'Ledger brace positions', status: 'confirmed', spec: '§11',
    sources: ['tg20DesignP27', 'complianceSheet', 'taylorWimpey'],
    text: 'Ledger braces at standard pair 1, 3, 5 … and the final pair, in every lift (kicker to top lift; not up to the top handrail). Guidance: alternate pairs of standards including the end standards, in all lifts.' },
  { id: 'BR2-ledger-brace-fittings', title: 'Ledger brace fittings', status: 'guidance', spec: '§11',
    sources: ['tg20DesignP27'],
    text: 'Owner (2 Dec 2026): a double/swivel brace has the double at the top on the ledger and the swivel at the bottom on the upright, close to the boards. Swivel/swivel and (on unboarded lifts) double/double are also offered. Sway braces stay swivel/swivel. Guidance also allows braces on boarded lifts to go to the standards with swivels, clear of the toe board.' },
  { id: 'BR3-sway', title: 'Façade (sway) bracing, zig-zag', status: 'confirmed', spec: '§11; owner answer 1 Dec 2026 (Q12)',
    sources: ['complianceSheet', 'taylorWimpey', 'hbf', 'tg20DesignP27'],
    text: 'Façade bracing every six bays, every lift, up to the top lift, in a zig-zag (owner): within a bay, the brace direction alternates lift by lift so consecutive braces meet at the same node. Swivel to the outside standards (guidance: within 300mm of the nodes).' },
  { id: 'BR4-brace-length', title: 'Brace tube length', status: 'assumption', spec: '§11',
    text: 'Brace length = diagonal of the braced panel + 100mm each end for the fittings (fixed within 300mm of the node); shortest stock tube that reaches.' },

  // ---- Access ---------------------------------------------------------------
  { id: 'A1-landing', title: 'Ladder landing', status: 'confirmed', spec: '§15',
    text: 'The ground ladder lands on the lowest boarded lift. A bypassed unboarded lift gets no gate.' },
  { id: 'A2-gate', title: 'Ladder gates', status: 'confirmed', spec: '§15',
    sources: ['sg4p40', 'hseLadders', 'sg25'],
    text: 'One self-closing gate per designated ladder access point (not per bay), including a front or stop-end ladder up to a higher lift (owner 2 Dec 2026). Hatch access through a boarded lift has no gate.' },
  { id: 'A3-front-opening', title: 'Front ladder opening', status: 'example', spec: '§12, §15',
    sources: ['sg4p16'],
    text: 'Front access leaves a nominal 3ft opening in the outside handrails and toe board at one end of the run on each lift that has a front ladder (gaps in guardrails only at an access point, kept as small as practicable).' },
  { id: 'A4-stop-end-access', title: 'Stop-end ladder access', status: 'confirmed', spec: '§15; owner answer 1 Dec 2026 (Q6)',
    text: 'Stop-end access: at the landing lift the gate replaces that end\'s stop-end handrails and toe board; the full-height inside stop-end standard is kept; the ladder still gets its halo and the small inside handrail behind it.' },
  { id: 'A5-internal-access', title: 'Internal ladder access', status: 'confirmed', spec: '§15; owner answer 1 Dec 2026 (Q6)',
    sources: ['sg4p40'],
    text: 'Internal access: the ground ladder comes up through a hatch in the landing lift. Owner: hatches go onto the boarded lift, so no extra handrail; no front opening, no gate.' },
  { id: 'A6-ladders', title: 'Ladder lengths', status: 'guidance', spec: '§15',
    sources: ['hseLadders', 'sg25'],
    text: 'One ladder from ground to the landing and one between each pair of boarded lifts above. Length = rise ÷ sin 75° (1 in 4) + 1.0m above the landing for a handhold, next stock size up (stock sizes 3–8m assumed).' },
  { id: 'A6b-ladder-limits', title: 'Ladder run limits', status: 'guidance', spec: '§15',
    sources: ['sg25'],
    text: 'NASC SG25: external ladders only to the first and second lift (max 4.7m); internal ladders max three lifts (6m) between rest platforms; access points no more than 30m apart. Exceeding these is flagged.' },
  { id: 'A7-ladder-support', title: 'Ladder-support tube', status: 'confirmed', spec: '§20; owner answer 1 Dec 2026',
    text: 'Owner: \"yes if it\'s from the ground. After that it just sits on handrail\". Only the ground ladder gets one 8ft ladder-support tube, fixed with two doubles; ladders between lifts rest on the handrail.' },
  { id: 'A8-hatch-unit', title: 'Ladder hatch openings', status: 'confirmed', spec: '§16',
    text: 'One hatch opening in each boarded lift the ladder passes up through, alternating ends.' },
  { id: 'A9-halo', title: 'Ladder halo', status: 'photo', spec: '§12, §15; owner photos + answer 1 Dec 2026', question: 'Q1',
    sources: ['sg4p40'],
    text: 'Owner: "ladders need halos round them" and "halo position depends on where the ladder\'s going". The halo is set out from the ladder position. Make-up read from his photos: a three-sided box of guardrail tubes round the ladder top at main and intermediate guardrail height, open on the platform side where the gate is. Front ladder (left or right end): the front tube runs parallel to the face, across the ladder (opening + 150mm each side); the two returns come back to the outside guardrail line (600mm out + 50mm each end); doubles: return to the outside end standard, two corners, return to the outside guardrail at the opening edge. Stop-end ladder: the halo sits off the stop end; the front tube runs across the stop end and must reach both end standards (the larger of opening + 2 × 150mm and row spacing + 2 × 50mm); the returns fix to the outside and the inside end standard. 4 doubles per height, 8 per halo. Through-lift (internal) ladder: no halo; it goes through a hatch (A8). Returns shorter than any stock tube are butts.' },
  { id: 'A10-ladder-inside-rail', title: 'Inside handrails, sole board and dropper behind the ladder', status: 'confirmed', spec: '§12, §15; owner answers + side-ladder photo 1 Dec 2026 (t10, t16, t18, t20, t21)',
    text: 'Owner: "always 2 handrails, and a little sole board and dropper behind the ladder", "little gap gets toe board", and (side-ladder photo) the short upright behind the ladder "is a dropper". Applies only where the gap behind the ladder is otherwise open: a stop-end ladder (the stop end is open for it). With inside boards, at the ladder landing: a main and an intermediate inside handrail behind the ladder, each the shortest stock covering the ladder opening + 300mm, from the corner (stop-end) upright to the dropper, with a double at each end (4 doubles). One dropper (5ft tube; the two far-end doubles fix it) with 1 wrap for the little sole board, which is a toe board with 2 toe-board clips (B9). Owner (t20, t21): a front ladder in the end bay needs none of this. The stop-end handrails close the gap, and "no dropper, it will be on both stop end uprights (pair 1)": the toe board there fixes to the inside and outside stop-end uprights. Not added where a full inside guardrail already runs along that lift. (The app has no front ladder in a middle bay yet.)' },

  // ---- Birdcage (public TG20:21 material only, no compliance claim) -----------------
  { id: 'BC1-bays', title: 'Birdcage bays by duty, both directions', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §1',
    sources: ['tg20OpSlides', 'smartScaffolderBirdcage'],
    text: 'Maximum bay, in both directions: light (0.75 kN/m², load class 1) 2.1m × 2.1m with 9 boards; general purpose (1.5, class 2) 1.9m × 1.9m with 8 boards; heavy (2.0, class 3) 1.7m × 1.7m with 7 boards. No class above heavy for a birdcage. The length and the width are each split into equal bays no longer than the maximum, so no bay is oversize. A standard stands at every grid point. Very light duty uses load class 1.' },
  { id: 'BC2-lifts', title: 'Birdcage lift heights', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §2',
    sources: ['tg20OpSlides', 'smartScaffolderBirdcage'],
    text: 'First lift up to 2.5m, every lift above it 2.0m at most (Operational Guide §13.2). A taller lift is flagged, not changed.' },
  { id: 'BC3-plan-limit', title: 'Birdcage plan limit', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §1',
    sources: ['smartScaffolderBirdcage'],
    text: 'The public checker limits the plan to 20m in each direction. Over that is flagged (a design is needed).' },
  { id: 'BC4-foot-lift', title: 'Foot lift on a single-lift birdcage', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §2',
    sources: ['tg20OpSlides', 'smartScaffolderBirdcage'],
    text: 'A foot lift is required for every single-lift birdcage. The app treats the base (kicker) lift as the foot lift: ledgers and principal transoms at the base, no guardrails (nobody works there). A single-lift birdcage always gets it; with two or more lifts it is optional.' },
  { id: 'BC5-ledgers-transoms', title: 'Birdcage ledgers and principal transoms', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §4',
    sources: ['tg20OpSlides'],
    text: 'Every lift: a ledger along the length on every grid line, fixed to each standard with a right-angle coupler (double), and a principal transom across the width on every grid line, below the ledgers, also on a double at each standard. Runs longer than 21ft are jointed with sleeves.' },
  { id: 'BC6-boarded-lifts', title: 'Which lifts are boarded', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §2',
    sources: ['tg20OpSlides', 'smartScaffolderBirdcage'],
    text: 'Top lift only; top lift plus one perimeter lift (needs at least 2 lifts); or every lift fully boarded. Platform boards cover the whole plan with no gaps: rows = the width between the outer standards ÷ 225mm, rounded up. Board-support transoms and board joints use the existing board rules (B1-B4, B8); board transoms sit on the ledgers on putlog couplers (wraps). Lifts that are not boarded get ledgers and principal transoms only.' },
  { id: 'BC7-perimeter-guardrails', title: 'Guardrails and toe boards round the perimeter', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §5',
    sources: ['sg4p15', 'sg4p16'],
    text: 'Every boarded lift (and the perimeter lift) gets a main and an intermediate guardrail on all four sides, a double at each standard on each side, and a toe board on all four sides. The app\'s existing rules are used for droppers (H4) and toe-board clips (B9). The standards go 1.1m above the top lift.' },
  { id: 'BC8-not-calculated', title: 'Birdcage items not calculated', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §3-§5',
    sources: ['tg20OpSlides', 'smartScaffolderBirdcage'],
    text: 'The public TG20 material does not give the bracing pattern, tie spacing, butting detail, maximum heights, free-standing height-to-base ratio, access (ladders, landings, hatches), the board layout of a perimeter lift, or the limits for an outside birdcage. They are on the TG20 compliance sheet or need a design. The app flags them and counts none of them.' },
  { id: 'BC9-loading', title: 'Birdcage loading', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §2',
    sources: ['tg20OpSlides', 'smartScaffolderBirdcage'],
    text: 'One lift may carry the full duty load, plus either a second lift at 50% load or, with perimeter boarding, one perimeter lift. A note, not a count.' },
  { id: 'BC10-location-stability', title: 'Birdcage location and stability', status: 'guidance', spec: 'owner t93; rules-research/birdcage.md §3',
    sources: ['tg20OpSlides', 'smartScaffolderBirdcage'],
    text: 'Inside (not exposed to wind) or outside; free-standing, tied or securely butted, and one can differ from the other direction (Operational Guide §13.1). The public checker covers inside birdcages only; the outside limits are not published. Ties and butting are flagged, not counted.' },

  // ---- Hop-ups, cantilevers, loading bays, staircases -----------------------------
  { id: 'HU1-hop-up', title: 'Hop-up counted as a lift of its own length', status: 'confirmed', spec: 'owner t101',
    sources: ['smartScaffolder'],
    text: 'Owner: a hop-up is added like a lift. Where it sits above the top lift does not matter, only its length. A hop-up is the same as a lift, just shorter. Each hop-up is counted with the Independent rules as one extra boarded lift of its own length (standards one lift high plus the guardrail height, ledgers, transoms, board supports, boards, guardrails, toe boards, braces), with no base plates, sole boards, kicker, ladder or ties of its own. It is shorter than the run. Its standards, ledgers and the rest are counted in the gear list; it is not drawn in the sketches. Not the §6.18 inside-board bracket (that is a different item, not counted).' },
  { id: 'CT1-cantilever-kinds', title: 'Cantilever: four kinds', status: 'guidance', spec: 'owner t101; rules-research/cantilever.md',
    sources: ['smartScaffolder', 'hseScaffolds'],
    text: 'Owner: all four kinds are a choice: hop-ups, 5-board inner cantilever, fan, full cantilever scaffold. Hop-ups, the inner cantilever and the fan are counted on the Independent rules; the full cantilever scaffold is design needed and no gear is counted.' },
  { id: 'CT2-inner-cantilever', title: 'Single-lift inner cantilever platform, up to 5 boards', status: 'guidance', spec: 'rules-research/cantilever.md §2',
    sources: ['smartScaffolder'],
    text: 'A single-lift inner cantilever platform up to 5 boards wide may be provided on a tied independent (Operational Guide §6.19). Counted as the inside boards of the Independent (up to 5), with the extended structural transoms. The supporting tubes, rakers and couplers are not in the public material: not calculated, needs a design. It is single-lift: more than one boarded lift is flagged.' },
  { id: 'CT3-fan', title: 'Light-duty cantilever protection fan', status: 'guidance', spec: 'rules-research/cantilever.md §3',
    sources: ['smartScaffolder'],
    text: 'A light-duty cantilever protection fan can be fitted at a specified lift of a tied independent (Operational Guide §10.5). The public material gives no fan reach, tubes or fittings, so the fan is not calculated; the independent it fits to is counted.' },
  { id: 'CT4-full-cantilever', title: 'Full cantilever scaffold: design needed', status: 'guidance', spec: 'owner t101; rules-research/cantilever.md §4',
    sources: ['hseScaffolds'],
    text: 'HSE: cantilevered scaffolds normally need a bespoke design (TG20:21 covers only a limited range). No gear is counted: it is worked out from the drawing.' },
  { id: 'ST1-staircase-design', title: 'Staircase: design needed', status: 'confirmed', spec: 'owner t102, t103',
    text: 'Owner: every staircase is by design and cannot be calculated until the drawing is seen. No gear is counted for a staircase. It is worked out from the drawing.' },
  { id: 'LB1-width-bays', title: 'Loading bay width: 8 or 10 boards', status: 'guidance', spec: 'owner t101; rules-research/loading-bay.md §1',
    sources: ['tg20OpSlides', 'smartScaffolderLoadingBay'],
    text: 'Compliance sheets cover loading bays 8 or 10 boards wide: two bays wide, 6 + 2 boards (8), or three bays wide, 3 + 4 + 3 boards (10). The platform has exactly 8 or 10 board rows. The distance between standards in a bay of b boards is b × 225mm + the same 65mm clearance as G5 (an assumption: TG20 does not give the row spacing). Maximum load 10 kN/m² (§12.2).' },
  { id: 'LB2-with-beams', title: 'Loading bay with beams', status: 'guidance', spec: 'owner t101; rules-research/loading-bay.md §2',
    sources: ['tg20OpSlides', 'smartScaffolderLoadingBay'],
    text: 'With beams the tower is attached to a tied independent and its bay length may be shorter than the independent\'s. The public material gives no bay length or beam details, so the number of bays is entered by the user and the beams, double standards and their fittings are not calculated.' },
  { id: 'LB3-without-beams', title: 'Loading bay without beams: four bays of 0.9m', status: 'guidance', spec: 'owner t101; rules-research/loading-bay.md §2',
    sources: ['tg20OpSlides', 'smartScaffolderLoadingBay'],
    text: 'Without beams the tower is four bays of at most 0.9m along its length, erected with staggered standards, class B couplers tight against each other, supplementary couplers above the puncheon and below the standard, and maximum load signs. Four equal bays are counted. The supplementary couplers are not counted (how many is not stated).' },
  { id: 'LB4-foot-lift', title: 'Loading bay foot lift and double sole boards', status: 'guidance', spec: 'rules-research/loading-bay.md §3',
    sources: ['tg20OpSlides', 'smartScaffolderLoadingBay'],
    text: 'A foot lift is part of a compliant loading bay (§12.1 / §6.10), so it is always counted (ledgers and transoms at the base). Double sole boards or sleepers under every base plate: two sole boards per base plate.' },
  { id: 'LB5-transoms', title: 'Loading bay structural transoms and board transoms', status: 'guidance', spec: 'rules-research/loading-bay.md §3',
    sources: ['tg20OpSlides', 'smartScaffolderLoadingBay'],
    text: 'Structural transoms at every intersection (every standard column, every lift). Board-bearing transoms on the platform lift at 300mm maximum spacing (the 400mm in a contractor specification is not used).' },
  { id: 'LB6-bracing', title: 'Loading bay ledger bracing', status: 'guidance', spec: 'rules-research/loading-bay.md §3',
    sources: ['tg20OpSlides', 'smartScaffolderLoadingBay'],
    text: 'Façade and ledger bracing at every frame, to full height. Counted: one ledger brace in every bay across the width, at every frame (standard column), in every lift above the foot lift, tube stock from the diagonal plus the Independent brace end allowance, fittings as BR2. Façade bracing and plan bracing below the loading platform are not calculated: where the diagonals go is not in the public material.' },
  { id: 'LB7-not-calculated', title: 'Loading bay items not calculated', status: 'guidance', spec: 'rules-research/loading-bay.md §3-§5',
    sources: ['tg20OpSlides', 'smartScaffolderLoadingBay', 'hseScaffolds'],
    text: 'Not counted because the public material does not give them: ties (end standards at alternate lifts as a minimum, the checker works out more), façade bracing, plan bracing under the platform, beams and double standards, supplementary couplers, access, the loading gate, maximum safe height. A complex loading bay needs a design (HSE). The tower is not clad.' },
  { id: 'LB8-platform', title: 'Loading bay platform lift', status: 'guidance', spec: 'owner t101; rules-research/loading-bay.md §3',
    sources: ['tg20OpSlides'],
    text: 'One loading platform lift (default the top lift) is boarded across its full 8 or 10 boards with guardrails and toe boards on all four sides. Other lifts have ledgers and structural transoms only. The loading gate is not in the public material and is not counted: the front guardrail is counted as a full run.' },

  // ---- Other ----------------------------------------------------------------
  { id: 'T1-ties', title: 'Tie positions', status: 'guidance', spec: '§18',
    sources: ['hbf', 'complianceSheet'],
    text: 'Estimate of tie POSITIONS using public minimums: alternate lifts plus the top lift (no more than 4m apart vertically, first within 3m of the base), at the ledger-braced (alternate) pairs. The actual pattern comes from the compliance sheet or a design. A tie count you type replaces the estimate.' },
  { id: 'T2-anchor-tie', title: 'Anchor tie make-up', status: 'confirmed', spec: '§18; owner answers 1 Dec 2026 (Q7, follow-up 6, correction t14); owner t120',
    text: 'Owner: "it is a structural transom not a transom. A structural tranny can come off the upright or the ledger on doubles and that\'s what the tie connects to, not a tranny for boards on wraps". Per tie: one anchor (rawl plug/anchor), plus one separate structural transom tube, the shortest stock reaching from 50mm outside the outside row to the wall (row spacing + inside boards + gap to building, never undersized), plus two doubles. Off the ledgers the two doubles go under the inside and outside ledgers; off the uprights they go on the inside and outside standards, and the tube is longer by DEFAULTS.tieUprightExtraMm (a tail past the outside upright for the coupler). Owner t120 (at a foot / ~300mm gap, 4+2): 6ft off the ledgers, 7ft (not 6.5, and not 8ft) off the uprights. 7ft is in the tie-tube stock only, not the general tube list, so a length just over 6ft does not jump to 8ft. The lift\'s own transoms are not used or lengthened.' },
  { id: 'R1-rakers', title: 'Raker trigger', status: 'example', spec: '§17',
    sources: ['tg20OpSlides'],
    text: 'More than three inside boards: rakers and check fittings may be needed. Flagged for design, not calculated. TG20:21 compliance sheets cover up to 3 inside boards.' },
  { id: 'X1-extras', title: 'User-selected equipment', status: 'confirmed', spec: '§24',
    text: 'Additional equipment the user ticks (including scaff steps) is listed with a tick and no quantity.' },
  { id: 'X2-loading', title: 'Loading quantities', status: 'confirmed', spec: '§24; owner t52',
    text: 'Owner: "always to the next 0 so 15 into 20 but if it\'s on a 0 e.g. 10 round up to 15". The loading (order) quantity is shown separately and never used as the calculated count. Every gear-list line except tick-box items (scaff steps and ticked additional equipment) and except ladders, ladder gates and hatches (owner: those stay at the exact calculated count): if the count is not a multiple of 10, round up to the next multiple of 10 (13 → 20, 15 → 20); if it is already a multiple of 10 and greater than 0, add 5 (10 → 15, 20 → 25). 0 stays 0. Never reduces a count. Anchor ties, base plates and sole boards still round.' },
];

export const RULE_BY_ID: Record<string, Rule> = Object.fromEntries(RULES.map((r) => [r.id, r]));

export interface BraceFittings {
  lower: 'double' | 'swivel';
  upper: 'double' | 'swivel';
}

/** Tunable numbers. Each is linked to the rule that uses it. */
export const DEFAULTS = {
  // Stock (feet). Physical length = feet × 304.8mm.
  tubeStockFt: [3, 4, 5, 6, 8, 10, 13, 16, 21], // owner's stock list (Q14)
  boardStockFt: [3, 5, 6, 8, 10, 13],

  // Geometry
  boardWidthMm: 225, // standard UK scaffold board width
  rowSpacingClearanceMm: 65, // 4 × 225 + 65 = 965mm = 38in (G5)
  standardSetInMm: 50, // G1
  maxBayMm: { 'very-light': 2400, light: 2400, general: 2000, heavy: 1800 } as Record<Duty, number>, // G2
  lightBayGuidance: { maxTopLiftMm: 10000, maxInsideBoards: 1, fallbackMm: 2000 }, // G2b
  kickerHeightMm: 200, // G6
  liftHeightMm: 2000, // G6
  maxLiftHeightMm: 2000, // G7
  maxBaseLiftMm: 2700, // G7

  // Standards
  handrailAllowanceMm: 1100, // S1
  intermediateInsideProjectionMm: 500, // S3
  topLiftConnectionMm: 300, // S4
  staggerStarterFt: { a: 16, b: 10 }, // S5 / S5b
  threeLiftPatternFt: { a: [16, 10], b: [10, 16] }, // S5 (owner)
  standardJoint: 'sleeve' as 'sleeve' | 'spigot', // S6
  minJointStaggerMm: 900, // checked by tests

  // Longitudinal tubes
  maxTubeOverrunMm: 300, // L7
  maxOpeningIntrusionMm: 150, // L7
  transomProjectionMm: 50, // L4

  // Boards
  boardOverhangMm: 75, // B1: 50–150mm (SG4:22 p16)
  boardSupportTargetMm: { 'very-light': 1000, light: 1000, general: 1000, heavy: 900 } as Record<Duty, number>, // B1
  boardSupportMaxMm: { 'very-light': 1200, light: 1200, general: 1200, heavy: 900 } as Record<Duty, number>, // B1
  hatchOpeningFt: 3, // B7
  hatchBoardsPerHatch: 2, // B7

  // Access
  ladderOpeningFt: 3, // A3
  ladderAngleDeg: 75, // A6
  ladderProjectionMm: 1000, // A6
  ladderStockM: [3, 4, 5, 6, 7, 8], // A6
  ladderSupportTubeFt: 8, // A7
  externalLadderMaxMm: 4700, // A6b
  internalLadderMaxLifts: 3, // A6b
  accessPointMaxSpacingMm: 30000, // A6b

  // Bracing (BR2/BR3)
  boardedBraceFittings: { lower: 'swivel', upper: 'swivel' } as BraceFittings,
  unboardedBraceFittings: { lower: 'double', upper: 'double' } as BraceFittings,
  braceEndAllowanceMm: 100,
  swayEveryBays: 6,
  swayBraceFittings: ['swivel', 'swivel'] as ('double' | 'swivel')[],

  // Droppers (H4)
  dropperTubeFt: 5,

  // Kicker (K4)
  includeBoxedHandrail: true,

  // Unboarded lifts (H1b)
  singleGuardrailOnUnboarded: true,

  // Ties (T1)
  estimateTies: true,
  tieMaxVerticalMm: 4000,
  tieFirstMaxMm: 3000,

  // Inside edge protection (H5)
  insideGapLimitMm: 225,
  assumedWallGapMm: 150, // T2: gap used for tie tubes when the gap to the building is not entered
  // T2 / owner t120: extra length when the transom is coupled to the standards (tail past the outside upright).
  // At a 300mm gap on 4+2 this takes the reach just over 6ft, so 7ft stock (not 8ft). Not added for ledger ties.
  tieUprightExtraMm: 200,
  // Tie tubes only: 7ft is stock for ties off the uprights (owner t120). General tube stock stays without 7ft.
  tieTubeStockFt: [3, 4, 5, 6, 7, 8, 10, 13, 16, 21] as number[],
  // Toe boards (H4, B9)
  useButts: true, // owner: butts are short tubes cut to any length (not droppers: those stay 5ft)
  toeBoardEndAtStandardMm: 150, // a toe-board end within this of a standard is fixed to it
  brcBoardsBelowFt: 13, // B8
  boardsPerBrc: 2, // B8
  clipsPerToeBoard: 2, // B9 (owner: "a toe board is 2 every 1 board")
  // Halo (A9, A10) — read from the owner's photos
  haloDepthMm: 600, // halo returns: out from the guardrail line round the ladder
  haloSideClearanceMm: 150, // front tube: ladder opening + this each side
  ladderInsideRailClearanceMm: 300, // inside rails behind the ladder: ladder opening + this

  // Rakers (R1)
  rakerInsideBoardTrigger: 3,

  // Birdcage (BC1-BC3), public TG20:21 Operational Guide overview. Load class 1 = light, 2 = general, 3 = heavy.
  birdcageMaxBayMm: { 'very-light': 2100, light: 2100, general: 1900, heavy: 1700 } as Record<Duty, number>,
  birdcageBoardsPerBay: { 'very-light': 9, light: 9, general: 8, heavy: 7 } as Record<Duty, number>,
  birdcageLoadKnM2: { 'very-light': 0.75, light: 0.75, general: 1.5, heavy: 2.0 } as Record<Duty, number>,
  birdcageFirstLiftMaxMm: 2500,
  birdcageLiftMaxMm: 2000,
  birdcageMaxPlanMm: 20000,

  // Loading bay (LB1-LB8), public TG20:21 Operational Guide overview and §12.
  loadingBayBoardsAcross: { 8: [6, 2], 10: [3, 4, 3] } as Record<8 | 10, number[]>,
  loadingBayBaysWithoutBeams: 4,
  loadingBayMaxBayWithoutBeamsMm: 900,
  loadingBayBoardTransomMaxMm: 300,
  loadingBaySoleBoardsPerPlate: 2,
  loadingBayMaxLoadKnM2: 10,

};

export type Params = typeof DEFAULTS;
