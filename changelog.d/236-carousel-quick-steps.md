fix(carousel): quick presses all count

Arrow keys, Previous and Next, and `scrollPrev()` and `scrollNext()` called while a slide is still scrolling now step from the slide it is heading to, with and without `opts.loop`. Two quick presses used to move one slide, and a press back used to be dropped. A wheel, touch or drag drops the steps still to come.
