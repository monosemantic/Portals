# Portals - Presenting & Setup Guide

## 1. How to Run the Deck

The Three.js app uses ES modules (`import * as THREE from 'three'`), so you MUST serve `monosemantic-portals/` over HTTP (opening `index.html` with `file://` will block the live demo and trigger fallback mode).

From the `monosemantic-portals/` directory:

```bash
python -m http.server 8000
```

Then open in Chrome or Edge:

```
http://localhost:8000/presentation/
```

Optional URL parameters:
- `?s=3` - Jump straight to slide 3 (1 to 6).
- `?demo=off` - Play the recorded fallback `.mp4` clips full-bleed instead of the live WebGL iframe (nothing about this flag is shown on screen).

---

## 2. Key Cheat Sheet

### Outside Demo Mode (on Slides)
| Key | Action |
| :--- | :--- |
| `Space` / `Right` / `PageDown` | Next build step, launch demo (on demo slides), or next slide |
| `Left` / `PageUp` | Previous build step or previous slide |
| `F` | Toggle fullscreen (recommended before starting) |
| `T` | Toggle elapsed-time clock in top-right corner (off by default) |
| `A` | On S6 Closing: open Q&A Appendix (press `A` again to return to S6) |
| `Home` / `End` | Jump to S1 or S6 |

### Inside Demo Mode (Live WebGL App)
The presentation captures ONLY `PageDown` and `PageUp` while in demo mode so that all game keys go straight to Three.js without conflict.

| Key | Action |
| :--- | :--- |
| `PageDown` | Exit demo and go to next slide |
| `PageUp` | Exit demo and return to current slide |
| `W A S D` / Arrows | Walk / strafe (active immediately without clicking!) |
| Click + Drag / `Shift` | Look around / toggle Shift Lock |
| `O` | Toggle oblique near-plane clipping (D2) |
| `1`, `3`, `5` | Set recursion depth 1 to 5 (D3) |
| `L` | Toggle recursion level colours (D3) |
| `V` | Toggle Bird's-Eye debug view, `Q`/`E` orbit (D3 optional) |
| `R` | Respawn in current chamber if disoriented |

---

## 3. Rehearsal & Timing Tips

1. **Use `PageDown` / `PageUp` with a USB clicker or laptop keys during demos:** Do NOT press `Space` or `Esc` to exit a demo, and do NOT rely on `Esc` (the browser uses `Esc` to release Pointer Lock). `PageDown` cleanly exits the demo, releases pointer lock, focuses the deck, and advances to the next slide.
2. **Focus works automatically:** Entering a demo focuses the iframe window (`iframe.contentWindow.focus()`), so you can press `W` or `O` or `1`/`3`/`5` right away without clicking inside the canvas.
3. **Dropping S5 if running long:** Check the `T` clock after D3. If you are past `04:40` (with a 5-6 minute limit), skip S5 (`Seamless crossing`) by pressing `PageDown` from the end of D3, stepping past S5 if needed, and closing on S6.
4. **D1 -> D2 continuity:** D1 and D2 share the exact same Chamber 1 session. If you walked far off-axis in D1 and do not see a portal at the start of D2, press `R` once to snap back to Chamber 1's spawn facing the blue portal.
5. **Q&A Appendix:** On S6 (`Thank you`), press `A` to jump to the 3 appendix slides (`portalShader.js`, `src/` architecture, and `Split Glass Chamber`), or press `PageUp` from S6 if a teammate wants to re-open a demo.
6. **Offline backup:** If classroom Wi-Fi drops, Three.js (`cdn.jsdelivr.net`) and Google Fonts will not load unless cached. Keep `?demo=off` in mind as an instant static fallback (`http://localhost:8000/presentation/?demo=off`), or host a local copy of `three@0.128.0` in `presentation/vendor/` if needed before class.
