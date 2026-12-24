# SRP Aim Lines

Animated aiming arcs for any game system on Foundry v14 (dnd5e, pf2e, projectfu, …), with the distance.

![Aim lines curving from one token to two targets, with the distance on each](https://srpmango.com/static/w/readme-aim.webp)

<table>
  <tr>
    <td valign="top" width="50%"><img src="https://srpmango.com/static/w/readme-aim-2.webp" alt="Distance on the line"><br><b>Distance on the line</b><br>Read the range to each target without the ruler.</td>
    <td valign="top" width="50%"><img src="https://srpmango.com/static/w/readme-aim-3.webp" alt="Area skills"><br><b>Area skills</b><br>The area spins open until it reaches its real size.</td>
  </tr>
</table>

- Distance: the system's own `Token#distanceTo` when it has one (pf2e); otherwise Foundry's grid with the world's
  diagonal rule, between the nearest squares the two tokens stand on, with elevation.

- Select a token and hover another: faint dashed arc and distance, only for you.
- Target it: the arrow flies out and everyone sees it. Lines use the account colour of whoever is aiming.
- Lines start from every token you have selected (Shift+click for a group), or from your character's token.
- Players never see a line to or from a token they cannot see.
- Areas (burst, cone, line, emanation, square) spin and grow to full size when pressed and when placed. Looks only.
  Any region Foundry marks as a template (`flags.core.MeasuredTemplate`: dnd5e and legacy MeasuredTemplates) or pf2e's areas.
- Works in Rutz's Tactics View (`rutz-diorama`): arcs go from standee to standee, and back to the 2D map when it closes.
- Settings (per user): whose lines, hover preview, motion.

## Install

In Foundry's **Add-on Modules** tab press **Install Module** and paste this into **Manifest URL**:

```
https://github.com/srpthemangoeater/srp-aim-lines/releases/latest/download/module.json
```

## Compatibility

| | Supported | Tested on |
| --- | --- | --- |
| **Foundry VTT** | 14 | 14.368 |
| **Game system** | Any | D&D 5e (`dnd5e`) 6.0.5, Pathfinder 2e (`pf2e`) 8.5.1 |

Systems with their own way to measure, such as Pathfinder 2e, give the distance themselves. Every other system uses the grid and diagonal rule of your world. Foundry 13 and older are not supported. Foundry 15 has not been tried.

## License

[MIT](LICENSE). Made with the help of AI (Claude).

The pictures in this README are not covered by the MIT License. Figures in the pictures: stage costume designs by Wilhelm (William Charles Pitcher, 1858-1925), © Victoria and Albert Museum, London. Maps: [2-Minute Tabletop](https://2minutetabletop.com/) (CC BY-NC 4.0).

## Tests

`npm test`
