# Whipper: to do

In the owner's order. A new physical mechanism is planned with the owner before it is built.

1. **Climber and belayer in 3D.** One project.
   - **Climber:** placed sideways of the last quickdraw, in the Front view, like the belayer. They fall until the rope comes tight, then swing as a pendulum across the wall. On a slab they slide sideways, with friction 0.4. Only the speed toward the wall counts as impact.
   - **Belayer:** one standing exactly under the first bolt can now only move up and down. They need to move in every direction.
   - The rope bending over a rock edge above the last quickdraw has to work for a climber off to the side.
   - **Page:** a sideways handle for the climber in the Front view; the film; the link to a setup; the CSV.
2. **Climber from 0 m above the last bolt, down to the harness at the last carabiner.**
   - Today the page's lowest is 0.4 m (`ABOVE_MIN` in `web/src/0_wall.js`), and the engine refuses a negative height above the bolt (`src/lead.rs`).
   - The free fall then shrinks to the slack alone.
3. **The rope solver groups carabiners that touch during the fall, and parts them again.** Today the groups are fixed once, as the rope comes tight. When carabiners come together later, a span shrinks to nothing and the solver fails.
   - Both quickdraw branches need this: `slack-slings` (item 4) and `qd-solve` (item 7).
   - It may be the easiest of the three and could come first.
   - `qd-solve` already has a version of it: `Spans::join` and `Spans::part` in `src/spans.rs`.
   - New mechanism: plan it with the owner.
4. **Slings only pull, for every quickdraw** (branch `slack-slings`, worktree `/home/agent/worktrees/fs-slack`, last commit ddfdf8a, not merged). Main holds every sling but the first at full length, like a rod, which is wrong in about 1 in 7 fuzz setups.
   - **Done:**
     - slack slings;
     - touching carabiners are one bend, their load shared by statics;
     - 36 of 44 setups have no pushing sling;
     - 24 of 91 wrong falls agree with the exact solve.
   - **Left:**
     - Unsettled steps rose from 42,722 to 251,603 (seeds 282, 188, 278) because of the regrouping above.
     - Seeds 142 and 277: a slack first sling lets a light belayer far to the side be lifted past the first quickdraw. Fix the cause, with no exception for the first quickdraw; it may need item 5.
     - The climber's pivot is always the last carabiner. When its sling goes slack, the rope should run from the last taut bend instead (seeds 117, 70, 54). New mechanism.
5. **The belayer's contacts:** ground, rock, anchor and the first quickdraw, solved together.
   - The belayer is pushed out of the rock the shortest way, and slides with friction 0.4.
   - Fixes case 188 (Hard catch, zigzag wall) and seed 118.
   - The 0.3 m stop short of the first carabiner (`STOP_SHORT`) goes. The belay device touches the carabiner and pushes it up instead.
6. **Failed solver steps:** redo the step in smaller steps. Remove the latch that switches the fallback off after 3 failures.
7. **The exact quickdraw solve** (branch `qd-solve`, worktree `/home/agent/worktrees/fs-qd-solve`): finish it and speed it up. What is left is in its last commit's message.
8. **A belayer pulled in from far away** braces their feet against the wall, and that takes time. A draft of the options exists.
9. **A quickdraw draping over a lip:** plan with the owner first.
10. **Code clean-up** left from the frontend review: the click dispatcher, one parser for the link to a setup, CSS by component.
