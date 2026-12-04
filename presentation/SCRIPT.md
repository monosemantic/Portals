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
*Cumulative: ~2:30 -> 3:05*

- **Entry (Step 0 - L1 with inner portal):** Alright, I'll take it from here. So far we've only had portals looking across a room -- what happens when you put two portals facing straight at each other?
- **Click 1 (Step 1 - L1..L5 tunnel, 5 bounces cap):** You get portals inside portals, just like standing between two mirrors. Obviously we can't let it loop forever, so we stop after 5 bounces and put a dark wall at the back.
- **Click 2 (Step 2 - Bottom-up L5 -> Screen wave):** There's a catch with the draw order, though. You can't draw the first doorway if you don't know what goes inside it yet. So we work backwards from the inside out: draw the deepest one (`L5`) first, paste that image into `L4`, and keep passing each finished image outward until it hits your screen. Anything behind you or off-screen gets skipped.
- **Click 3 (Step 3 - Keys 1-5 & GPU pass counter):** While it's running, keys `1` to `5` change how deep we go -- fewer bounces means less work for the GPU, and `3` is our default. Let's look at it live.

---

## D3: Live Demo - Infinite Mirror Hallway (0:50) - Presenter B
*Cumulative: 3:05 -> 3:55*
*Click 4 (`Space` or `PageDown` on S4) switches straight into Chamber 2.*

1. **Press `1`** - "Here's the hallway at depth 1 -- just one bounce before it stops."
2. **Press `3`** - "Depth 3 is our default -- deep enough to look endless without wasting frames."
3. **Press `5`** - "And depth 5 pushes it all the way down the tunnel."
4. **Press `L` and tap `A` / `D` slightly, then `L` off** - "If I press `L`, each bounce gets its own color -- blue, green, yellow, pink, red -- so you can see every separate layer stacked inside."
5. **Optionally press `V` then `V` off** - "And `V` gives us a top-down view so you can see where the virtual cameras sit behind the walls."
6. **Press `PageDown`** - Exit demo and move to S5. *(Always use `PageDown` to exit, not `Space` or `Esc`.)*

---

## S5: Seamless crossing - DROPPABLE (0:30) - Presenter B
*Cumulative: 3:55 -> 4:25 (If past ~4:40 on the clock, press `End` to jump straight to S6.)*

- **Entry (Step 0 - z = 0 line & thin zone):** Okay, last thing -- actually walking through a portal without it glitching. Right here at `z = 0` is the doorway line.
- **Click 1 (Step 1 - p0 -> p1 line check):** If you're moving fast, in just one frame you can jump from in front of the door (`p0`) straight past it (`p1`), completely skipping over that thin strip in the middle. So instead of just checking where you ended up, we draw a line from last frame to this frame and check if it crosses the doorway. If it does, we teleport you right before drawing the frame. If you cross off to the side like the red path, you just hit the wall.
- **Click 2 (Step 2 - Flat sheet vs 15 cm box):** There's also an annoying camera bug when you get within a few centimeters of the door. Every camera erases stuff that's right up against the lens. With a flat sheet like on the left, the lens cuts right through it and flashes the solid wall behind it in your face. To fix that, we cut an actual hole in the wall and turned the portal into a shallow 15 cm box on the right. Even when the front edge gets cut off, you're looking at the side and back walls of the box, which show the exact same view -- so you never see a flash.

---

## S6: Closing (0:20) - Presenter B
*Cumulative: 4:25 -> 4:45*

And that's pretty much our portal engine. Thanks for listening -- happy to answer any questions.
*(For Q&A, press `A` on this slide to open the 3-slide Appendix on the shader, codebase structure, and Split Glass Chamber; press `A` again to return.)*
