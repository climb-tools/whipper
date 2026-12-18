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
3. **Slings only pull, for every quickdraw** (branch `slack-slings`, in progress).
   - Carabiners that touch are one bend, their load shared by statics.
   - Seeds 142 and 277 must be fixed by their cause, with no exception for the first quickdraw.
4. **The belayer's contacts:** ground, rock, anchor and the first quickdraw, solved together.
   - The belayer is pushed out of the rock the shortest way, and slides with friction 0.4.
   - Fixes case 188 (Hard catch, zigzag wall) and seed 118.
   - The 0.3 m stop short of the first carabiner (`STOP_SHORT`) goes. The belay device touches the carabiner and pushes it up instead.
5. **Failed solver steps:** redo the step in smaller steps. Remove the latch that switches the fallback off after 3 failures.
6. **The exact quickdraw solve** (branch `qd-solve`): finish it and speed it up. What is left is in its last commit's message.
7. **A belayer pulled in from far away** braces their feet against the wall, and that takes time. A draft of the options exists.
8. **A quickdraw draping over a lip:** plan with the owner first.
9. **Code clean-up** left from the frontend review: the click dispatcher, one parser for the link to a setup, CSS by component.
10. **Texts on the wall configuration page:** ask the owner which.
11. **Questions for the owner:**
    - the default carabiner friction, 0.17 or 0.20;
    - whether results that looked too small (Hard catch, weights, zigzag) need other guesses;
    - HowNOT2's data, once hownot2.com is allowed for the sandbox.
