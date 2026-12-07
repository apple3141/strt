;; Mandelbrot engine in WebAssembly – text format (WAT).
;;
;; The browser does not load this file but the binary mandelbrot.wasm compiled
;; from it. After a change here, recompile (wabt from npm):
;;
;;   npx -p wabt wat2wasm mandelbrot/mandelbrot.wat -o mandelbrot/mandelbrot.wasm
;;
;; and then update WASM_VERSION in mandelbrot.js (a test names the value).
;;
;; WebAssembly is a stack machine: instructions pop their arguments off the stack
;; and push their result back onto it. (f64.mul (local.get $a) (local.get $b))
;; is just a more readable way of writing:  local.get $a  local.get $b  f64.mul
;;
;; Memory layout (one shared linear memory, which JavaScript sees as an
;; ArrayBuffer):
;;   bytes 0 … 8191   color palette, 2048 colors of 4 bytes each (RGBA), filled by JS
;;   from byte 8192   the image, 4 bytes (RGBA) per pixel, row by row

(module
  ;; Imported from JavaScript: WebAssembly has no built-in logarithm.
  (import "math" "log" (func $log (param f64) (result f64)))

  ;; The memory: initially 1 page (64 KiB). JavaScript grows it with
  ;; memory.grow() as soon as the image needs more space.
  (memory (export "memory") 1)

  (global $PALETTE_SIZE i32 (i32.const 2048))
  (global $IMAGE_OFFSET i32 (i32.const 8192))

  ;; Escape time of a point c = cx + cy·i.
  ;; Returns -1 if the point is in the Mandelbrot set (maxIter reached),
  ;; otherwise a "smooth" iteration count (a float), so that the colors blend
  ;; into each other without visible bands.
  (func $escape (export "escape")
    (param $cx f64) (param $cy f64) (param $maxIter i32) (result f64)
    (local $x f64) (local $y f64)   ;; z = x + y·i
    (local $x2 f64) (local $y2 f64) ;; x², y²
    (local $q f64) (local $t f64)
    (local $i i32)
    (local $ox f64) (local $oy f64)          ;; saved z for the cycle check
    (local $steps i32) (local $window i32)

    ;; Quick test 1: is c inside the large heart shape (cardioid)?
    ;; q = (cx - 1/4)² + cy²;  inside if q·(q + cx - 1/4) <= cy²/4
    (local.set $t (f64.sub (local.get $cx) (f64.const 0.25)))
    (local.set $y2 (f64.mul (local.get $cy) (local.get $cy)))
    (local.set $q (f64.add (f64.mul (local.get $t) (local.get $t)) (local.get $y2)))
    (if (f64.le (f64.mul (local.get $q) (f64.add (local.get $q) (local.get $t)))
                (f64.mul (f64.const 0.25) (local.get $y2)))
      (then (return (f64.const -1))))

    ;; Quick test 2: is c inside the circle to its left? (cx + 1)² + cy² <= 1/16
    (local.set $t (f64.add (local.get $cx) (f64.const 1)))
    (if (f64.le (f64.add (f64.mul (local.get $t) (local.get $t)) (local.get $y2))
                (f64.const 0.0625))
      (then (return (f64.const -1))))

    ;; The actual iteration: z ← z² + c, until |z| > 16 or maxIter is reached.
    ;;
    ;; Cycle check (Brent's method): points inside the set usually end up in a
    ;; cycle that repeats exactly in floating point. z is saved at the end of
    ;; windows of growing length; if z ever equals the saved value again, the
    ;; point can never escape and the loop stops early instead of running all
    ;; maxIter iterations. Points that escape never repeat, so they are unaffected.
    (local.set $ox (f64.const 0))
    (local.set $oy (f64.const 0))
    (local.set $steps (i32.const 0))
    (local.set $window (i32.const 8))
    (local.set $x (f64.const 0))
    (local.set $y (f64.const 0))
    (local.set $x2 (f64.const 0))
    (local.set $y2 (f64.const 0))
    (local.set $i (i32.const 0))
    (block $done
      (loop $iterate
        ;; |z|² = x² + y² > 256  → escaped
        (br_if $done (f64.gt (f64.add (local.get $x2) (local.get $y2)) (f64.const 256)))
        (br_if $done (i32.ge_s (local.get $i) (local.get $maxIter)))
        ;; y = 2xy + cy ;  x = x² - y² + cx
        (local.set $y (f64.add (f64.mul (f64.mul (f64.const 2) (local.get $x)) (local.get $y))
                               (local.get $cy)))
        (local.set $x (f64.add (f64.sub (local.get $x2) (local.get $y2)) (local.get $cx)))
        (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
        (local.set $y2 (f64.mul (local.get $y) (local.get $y)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        ;; back at a saved value → periodic, inside the set
        (if (i32.and (f64.eq (local.get $x) (local.get $ox))
                     (f64.eq (local.get $y) (local.get $oy)))
          (then (return (f64.const -1))))
        (local.set $steps (i32.add (local.get $steps) (i32.const 1)))
        (if (i32.gt_s (local.get $steps) (local.get $window))
          (then
            (local.set $steps (i32.const 0))
            (local.set $window (i32.shl (local.get $window) (i32.const 1)))
            (local.set $ox (local.get $x))
            (local.set $oy (local.get $y))))
        (br $iterate)))

    (if (i32.ge_s (local.get $i) (local.get $maxIter))
      (then (return (f64.const -1))))

    ;; Smoothing: i + 1 - log2(ln|z|)  =  i + 1 - ln(ln(|z|²)/2) / ln 2
    ;; (never below 0, so that points far outside are not taken as "inside")
    (f64.max (f64.const 0) (f64.sub
      (f64.convert_i32_s (i32.add (local.get $i) (i32.const 1)))
      (f64.div
        (call $log (f64.mul (f64.const 0.5)
                            (call $log (f64.add (local.get $x2) (local.get $y2)))))
        (f64.const 0.6931471805599453)))))

  ;; Computes the image rows rowStart … rowEnd-1 of an image of the given width.
  ;; Pixel (px, py) corresponds to the point c = (x0 + px·step) + (y0 + py·step)·i.
  ;; density: how fast the colors cycle through the palette per iteration.
  (func (export "render")
    (param $width i32) (param $rowStart i32) (param $rowEnd i32)
    (param $x0 f64) (param $y0 f64) (param $step f64)
    (param $maxIter i32) (param $density f64)
    (local $px i32) (local $py i32)
    (local $cy f64) (local $mu f64)
    (local $addr i32) (local $color i32) (local $index i32)

    (local.set $py (local.get $rowStart))
    (block $rowsDone
      (loop $rows
        (br_if $rowsDone (i32.ge_s (local.get $py) (local.get $rowEnd)))
        (local.set $cy (f64.add (local.get $y0)
                                (f64.mul (f64.convert_i32_s (local.get $py)) (local.get $step))))
        ;; address of the first pixel of this row
        (local.set $addr (i32.add (global.get $IMAGE_OFFSET)
                                  (i32.shl (i32.mul (local.get $py) (local.get $width))
                                           (i32.const 2))))
        (local.set $px (i32.const 0))
        (block $colsDone
          (loop $cols
            (br_if $colsDone (i32.ge_s (local.get $px) (local.get $width)))
            (local.set $mu
              (call $escape
                (f64.add (local.get $x0)
                         (f64.mul (f64.convert_i32_s (local.get $px)) (local.get $step)))
                (local.get $cy)
                (local.get $maxIter)))
            (if (f64.lt (local.get $mu) (f64.const 0))
              (then
                ;; inside the set: black (R=G=B=0, A=255; little-endian)
                (local.set $color (i32.const 0xff000000)))
              (else
                ;; palette color: index = floor(mu·density) mod 2048
                (local.set $index
                  (i32.rem_u
                    (i32.trunc_sat_f64_u (f64.mul (local.get $mu) (local.get $density)))
                    (global.get $PALETTE_SIZE)))
                (local.set $color (i32.load (i32.shl (local.get $index) (i32.const 2))))))
            (i32.store (local.get $addr) (local.get $color))
            (local.set $addr (i32.add (local.get $addr) (i32.const 4)))
            (local.set $px (i32.add (local.get $px) (i32.const 1)))
            (br $cols)))
        (local.set $py (i32.add (local.get $py) (i32.const 1)))
        (br $rows)))))
