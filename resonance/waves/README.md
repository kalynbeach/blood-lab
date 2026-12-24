# Waves

`waves.solve` returns the steady harmonic response of a thin rectangular plate to two point forces. It needs no clock, renderer, or host services.

```blood
let plate = waves.Plate { hz: waves.frequency(1.0, 5, 7), ax: 0.5, ay: 0.5, ..waves.Plate.new() }
let field = waves.solve(plate, 129)
let center = field.samples[64 * 129 + 64]
```

## Inputs

The plate is 400 mm wide and 1 mm thick. All four edges have simple supports. Displacement and normal bending moment vanish along each edge. The aluminum model uses Young's modulus 69 GPa, density 2700 kg/m³ and Poisson's ratio 0.33.

| Parameter | Meaning |
| --- | --- |
| `aspect` | Width divided by height. The width stays fixed. |
| `hz` | Drive frequency in hertz, shared by both forces. |
| `damping` | Positive modal damping ratio. For example, 0.005 means 0.5% of critical damping. |
| `ax`, `ay`, `bx`, `by` | Driver coordinates in fractions of the width and height, between 0 and 1. |
| `gain`, `phase` | B's force amplitude relative to A and its phase lead in degrees. |
| `side` | Samples per axis, including both endpoints. Use 161 for the instrument grid. |

## Response

For normalized coordinates $x,y$, each mode has shape $S_{mn}=\sin(m\pi x)\sin(n\pi y)$. The indices count half waves across the width $a$ and height $b$. For thickness $h$, density $\rho$, Young's modulus $E$ and Poisson's ratio $\nu$, the bending rigidity and natural frequency are

$$
D=\frac{Eh^3}{12(1-\nu^2)},\qquad
f_{mn}=\frac{\pi}{2}\sqrt{\frac{D}{\rho h}}\left(\frac{m^2}{a^2}+\frac{n^2}{b^2}\right).
$$

The solver sums the 196 modes with both indices between 1 and 14. Each has modal mass $M=\rho hab/4$. For drive angular frequency $\omega$, natural angular frequency $\omega_{mn}=2\pi f_{mn}$, damping ratio $\zeta$, gain $g$ and phase $\phi$ in radians, each mode contributes

$$
S_{mn}(x,y)\frac{S_{mn}(A)+g e^{i\phi} S_{mn}(B)}
{M(\omega_{mn}^2-\omega^2+2i\zeta\omega_{mn}\omega)}.
$$

- `field.modes` lists the modes in descending order of coefficient magnitude, in m/N of force at A.
- `field.peak` is the largest magnitude of the summed complex response on the sampled grid, in m/N.
- `field.samples[y * side + x]` holds the complex response divided by that peak. Exact cancellation returns a zero grid. At drive phase θ, the normalized displacement is `re * cos(θ) - im * sin(θ)`. A node stays at zero throughout a cycle.

The model assumes small deflections. A large compliance near resonance does not imply that a real plate stays linear under a full newton. The finite mode count limits detail near point loads, especially away from resonances. For example, at 1450 Hz on the square plate with a central driver and 0.25% damping, the response at the driver differs from a 60 × 60 mode calculation by about 21% of that calculation’s peak. The solver omits transients and grain mechanics.

See Arthur Leissa's [Vibration of Plates](https://ntrs.nasa.gov/citations/19700009156) for the natural modes. [El Khannoussi et al., equations 1–4](https://congress.cimne.com/eccomas/proceedings/compdyn2011/compdyn2011_full/160.pdf#page=3) give the supported boundary conditions and modal expansion for a distributed load. Waves uses point loads and a common damping ratio.

## Frequency trace

`waves.rms(plate, frequencies)` returns one spatial root mean square amplitude per drive frequency, in m/N. Orthogonality of the sine modes makes the value half the square root of the sum of squared coefficient magnitudes. This describes the whole plate. A probe at one location can miss a mode when the probe lies on a node.

The instrument samples a uniform frequency grid and each natural frequency in range. To resolve narrow peaks it samples on either side of each mode, starting at a distance of `damping × natural frequency` and doubling that distance until it reaches the grid spacing. The graph spans 80 dB relative to the highest sampled RMS value. Its height differs from the **Peak** readout, which measures the greatest sampled displacement amplitude at the selected frequency. The horizontal position of a peak can shift slightly with damping.
