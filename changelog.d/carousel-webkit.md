fix(carousel): every mouse drag ends in WebKit

In Linux WebKit (GNOME Web) a second mouse drag on a carousel never received its pointerup, so the track stayed where the drag left it, unsnapped, and later drags went nowhere. The drag now scrolls the track once per frame, and every drag ends and snaps.
