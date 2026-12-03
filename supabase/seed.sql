-- Development Seed Data for Reviewer WebApp
-- Idempotent seed using deterministic UUIDs so re-running updates/skips cleanly.

-- 1. Subjects
insert into public.subjects (id, name, description) values
  ('11111111-1111-4111-8111-111111111101', 'Cell & Molecular Biology', 'Eukaryotic cell architecture, bioenergetics, nucleic acid replication, and gene expression.'),
  ('11111111-1111-4111-8111-111111111102', 'General & Organic Chemistry', 'Chemical bonding, acid-base equilibria, thermodynamics, and functional group reactivity.'),
  ('11111111-1111-4111-8111-111111111103', 'Data Structures & Algorithms', 'Asymptotic complexity, linear structures, trees, graphs, sorting, and dynamic programming.')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description;

-- 2. Topics
insert into public.topics (id, subject_id, name, description) values
  ('22222222-2222-4222-8222-222222222101', '11111111-1111-4111-8111-111111111101', 'Cellular Respiration & Bioenergetics', 'Glycolysis, pyruvate oxidation, citric acid cycle, and oxidative phosphorylation.'),
  ('22222222-2222-4222-8222-222222222102', '11111111-1111-4111-8111-111111111101', 'DNA Replication & Transcription', 'Semi-conservative synthesis, replication fork enzymes, and RNA processing.'),
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111102', 'Acid-Base Equilibria & Buffers', 'pH calculations, Brønsted-Lowry conjugates, and the Henderson-Hasselbalch equation.'),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', 'Organic Functional Groups & Isomerism', 'Carbonyls, alcohols, stereoisomers, and intermolecular forces.'),
  ('22222222-2222-4222-8222-222222222301', '11111111-1111-4111-8111-111111111103', 'Algorithm Analysis & Sorting', 'Big-O bounds, recurrence relations, and comparison-based sorting algorithms.'),
  ('22222222-2222-4222-8222-222222222302', '11111111-1111-4111-8111-111111111103', 'Trees & Graph Traversals', 'Binary search trees, BFS, DFS, shortest paths, and topological sorting.')
on conflict (id) do update set
  subject_id = excluded.subject_id,
  name = excluded.name,
  description = excluded.description;

-- 3. Reviewers (Published study notes + 1 unpublished draft to verify RLS)
insert into public.reviewers (id, topic_id, title, content, is_published) values
  (
    '33333333-3333-4333-8333-333333333101',
    '22222222-2222-4222-8222-222222222101',
    'Aerobic Cellular Respiration: Pathways and ATP Yield',
    E'## Overview of Aerobic Respiration\n\nAerobic cellular respiration is the regulated catabolic process by which cells oxidize **glucose (C6H12O6)** in the presence of molecular oxygen (**O2**) to produce **adenosine triphosphate (ATP)**, carbon dioxide, and water.\n\nThe net stoichiometric reaction is:\n\n> C6H12O6 + 6 O2 -> 6 CO2 + 6 H2O + Energy (approximately 30–32 ATP)\n\n## Stage 1: Glycolysis\n\nGlycolysis takes place in the **cytosol** and does not require oxygen. A six-carbon glucose molecule is split into two three-carbon **pyruvate** molecules through ten enzyme-catalyzed steps.\n\n### Key Phases of Glycolysis\n\n1. **Energy Investment Phase**: Consumes **2 ATP** via *hexokinase* and *phosphofructokinase-1 (PFK-1)*.\n2. **Cleavage Phase**: *Aldolase* splits fructose-1,6-bisphosphate into glyceraldehyde-3-phosphate (G3P) and DHAP.\n3. **Energy Payoff Phase**: Generates **4 ATP** by substrate-level phosphorylation and **2 NADH**.\n\n- **Net yield per glucose**: 2 pyruvate, 2 ATP (net), and 2 NADH.\n- **Primary rate-limiting enzyme**: *Phosphofructokinase-1 (PFK-1)*, allosterically inhibited by ATP and citrate and activated by AMP and fructose-2,6-bisphosphate.\n\n## Stage 2: Pyruvate Oxidation\n\nIn eukaryotes, pyruvate is actively transported into the **mitochondrial matrix**, where the **pyruvate dehydrogenase (PDH) complex** converts each pyruvate into **acetyl-CoA**.\n\n- Releases **2 CO2** per glucose molecule.\n- Reduces **2 NAD+** to **2 NADH**.\n- Produces **0 ATP** directly.\n\n## Stage 3: Citric Acid Cycle (Krebs Cycle)\n\nAlso occurring in the **mitochondrial matrix**, each acetyl-CoA condenses with four-carbon **oxaloacetate** to form six-carbon **citrate** via *citrate synthase*.\n\n### Per-Glucose Output (Two Turns)\n\n- **4 CO2** released via oxidative decarboxylation\n- **6 NADH** and **2 FADH2** electron carriers\n- **2 GTP** (energetically equivalent to **2 ATP**) via substrate-level phosphorylation\n\n## Stage 4: Oxidative Phosphorylation\n\nOxidative phosphorylation occurs across the **inner mitochondrial membrane** (*cristae*) and comprises two tightly coupled systems:\n\n1. **Electron Transport Chain (Complexes I–IV)**: Transfers electrons from NADH and FADH2 to **O2** (the terminal electron acceptor), forming H2O while pumping protons (**H+**) into the intermembrane space.\n2. **Chemiosmosis (ATP Synthase)**: Protons flow down their electrochemical gradient (*proton-motive force*) back into the matrix, driving phosphorylation of ADP to ATP.\n\n## Comparative Pathway Summary\n\n| Stage | Cellular Location | Net ATP / GTP | Electron Carriers | CO2 Released |\n| :--- | :--- | :--- | :--- | :--- |\n| Glycolysis | Cytosol | 2 ATP (net) | 2 NADH | 0 |\n| Pyruvate Oxidation | Mitochondrial matrix | 0 | 2 NADH | 2 |\n| Citric Acid Cycle | Mitochondrial matrix | 2 GTP (ATP) | 6 NADH, 2 FADH2 | 4 |\n| Oxidative Phosphorylation | Inner mitochondrial membrane | ~26–28 ATP | Consumes NADH, FADH2 | 0 |\n\n## High-Yield Exam Checkpoints\n\n- **Cyanide (CN-)** and **carbon monoxide (CO)** inhibit *Complex IV (cytochrome c oxidase)*, halting electron transport and proton pumping.\n- **Uncouplers** (such as *thermogenin / UCP1* in brown adipose tissue) dissipate the proton gradient as heat without generating ATP.\n- Under anaerobic conditions, cells regenerate **NAD+** via *lactic acid fermentation* (skeletal muscle, RBCs) or *alcoholic fermentation* (yeast) so glycolysis can continue.',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333102',
    '22222222-2222-4222-8222-222222222102',
    'DNA Replication Machinery and RNA Transcription',
    E'## Semi-Conservative DNA Replication\n\nAs demonstrated by the **Meselson-Stahl experiment** (1958) using heavy nitrogen (**15N**) and light nitrogen (**14N**), each daughter DNA duplex retains **one parental strand** and **one newly synthesized strand**.\n\n## Core Enzymes at the Replication Fork\n\nDNA polymerization always proceeds in the **5'' to 3'' direction**, adding deoxynucleoside triphosphates (dNTPs) to a free **3''-OH** group.\n\n| Enzyme | Primary Role | Direction / Notes |\n| :--- | :--- | :--- |\n| Helicase | Unwinds parental dsDNA by breaking hydrogen bonds | Moves along replication fork |\n| Topoisomerase (DNA Gyrase) | Relieves supercoiling tension ahead of the fork | Introduces transient nicks |\n| Primase | Synthesizes short RNA primers with a free 3''-OH | Required by DNA polymerase |\n| DNA Polymerase III (prokaryotes) | Main elongating polymerase with 3''->5'' proofreading | Synthesizes leading & lagging strands |\n| DNA Polymerase I | Removes RNA primers (5''->3'' exonuclease) and fills gaps | Replaces RNA with DNA |\n| DNA Ligase | Seals phosphodiester nicks between Okazaki fragments | Requires ATP or NAD+ |\n\n### Leading vs. Lagging Strand Synthesis\n\n- The **leading strand** is synthesized continuously toward the replication fork.\n- The **lagging strand** is synthesized discontinuously away from the fork as **Okazaki fragments**, each requiring its own RNA primer.\n\n## Transcription and Eukaryotic mRNA Processing\n\nDuring transcription, **RNA Polymerase II** reads the DNA **template (antisense) strand** in the **3'' to 5''** direction to synthesize pre-mRNA in the **5'' to 3''** direction without requiring a primer.\n\n### Post-Transcriptional Modifications in Eukaryotes\n\n1. **5'' 7-Methylguanosine Cap**: Protects mRNA from exonucleases and facilitates ribosome recognition.\n2. **3'' Poly-A Tail**: Added by *poly-A polymerase* to increase mRNA stability and support nuclear export.\n3. **RNA Splicing**: The **spliceosome** (snRNPs + pre-mRNA) excises non-coding **introns** and joins coding **exons**, enabling alternative splicing.',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333201',
    '22222222-2222-4222-8222-222222222201',
    'Acid-Base Equilibria, pH, and Buffer Systems',
    E'## Acid-Base Definitions\n\nChemistry uses three complementary frameworks depending on reaction context:\n\n- **Arrhenius**: Acids produce H+ (H3O+) in aqueous solution; bases produce OH-.\n- **Brønsted-Lowry**: Acids are **proton (H+) donors**; bases are **proton acceptors**.\n- **Lewis**: Acids are **electron-pair acceptors**; bases are **electron-pair donors**.\n\n## Autoionization of Water and the pH Scale\n\nAt **25 °C**, the ion-product constant of water is:\n\n> Kw = [H3O+][OH-] = 1.0 x 10^-14\n\n- **pH = -log10[H3O+]**\n- **pOH = -log10[OH-]**\n- **pH + pOH = 14.00** (at 25 °C)\n\n## Strong vs. Weak Acids\n\nStrong acids ionize completely in dilute aqueous solution, whereas weak acids establish a dynamic equilibrium governed by the acid dissociation constant **Ka**.\n\n| Property | Strong Acid (e.g., HCl, HNO3, H2SO4) | Weak Acid (e.g., CH3COOH, HF) |\n| :--- | :--- | :--- |\n| Dissociation in water | ~100% complete | Partial equilibrium |\n| Ka value | Very large (>> 1) | Small (< 1) |\n| Conjugate base strength | Negligible | Measurably basic |\n\n## Buffer Solutions and Henderson-Hasselbalch\n\nA **buffer** resists large pH changes upon addition of small amounts of strong acid or strong base. It consists of comparable concentrations of a **weak acid (HA)** and its **conjugate base (A-)** (or a weak base and its conjugate acid).\n\n> pH = pKa + log10([A-] / [HA])\n\n### Practical Buffer Rules\n\n1. Optimal buffering occurs when **pH = pKa** (i.e., `[A-] = [HA]`).\n2. Effective buffering range is generally **pKa +/- 1**.\n3. Higher total buffer concentration increases **buffer capacity** without changing the pH ratio.',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333202',
    '22222222-2222-4222-8222-222222222202',
    'Core Organic Functional Groups and Stereochemistry',
    E'## Functional Groups and Reactivity\n\nOrganic reactivity is determined primarily by heteroatoms, pi bonds, and hybridization within functional groups.\n\n| Functional Group | General Structure | Key Intermolecular Force | Typical Suffix |\n| :--- | :--- | :--- | :--- |\n| Alcohol | R-OH | Hydrogen bonding | -ol |\n| Aldehyde | R-CHO | Dipole-dipole | -al |\n| Ketone | R-CO-R'' | Dipole-dipole | -one |\n| Carboxylic Acid | R-COOH | Strong H-bond dimers | -oic acid |\n| Ester | R-COOR'' | Dipole-dipole | -oate |\n| Amine | R-NH2 | Hydrogen bonding (1°/2°) | -amine |\n\n## Boiling Point Hierarchy\n\nFor compounds of comparable molar mass, boiling points generally follow:\n\n1. **Carboxylic acids** (form stable hydrogen-bonded dimers)\n2. **Alcohols** (strong O-H hydrogen bonding)\n3. **Aldehydes and ketones** (polar carbonyl dipole-dipole interactions)\n4. **Alkanes** (London dispersion forces only)\n\n## Stereoisomerism Essentials\n\n- **Constitutional isomers** differ in atom connectivity.\n- **Enantiomers** are non-superimposable mirror images with opposite configurations at *every* chiral center.\n- **Diastereomers** are stereoisomers that are *not* mirror images (including cis/trans and E/Z alkenes).\n- A **meso compound** contains chiral centers yet is achiral overall due to an internal plane of symmetry.',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333301',
    '22222222-2222-4222-8222-222222222301',
    'Asymptotic Complexity and Comparison Sorting',
    E'## Asymptotic Notation\n\nAsymptotic bounds describe how algorithm runtime or memory scales as input size **n** approaches infinity:\n\n- **Big-O (O)**: Asymptotic upper bound (worst-case growth ceiling).\n- **Big-Omega (Ω)**: Asymptotic lower bound (minimum required growth).\n- **Big-Theta (Θ)**: Tight asymptotic bound (both upper and lower).\n\n## Comparison Sorting Reference\n\nAny comparison-based sorting algorithm has a worst-case lower bound of **Ω(n log n)** comparisons.\n\n| Algorithm | Best Case | Average Case | Worst Case | Extra Space | Stable? |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n| Insertion Sort | O(n) | O(n^2) | O(n^2) | O(1) | Yes |\n| Merge Sort | O(n log n) | O(n log n) | O(n log n) | O(n) | Yes |\n| Quick Sort | O(n log n) | O(n log n) | O(n^2) | O(log n) | No |\n| Heap Sort | O(n log n) | O(n log n) | O(n log n) | O(1) | No |\n| Counting Sort* | O(n + k) | O(n + k) | O(n + k) | O(k) | Yes |\n\n*\*Counting Sort is non-comparison-based and requires bounded integer keys.*\n\n## Master Theorem Quick Guide\n\nFor recurrences of the form `T(n) = a T(n / b) + f(n)` with `a >= 1` and `b > 1`:\n\n1. Compare `f(n)` with `n^(log_b a)`.\n2. **Merge Sort**: `T(n) = 2T(n/2) + O(n)` yields **Θ(n log n)**.\n3. **Binary Search**: `T(n) = T(n/2) + O(1)` yields **Θ(log n)**.',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333302',
    '22222222-2222-4222-8222-222222222302',
    'Binary Trees, BST Operations, and Graph Traversals',
    E'## Binary Tree Traversals\n\nEvery depth-first binary tree traversal runs in **O(n)** time and **O(h)** stack space (where *h* is tree height):\n\n1. **Preorder (Root -> Left -> Right)**: Useful for serializing or cloning tree structure.\n2. **Inorder (Left -> Root -> Right)**: Visits keys of a valid **Binary Search Tree (BST)** in sorted ascending order.\n3. **Postorder (Left -> Right -> Root)**: Ideal for bottom-up deletion and expression tree evaluation.\n\n## Breadth-First vs. Depth-First Graph Search\n\nFor a graph `G = (V, E)` represented with adjacency lists, both BFS and DFS execute in **O(V + E)** time.\n\n| Algorithm | Frontier Structure | Shortest Path (Unweighted)? | Typical Applications |\n| :--- | :--- | :--- | :--- |\n| Breadth-First Search (BFS) | FIFO Queue | Yes | Minimum hops, level-order traversal |\n| Depth-First Search (DFS) | LIFO Stack / Recursion | No | Cycle detection, topological sort, SCCs |\n| Dijkstra''s Algorithm | Min-Priority Queue | Weighted (non-negative edges) | Routing and weighted shortest paths |\n\n## Topological Sorting\n\nA topological ordering exists if and only if a directed graph is a **Directed Acyclic Graph (DAG)**. It can be computed in **O(V + E)** via **Kahn''s algorithm** (in-degree queue) or reverse **DFS finish times**.',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333999',
    '22222222-2222-4222-8222-222222222101',
    '[Draft] Anaerobic Fermentation Deep Dive',
    E'## Draft Notes\n\nThis reviewer is currently unpublished and visible only to signed-in administrators.',
    false
  )
on conflict (id) do update set
  topic_id = excluded.topic_id,
  title = excluded.title,
  content = excluded.content,
  is_published = excluded.is_published;

-- 4. Questions (All 6 types represented cleanly across subjects & topics + 1 unpublished draft)
insert into public.questions (id, topic_id, type, question, choices, answer, explanation, is_published) values
  -- Cellular Respiration (all 6 types)
  (
    '44444444-4444-4444-8444-444444444101',
    '22222222-2222-4222-8222-222222222101',
    'multiple_choice',
    'Which enzyme catalyzes the primary committed, rate-limiting step of glycolysis?',
    '[{"id":"a","text":"Hexokinase"},{"id":"b","text":"Phosphofructokinase-1 (PFK-1)"},{"id":"c","text":"Pyruvate kinase"},{"id":"d","text":"Citrate synthase"}]'::jsonb,
    '{"correctChoiceId":"b"}'::jsonb,
    'Phosphofructokinase-1 (PFK-1) converts fructose-6-phosphate to fructose-1,6-bisphosphate and is tightly regulated by ATP, AMP, citrate, and fructose-2,6-bisphosphate.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444102',
    '22222222-2222-4222-8222-222222222101',
    'identification',
    'What is the terminal electron acceptor at Complex IV of the mitochondrial electron transport chain?',
    null,
    '{"acceptedAnswers":["Oxygen","Molecular oxygen","O2"],"caseSensitive":false}'::jsonb,
    'Molecular oxygen (O2) accepts electrons at Complex IV (cytochrome c oxidase) and combines with protons to form water (H2O).',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444103',
    '22222222-2222-4222-8222-222222222101',
    'true_or_false',
    'Glycolysis takes place in the cytosol and requires molecular oxygen to convert glucose into pyruvate.',
    null,
    '{"correct":false}'::jsonb,
    'Glycolysis occurs in the cytosol, but it is an anaerobic pathway that does not require molecular oxygen.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444104',
    '22222222-2222-4222-8222-222222222101',
    'modified_true_or_false',
    'The citric acid cycle takes place inside the [intermembrane space] of eukaryotic mitochondria.',
    '{"underlinedTerm":"intermembrane space"}'::jsonb,
    '{"isTrue":false,"acceptedCorrections":["mitochondrial matrix","matrix"],"caseSensitive":false}'::jsonb,
    'The citric acid cycle (Krebs cycle) enzymes reside in the mitochondrial matrix, whereas protons accumulate in the intermembrane space.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444105',
    '22222222-2222-4222-8222-222222222101',
    'enumeration',
    'List the four sequential stages of aerobic cellular respiration in order.',
    null,
    '{"ordered":true,"caseSensitive":false,"items":[{"accepted":["Glycolysis"]},{"accepted":["Pyruvate oxidation","Link reaction","Pyruvate decarboxylation"]},{"accepted":["Citric acid cycle","Krebs cycle","TCA cycle"]},{"accepted":["Oxidative phosphorylation","Electron transport chain and chemiosmosis"]}]}'::jsonb,
    'Glucose oxidation progresses sequentially from Glycolysis -> Pyruvate oxidation -> Citric acid cycle -> Oxidative phosphorylation.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444106',
    '22222222-2222-4222-8222-222222222101',
    'matching',
    'Match each cellular respiration stage with its primary cellular compartment in eukaryotes.',
    '{"prompts":[{"id":"p1","text":"Glycolysis"},{"id":"p2","text":"Citric Acid Cycle"},{"id":"p3","text":"Electron Transport Chain"}],"options":[{"id":"o1","text":"Cytosol"},{"id":"o2","text":"Mitochondrial matrix"},{"id":"o3","text":"Inner mitochondrial membrane"}]}'::jsonb,
    '{"pairs":{"p1":"o1","p2":"o2","p3":"o3"}}'::jsonb,
    'Glycolysis occurs in the cytosol, the citric acid cycle in the mitochondrial matrix, and the electron transport chain along the inner mitochondrial membrane.',
    true
  ),

  -- DNA Replication & Transcription
  (
    '44444444-4444-4444-8444-444444444107',
    '22222222-2222-4222-8222-222222222102',
    'multiple_choice',
    'Which enzyme relieves supercoiling tension ahead of the DNA replication fork?',
    '[{"id":"a","text":"Helicase"},{"id":"b","text":"Topoisomerase"},{"id":"c","text":"DNA Ligase"},{"id":"d","text":"Primase"}]'::jsonb,
    '{"correctChoiceId":"b"}'::jsonb,
    'Topoisomerases (such as prokaryotic DNA gyrase) introduce transient breaks to relieve positive supercoiling ahead of helicase.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444108',
    '22222222-2222-4222-8222-222222222102',
    'identification',
    'What are the short discontinuous DNA segments synthesized on the lagging strand called?',
    null,
    '{"acceptedAnswers":["Okazaki fragments","Okazaki fragment"],"caseSensitive":false}'::jsonb,
    'Because DNA polymerases only elongate 5''->3'', the lagging strand is synthesized away from the fork in discrete Okazaki fragments.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444109',
    '22222222-2222-4222-8222-222222222102',
    'modified_true_or_false',
    'During eukaryotic mRNA splicing, the spliceosome removes [exons] and joins the remaining sequences.',
    '{"underlinedTerm":"exons"}'::jsonb,
    '{"isTrue":false,"acceptedCorrections":["introns"],"caseSensitive":false}'::jsonb,
    'Introns are non-coding intervening sequences excised by the spliceosome, while exons are ligated into mature mRNA.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444110',
    '22222222-2222-4222-8222-222222222102',
    'true_or_false',
    'RNA Polymerase II requires a short RNA primer before initiating transcription.',
    null,
    '{"correct":false}'::jsonb,
    'Unlike DNA polymerases, RNA polymerases can initiate RNA synthesis de novo without a pre-existing primer.',
    true
  ),

  -- Acid-Base Equilibria & Buffers
  (
    '44444444-4444-4444-8444-444444444201',
    '22222222-2222-4222-8222-222222222201',
    'multiple_choice',
    'A buffer solution exhibits maximum buffering capacity when the solution pH is equal to:',
    '[{"id":"a","text":"7.00 regardless of the acid"},{"id":"b","text":"pKa of the weak acid"},{"id":"c","text":"14 minus pKa"},{"id":"d","text":"Twice the pKa"}]'::jsonb,
    '{"correctChoiceId":"b"}'::jsonb,
    'When [A-] = [HA], log10([A-]/[HA]) = 0, so pH = pKa and the buffer has equal capacity to neutralize added acid or base.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444202',
    '22222222-2222-4222-8222-222222222201',
    'identification',
    'According to Brønsted-Lowry theory, what is the exact chemical formula of the conjugate base of H2CO3?',
    null,
    '{"acceptedAnswers":["HCO3-","HCO3^-"],"caseSensitive":true}'::jsonb,
    'Removing one proton (H+) from carbonic acid (H2CO3) yields the bicarbonate ion (HCO3-). Case sensitivity preserves accurate chemical notation.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444203',
    '22222222-2222-4222-8222-222222222201',
    'true_or_false',
    'A Lewis acid is defined as an electron-pair acceptor.',
    null,
    '{"correct":true}'::jsonb,
    'Lewis acids (e.g., BF3, AlCl3, H+) accept an electron pair from a Lewis base to form a coordinate covalent bond.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444204',
    '22222222-2222-4222-8222-222222222201',
    'modified_true_or_false',
    'At 25 °C, a neutral aqueous solution has a [pH of 7.00] because [H3O+] equals [OH-].',
    '{"underlinedTerm":"pH of 7.00"}'::jsonb,
    '{"isTrue":true,"caseSensitive":false}'::jsonb,
    'At 25 °C, Kw = 1.0 x 10^-14, so [H3O+] = [OH-] = 1.0 x 10^-7 M, giving pH = 7.00.',
    true
  ),

  -- Organic Functional Groups & Isomerism
  (
    '44444444-4444-4444-8444-444444444205',
    '22222222-2222-4222-8222-222222222202',
    'multiple_choice',
    'Which class of organic compounds generally has the highest boiling point at comparable molar mass?',
    '[{"id":"a","text":"Alkanes"},{"id":"b","text":"Ketones"},{"id":"c","text":"Alcohols"},{"id":"d","text":"Carboxylic acids"}]'::jsonb,
    '{"correctChoiceId":"d"}'::jsonb,
    'Carboxylic acids form strongly bound hydrogen-bonded dimers, resulting in higher boiling points than alcohols, ketones, or alkanes of similar molecular weight.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444206',
    '22222222-2222-4222-8222-222222222202',
    'matching',
    'Match each IUPAC suffix to its corresponding organic functional group.',
    '{"prompts":[{"id":"p1","text":"-al"},{"id":"p2","text":"-one"},{"id":"p3","text":"-oic acid"},{"id":"p4","text":"-ol"}],"options":[{"id":"o1","text":"Aldehyde"},{"id":"o2","text":"Ketone"},{"id":"o3","text":"Carboxylic acid"},{"id":"o4","text":"Alcohol"}]}'::jsonb,
    '{"pairs":{"p1":"o1","p2":"o2","p3":"o3","p4":"o4"}}'::jsonb,
    'IUPAC suffixes identify the highest-priority functional group: -al (aldehyde), -one (ketone), -oic acid (carboxylic acid), and -ol (alcohol).',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444207',
    '22222222-2222-4222-8222-222222222202',
    'identification',
    'What term describes a molecule that possesses chiral centers yet is optically inactive because of an internal plane of symmetry?',
    null,
    '{"acceptedAnswers":["Meso compound","Meso"],"caseSensitive":false}'::jsonb,
    'A meso compound is superimposable on its mirror image despite having stereocenters, making it achiral overall.',
    true
  ),

  -- Algorithm Analysis & Sorting
  (
    '44444444-4444-4444-8444-444444444301',
    '22222222-2222-4222-8222-222222222301',
    'multiple_choice',
    'Which comparison-based sorting algorithm guarantees O(n log n) worst-case time complexity AND O(1) auxiliary space?',
    '[{"id":"a","text":"Merge Sort"},{"id":"b","text":"Quick Sort"},{"id":"c","text":"Heap Sort"},{"id":"d","text":"Insertion Sort"}]'::jsonb,
    '{"correctChoiceId":"c"}'::jsonb,
    'Heap Sort runs in O(n log n) in all cases and sorts in-place with O(1) extra space, though it is not stable.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444302',
    '22222222-2222-4222-8222-222222222301',
    'enumeration',
    'Name three stable sorting algorithms from standard algorithm analysis (in any order).',
    null,
    '{"ordered":false,"caseSensitive":false,"items":[{"accepted":["Merge Sort","Mergesort"]},{"accepted":["Insertion Sort","Insertionsort"]},{"accepted":["Counting Sort","Countingsort","Bubble Sort","Timsort","Radix Sort"]}]}'::jsonb,
    'Merge Sort, Insertion Sort, and Counting Sort (as well as Bubble Sort, Radix Sort, and Timsort) preserve the relative order of equal keys.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444303',
    '22222222-2222-4222-8222-222222222301',
    'true_or_false',
    'Merge Sort has a worst-case time complexity of O(n^2) when given an already sorted array.',
    null,
    '{"correct":false}'::jsonb,
    'Merge Sort always splits the array in half and merges linearly, maintaining Θ(n log n) in best, average, and worst cases.',
    true
  ),

  -- Trees & Graph Traversals
  (
    '44444444-4444-4444-8444-444444444304',
    '22222222-2222-4222-8222-222222222302',
    'multiple_choice',
    'Which traversal of a valid Binary Search Tree (BST) outputs keys in non-decreasing sorted order?',
    '[{"id":"a","text":"Preorder traversal"},{"id":"b","text":"Inorder traversal"},{"id":"c","text":"Postorder traversal"},{"id":"d","text":"Level-order traversal"}]'::jsonb,
    '{"correctChoiceId":"b"}'::jsonb,
    'Inorder traversal visits Left -> Root -> Right, which yields sorted keys in a BST.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444305',
    '22222222-2222-4222-8222-222222222302',
    'modified_true_or_false',
    'Breadth-First Search (BFS) uses a [LIFO stack] to visit vertices layer by layer.',
    '{"underlinedTerm":"LIFO stack"}'::jsonb,
    '{"isTrue":false,"acceptedCorrections":["FIFO queue","queue"],"caseSensitive":false}'::jsonb,
    'BFS uses a FIFO queue so vertices at distance d are expanded before vertices at distance d + 1; DFS uses a stack or recursion.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444306',
    '22222222-2222-4222-8222-222222222302',
    'matching',
    'Match each graph algorithm to its primary data structure or requirement.',
    '{"prompts":[{"id":"p1","text":"Breadth-First Search"},{"id":"p2","text":"Dijkstra''s Algorithm"},{"id":"p3","text":"Topological Sort"}],"options":[{"id":"o1","text":"FIFO Queue"},{"id":"o2","text":"Min-Priority Queue"},{"id":"o3","text":"Directed Acyclic Graph (DAG)"}]}'::jsonb,
    '{"pairs":{"p1":"o1","p2":"o2","p3":"o3"}}'::jsonb,
    'BFS relies on a FIFO queue, Dijkstra uses a min-priority queue for non-negative edge weights, and topological sorting requires a DAG.',
    true
  ),
  (
    '44444444-4444-4444-8444-444444444999',
    '22222222-2222-4222-8222-222222222302',
    'true_or_false',
    '[Draft] Bellman-Ford handles negative edge weights in O(VE) time.',
    null,
    '{"correct":true}'::jsonb,
    'Unpublished draft question used to verify RLS enforcement.',
    false
  )
on conflict (id) do update set
  topic_id = excluded.topic_id,
  type = excluded.type,
  question = excluded.question,
  choices = excluded.choices,
  answer = excluded.answer,
  explanation = excluded.explanation,
  is_published = excluded.is_published;
