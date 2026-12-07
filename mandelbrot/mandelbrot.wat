;; Mandelbrot-Rechenkern in WebAssembly – Textformat (WAT).
;;
;; Der Browser lädt nicht diese Datei, sondern die daraus übersetzte Binärdatei
;; mandelbrot.wasm. Nach einer Änderung hier neu übersetzen (wabt aus npm):
;;
;;   npx -p wabt wat2wasm mandelbrot/mandelbrot.wat -o mandelbrot/mandelbrot.wasm
;;
;; und danach WASM_VERSION in mandelbrot.js anpassen (ein Test nennt den Wert).
;;
;; WebAssembly ist eine Stackmaschine: Befehle nehmen ihre Argumente vom Stapel
;; und legen das Ergebnis wieder darauf. (f64.mul (local.get $a) (local.get $b))
;; ist nur eine lesbarere Schreibweise für:  local.get $a  local.get $b  f64.mul
;;
;; Speicheraufteilung (ein gemeinsamer linearer Speicher, den JavaScript als
;; ArrayBuffer sieht):
;;   Byte 0 … 8191   Farbpalette, 2048 Farben zu je 4 Bytes (RGBA), von JS gefüllt
;;   ab Byte 8192    das Bild, 4 Bytes (RGBA) pro Pixel, Zeile für Zeile

(module
  ;; Aus JavaScript importiert: WebAssembly hat keinen eingebauten Logarithmus.
  (import "math" "log" (func $log (param f64) (result f64)))

  ;; Der Speicher: anfangs 1 Seite (64 KiB). JavaScript vergrößert ihn mit
  ;; memory.grow(), sobald das Bild mehr Platz braucht.
  (memory (export "memory") 1)

  (global $PALETTE_SIZE i32 (i32.const 2048))
  (global $IMAGE_OFFSET i32 (i32.const 8192))

  ;; Fluchtzeit eines Punktes c = cx + cy·i.
  ;; Rückgabe: -1, wenn der Punkt in der Mandelbrot-Menge liegt (maxIter erreicht),
  ;; sonst eine "glatte" Iterationszahl (Kommazahl), damit die Farben ohne
  ;; sichtbare Stufen ineinander übergehen.
  (func $escape (export "escape")
    (param $cx f64) (param $cy f64) (param $maxIter i32) (result f64)
    (local $x f64) (local $y f64)   ;; z = x + y·i
    (local $x2 f64) (local $y2 f64) ;; x², y²
    (local $q f64) (local $t f64)
    (local $i i32)

    ;; Schnelltest 1: liegt c in der großen Herzform (Kardioide)?
    ;; q = (cx - 1/4)² + cy²;  innen, wenn q·(q + cx - 1/4) <= cy²/4
    (local.set $t (f64.sub (local.get $cx) (f64.const 0.25)))
    (local.set $y2 (f64.mul (local.get $cy) (local.get $cy)))
    (local.set $q (f64.add (f64.mul (local.get $t) (local.get $t)) (local.get $y2)))
    (if (f64.le (f64.mul (local.get $q) (f64.add (local.get $q) (local.get $t)))
                (f64.mul (f64.const 0.25) (local.get $y2)))
      (then (return (f64.const -1))))

    ;; Schnelltest 2: liegt c im Kreis links daneben? (cx + 1)² + cy² <= 1/16
    (local.set $t (f64.add (local.get $cx) (f64.const 1)))
    (if (f64.le (f64.add (f64.mul (local.get $t) (local.get $t)) (local.get $y2))
                (f64.const 0.0625))
      (then (return (f64.const -1))))

    ;; Eigentliche Iteration: z ← z² + c, bis |z| > 16 oder maxIter erreicht.
    (local.set $x (f64.const 0))
    (local.set $y (f64.const 0))
    (local.set $x2 (f64.const 0))
    (local.set $y2 (f64.const 0))
    (local.set $i (i32.const 0))
    (block $done
      (loop $iterate
        ;; |z|² = x² + y² > 256  → entkommen
        (br_if $done (f64.gt (f64.add (local.get $x2) (local.get $y2)) (f64.const 256)))
        (br_if $done (i32.ge_s (local.get $i) (local.get $maxIter)))
        ;; y = 2xy + cy ;  x = x² - y² + cx
        (local.set $y (f64.add (f64.mul (f64.mul (f64.const 2) (local.get $x)) (local.get $y))
                               (local.get $cy)))
        (local.set $x (f64.add (f64.sub (local.get $x2) (local.get $y2)) (local.get $cx)))
        (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
        (local.set $y2 (f64.mul (local.get $y) (local.get $y)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $iterate)))

    (if (i32.ge_s (local.get $i) (local.get $maxIter))
      (then (return (f64.const -1))))

    ;; Glättung: i + 1 - log2(ln|z|)  =  i + 1 - ln(ln(|z|²)/2) / ln 2
    ;; (nie kleiner als 0, damit weit draußen liegende Punkte nicht als "innen" gelten)
    (f64.max (f64.const 0) (f64.sub
      (f64.convert_i32_s (i32.add (local.get $i) (i32.const 1)))
      (f64.div
        (call $log (f64.mul (f64.const 0.5)
                            (call $log (f64.add (local.get $x2) (local.get $y2)))))
        (f64.const 0.6931471805599453)))))

  ;; Berechnet die Bildzeilen rowStart … rowEnd-1 eines Bildes der Breite width.
  ;; Pixel (px, py) entspricht dem Punkt c = (x0 + px·step) + (y0 + py·step)·i.
  ;; density: wie schnell die Farben pro Iteration durch die Palette laufen.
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
        ;; Adresse des ersten Pixels dieser Zeile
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
                ;; in der Menge: schwarz (R=G=B=0, A=255; little-endian)
                (local.set $color (i32.const 0xff000000)))
              (else
                ;; Palettenfarbe: Index = floor(mu·density) mod 2048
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
