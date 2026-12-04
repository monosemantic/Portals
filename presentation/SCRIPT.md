# Portals - Speaker Script

- **Total target time:** 4:45 timed content (leaves a 0:45 buffer inside the 5 to 6 minute slot).
- **Presenters (assumed two-person split):** Presenter A covers S1, S2, D1, S3, D2. Presenter B covers S4, D3, S5 (optional), S6. If presenting solo, read all lines straight through.
- **Press `T`** at the start if you want a small elapsed clock in the top-right corner.

---

## S1: Title (0:10) - Presenter A
*Cumulative: 0:10*

Hi everyone. Our Three.js project is Portals: you look through a doorway, walk into it, and come out somewhere else in real time.

---

## S2: The trick (0:40) - Presenter A
*Cumulative: 0:50*

- **Entry:** How does the illusion work? We never actually cut a hole in the wall. Cutting meshes every frame is slow and messy.
- **Click 1 (player walks):** Instead, each doorway is just a flat panel on the wall. As you walk toward the blue portal, the engine tracks where you are relative to it.
- **Click 2 (second camera):** A second camera sits behind the orange exit, facing back into the room at your exact angle.
- **Click 3 (live texture):** We save what that second camera sees into an offscreen texture every frame.
- **Click 4 (onto doorway + screenshot):** Then we paint that image onto the blue doorway using the same lens, so it reads like real depth instead of a flat TV screen.

---

## D1: Live Demo - Chamber 1 (0:30) - Presenter A
*Cumulative: 1:20*
*Press `Space` or `PageDown` to enter the live demo (keyboard focus transfers automatically).*

1. **Hold `W`** - "Here we are in Chamber 1 facing the blue portal."
2. **Walk straight into the blue doorway** - "As we walk in, we come straight out of the orange wall."
3. **Drag mouse slightly (or hold `A`/`D`)** - "Same position, same movement, looking right back into the room."
4. **Press `PageDown`** - Leave demo and advance to S3.

---

## S3: The wall problem (0:50) - Presenter A
*Cumulative: 2:10*

- **Entry:** Here is the catch: Camera 2 has to sit behind the exit wall.
- **Click 1 (red decoy):** We placed a red block right behind that wall, and Camera 2 hits it instead of the room.
- **Click 2 (cutoff plane):** Every camera already has a near cutoff plane just in front of its lens.
- **Click 3 (tilt onto door):** Using Eric Lengyel's method from 2004, we edit one row of the projection matrix so that cutoff tilts flat onto the doorway. Now the GPU skips everything behind it.
- **Click 4 (before / after wipe):** Here is Chamber 1 with clipping off on the left, and clipping on on the right.

---

## D2: Live Demo - Oblique Clipping Toggle (0:20) - Presenter A
*Cumulative: 2:30*
*Press `Space` or `PageDown` to return to Chamber 1.*

1. **Face a portal (press `R` if needed)** - "Let's test it live right here."
2. **Press `O`** - "With clipping off, that red block fills the doorway."
3. **Press `O`** - "Press O again, and the GPU cuts it right out."
4. **Press `PageDown`** - Leave demo and advance to S4.

---

## S4: Portals inside portals (0:35) - Presenter B
*Cumulative: 3:05*

- **Entry:** What happens when two portals face each other? Each doorway shows another copy inside it.
- **Click 1 (nested frames):** We stop after 5 levels deep, ending in a dark cap.
- **Click 2 (render order):** To build the image, we render the deepest level first and pass each finished picture outward until it hits your screen, skipping any portal you cannot see.
- **Click 3 (depth keys 1-5):** Keys 1 to 5 change the depth live; default is 3.

---

## D3: Live Demo - Infinite Mirror Hallway (0:50) - Presenter B
*Cumulative: 3:55*
*Press `Space` or `PageDown` to switch into Chamber 2.*

1. **Press `1`** - "At 1 bounce, you only see one step in."
2. **Press `3`** - "Depth 3 is our default balance."
3. **Press `5`** - "Depth 5 gives the full mirror hallway."
4. **Press `L` and tap `A` or `D`** - "Pressing L tints each bounce by depth, from blue at level 1 down to red at level 5."
5. **Press `L` (off), optionally press `V`** - "Optional top-down view shows your camera and the virtual portal cameras from above."
6. **Press `PageDown`** - Leave demo and advance to S5.

---

## S5: Seamless crossing - DROPPABLE (0:30) - Presenter B
*Cumulative: 4:25 (Skip straight to S6 with `PageDown` if clock is past 4:40)*

- **Entry:** One last detail: fast players should never glitch past a doorway.
- **Click 1 (whole step check):** Instead of only checking where you end up, we test the line from last frame to now against the doorway plane.
- **Click 2 (15 cm box):** And each portal sits in a shallow 15 cm box so the wall never flashes right as your camera steps across.

---

## S6: Closing (0:20) - Presenter B
*Cumulative: 4:45*

To recap: a second camera paints each doorway live, a tilted cutoff plane hides walls in the way, and path checks keep walking through clean.
Thanks for listening. Any questions?
*(For Q&A, press `A` to open the 3-slide Appendix on the shader, codebase structure, and Split Glass Chamber.)*
