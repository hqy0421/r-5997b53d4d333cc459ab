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

1. In **编排**, pick a question in **分支地图**. Its outgoing arrows show which answer category advances to each destination and which ends the exercise. Edit scoring, aliases and prerequisites in **问题编辑**. **检查分支** detects cycles, unreachable nodes, conflicting aliases and prerequisite routes that some incoming walk skips.
   - **替代先修（汇合路线）**：在问题编辑的“替代先修（汇合路线）”里把先修题分成若干组。同一组内的先修题必须全部完成（AND），完成任意一组即可进入这道汇合题（OR）。例如汇合题“最终测”配置 `[路线甲一, 路线甲二]` 与 `[路线乙一, 路线乙二]` 两组后，走甲线或乙线凑齐对应一组都能进入；若存在一条跨组混答、一组都没凑齐的可走路线，**检查分支**与**发布**会逐条点名那条具体走法（题名链与节点 ID 链）。草稿试答和正式练习都按同一套组规则推进；试答中撞到缺先修的路线时不会丢失此前进度，停在本题改选答案即可重新作答。
2. Choose **试答草稿**. Enter **18** at the first question to see the remediation question and 1 point. Enter **6** there, then **6** at the final question for 7 points total. A private preview disappears on exit.
3. Open **发布与回放** and choose **发布当前草稿**. Start the latest edition and answer **18** to reach **一份水量**. Exit the session without answering that question.
4. In the editor, select **水箱刻度**. In **填写了当前水量**, replace all aliases by **18 当前升**. Under **兜底规则**, set the score to 3 and choose **估算浇灌轮次** as the next question. In **一份水量**, change the points for **算出一份** from 2 to 9. Publish again.
5. Resume the first attempt and answer **6**. It should show 3 points total (1 + 2). A new attempt from the latest edition with first answer **18** goes directly to **估算浇灌轮次** with 3 points from the fallback. Reload and use **回放** to inspect each attempt's original question, branch choice, score and feedback.

## Rules

- A question can match one named category after Unicode NFKC normalization, lowercasing and whitespace normalization. Unmatched text uses the fallback rule.
- Every path to a question must satisfy its prerequisites. The legacy flat `prerequisites` list means all listed questions are required (a single AND group). A question may instead configure alternative prerequisite groups (`prerequisiteGroups: NodeId[][]`): all questions in one group must be answered, and completing any one group unlocks the question. The publish check enumerates concrete walks from the entry and reports every walk that reaches the question without completing a single group, including equal-length walks that mix members of different groups. A visited question cannot be revisited within a single attempt. A score is awarded for the matched rule, even in a remediation branch.
- When a submitted answer leads to a destination whose prerequisite groups are not satisfied, `answer` throws before recording the step: the attempt keeps all earlier steps and score, the learner stays on the current question, and another answer can be submitted there (used by both draft preview and formal practice).
- Publication saves the exact current draft and assigns a new edition. By default, learners start from the latest edition. A teacher can also explicitly open a previous edition.
- Formal attempts store an edition ID and accepted steps. A competing tab cannot overwrite a step already saved. A historical replay reads the original edition and the accepted grades.

