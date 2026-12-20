# Rules

| Result                          | Points                          |
|---------------------------------|---------------------------------|
| Razorback (*selällään*)         | 5                               |
| Trotter (*jaloillaan*)          | 5                               |
| Snouter (*kärsällään*)          | 10                              |
| Leaning Jowler (*poskellaan*)   | 15                              |
| Double                          | 4 × the single value            |
| Both pigs on the same side      | 1                               |
| Opposite sides (pig out)        | the turn's points are lost      |
| Pigs touching                   | all of the player's points lost |

Two scoring pigs add up. The first player to reach 100 wins immediately.

## Claude's strategy

Claude picks a bank limit at the start of each turn:

| Situation                        | Limit |
|----------------------------------|------:|
| Default                          |    20 |
| Behind by 20 or more             |    25 |
| Opponent has 80 or more          |    35 |

## Watch mode

`index.html?katso` lets Claude play a bot that banks at a fixed limit
(default 25, set with `&raja=30`). The statistics page compares Claude, the
bot and other limits over simulated games.
