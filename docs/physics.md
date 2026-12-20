# Physics

The visible pig is decorative. The collider in `src/js/physics.js` decides
the result.

- **Body:** a box with flat sides and back, plus a sphere for a round rear
  end, so the pig cannot stand on its tail.
- **Head, snout, ears and legs:** separate shapes. The front legs are splayed
  slightly.
- **Centre of mass:** shifted towards the head (`CX`).
- **Ear plates:** thin invisible boxes under the ears (`pl`, `pw`, `pang`,
  `ptilt`, `pdx`, `pdy`, `pdz`) let the pig rest leaning on an ear (Leaning
  Jowler). The pose is a knife-edge: a slightly larger plate makes Leaning
  Jowler common but takes every Snouter.
- **Damping:** once a pig slows down near the table, strong damping (`ad2`,
  `ld2`) stops it quickly, so a throw takes about three seconds.

## Pose classification

`classify` uses each pig's orientation and which parts touch the table:

- ear down and leaning forward: Leaning Jowler (*poskellaan*)
- snout down and leaning forward: Snouter (*kärsällään*)
- otherwise side, back or feet, from the orientation
- pigs touching each other: all points lost
- off the table, leaning on the rim or unclear: rethrow

## Measured distribution

12,000 throws (four runs of `node tools/measure.mjs 3000`):

| Pose                          | Physics pigs | Real pigs (Kern 2006) |
|-------------------------------|-------------:|----------------------:|
| Side (both)                   |       57.5 % |                65.1 % |
| Razorback (*selällään*)       |       27.1 % |                22.4 % |
| Trotter (*jaloillaan*)        |       11.1 % |                 8.8 % |
| Snouter (*kärsällään*)        |        3.6 % |                 3.0 % |
| Leaning Jowler (*poskellaan*) |       0.65 % |                0.61 % |
| Pigs touching (per throw)     |        0.8 % |      ~0.3 % (estimate) |

After changing `PIG` in `physics.js`, measure again and update `PHYS` in
`rules.js`. The statistics page simulates thousands of games from those
numbers instead of throwing each one.
