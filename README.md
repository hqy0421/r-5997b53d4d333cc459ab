# LessonLattice

LessonLattice helps teachers compose and publish branching practice exercises. The sample is a synthetic lesson about the capacity of a greenhouse water tank. Everything is stored per browser origin in IndexedDB.

## Start

Use Node.js 22.18 or later.

```sh
npm ci
npm run check
npm test
npm run build
npm run dev -- --host 0.0.0.0
```

Open the local URL printed by Vite. After the initial dependency install, the app, data, and tests do not make network requests. The Node test suite uses fake-indexeddb for deterministic transaction tests. The browser uses native IndexedDB.

## Use the sample

1. In **编排**, pick a question in **分支地图**. Its outgoing arrows show which answer category advances to each destination and which ends the exercise. Edit scoring, aliases and prerequisites in **问题编辑**. **检查分支** detects cycles, unreachable nodes, conflicting aliases and prerequisites that some incoming route skips.
2. Choose **试答草稿**. Enter **18** at the first question to see the remediation question and 1 point. Enter **6** there, then **6** at the final question for 7 points total. A private preview disappears on exit.
3. Open **发布与回放** and choose **发布当前草稿**. Start the latest edition and answer **18** to reach **一份水量**. Exit the session without answering that question.
4. In the editor, select **水箱刻度**. In **填写了当前水量**, replace all aliases by **18 当前升**. Under **兜底规则**, set the score to 3 and choose **估算浇灌轮次** as the next question. In **一份水量**, change the points for **算出一份** from 2 to 9. Publish again.
5. Resume the first attempt and answer **6**. It should show 3 points total (1 + 2). A new attempt from the latest edition with first answer **18** goes directly to **估算浇灌轮次** with 3 points from the fallback. Reload and use **回放** to inspect each attempt's original question, branch choice, score and feedback.

## Rules

- A question can match one named category after Unicode NFKC normalization, lowercasing and whitespace normalization. Unmatched text uses the fallback rule.
- Every path to a question must have answered all its prerequisites. A visited question cannot be revisited within a single attempt. A score is awarded for the matched rule, even in a remediation branch.
- Publication saves the exact current draft and assigns a new edition. By default, learners start from the latest edition. A teacher can also explicitly open a previous edition.
- Formal attempts store an edition ID and accepted steps. A competing tab cannot overwrite a step already saved. A historical replay reads the original edition and the accepted grades.

