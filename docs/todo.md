# Whipper: to do

In the owner's order. A new physical mechanism is planned with the owner before it is built.

The new engine (branch `worktree-engine2`, `docs/plan/engine-plan.md`) covers items 3, 4, 6 and 7 and most of 5,
and has a first version of 9. They stay listed until the owner has looked at it; each says what it has.

1. **Climber and belayer in 3D.** One project.
   - **Climber:** placed sideways of the last quickdraw, in the Front view, like the belayer. They fall until the rope comes tight, then swing as a pendulum across the wall. On a slab they slide sideways, with friction 0.4. Only the speed toward the wall counts as impact.
   - **Belayer:** one standing exactly under the first bolt can now only move up and down. They need to move in every direction.
   - The rope bending over a rock edge above the last quickdraw has to work for a climber off to the side.
   - **Page:** a sideways handle for the climber in the Front view; the film; the link to a setup; the CSV.
2. **Climber from 0 m above the last bolt, down to the harness at the last carabiner.**
   - Today the page's lowest is 0.4 m (`ABOVE_MIN` in `web/src/0_wall.js`), and the engine refuses a negative height above the bolt (`src/lead.rs`).
   - The free fall then shrinks to the slack alone.
3. **The rope solver groups carabiners that touch during the fall, and parts them again.** *New engine: carabiners that meet push each other along the rope and part again; a piece of rope of no length is no trouble to the solver.* Today the groups are fixed once, as the rope comes tight. When carabiners come together later, a span shrinks to nothing and the solver fails.
   - The quickdraw branch `slack-slings` (item 4) needs this.
   - It may be the easiest of the three and could come first.
   - New mechanism: plan it with the owner.
4. **Slings only pull, for every quickdraw** *(new engine: every sling only pulls; the rope runs to the climber from wherever it last bends, quickdraw or rock)* (branch `slack-slings`, worktree `/home/agent/worktrees/fs-slack`, last commit ddfdf8a, not merged). Main holds every sling but the first at full length, like a rod, which is wrong in about 1 in 7 fuzz setups.
   - **Done:**
     - slack slings;
     - touching carabiners are one bend, their load shared by statics;
     - 36 of 44 setups have no pushing sling;
     - 24 of 91 wrong falls agree with the exact solve.
   - **Left:**
     - Unsettled steps rose from 42,722 to 251,603 (seeds 282, 188, 278) because of the regrouping above.
     - Seeds 142 and 277: a slack first sling lets a light belayer far to the side be lifted past the first quickdraw. Fix the cause, with no exception for the first quickdraw; it may need item 5.
     - The climber's pivot is always the last carabiner. When its sling goes slack, the rope should run from the last taut bend instead (seeds 117, 70, 54). New mechanism.
5. **The belayer's contacts:** ground, rock, anchor and the first quickdraw, solved together. *New engine: the belayer is pushed out of the rock the shortest way (case 188 is sane), and pushes the first carabiner up its sling; they are still stopped 0.3 m short of it, and the contacts are not yet solved together.*
   - The belayer is pushed out of the rock the shortest way, and slides with friction 0.4.
   - Fixes case 188 (Hard catch, zigzag wall) and seed 118.
   - The 0.3 m stop short of the first carabiner (`STOP_SHORT`) goes. The belay device touches the carabiner and pushes it up instead.
6. **Failed solver steps:** *(new engine: none in the 300 fuzz setups)* redo the step in smaller steps. Remove the latch that switches the fallback off after 3 failures.
7. **The exact quickdraw solve:** done in the new engine, as `src/path.rs`. The branch that began it is removed.
8. **A belayer pulled in from far away** braces their feet against the wall, and that takes time. A draft of the options exists.
9. **A quickdraw draping over a lip:** plan with the owner first. *New engine: a sling bends over the rock's edges; not yet looked at with the owner.*
10. **Code clean-up** left from the frontend review: the click dispatcher, one parser for the link to a setup, CSS by component.
