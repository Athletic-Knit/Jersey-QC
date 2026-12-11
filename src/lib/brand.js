// "Jersey QC" beside the Athletic Knit logo, lined up with the logo's own "Athletic Knit" lettering (the
// owner, 30 Nov 2026: "make sure they are lined up"). Measured on the logo as the app draws it (a close-up of
// the set-out screen at 3x): its capitals ("A", "K", the "h" and "l") are 0.49 of the logo's height and stand
// on a baseline at 0.65 of it. Barlow Condensed 700 (the app's display face) has capitals 0.70 of its size and
// a line 1.2 of its size (ascent 1.0, descent 0.2). So the name is 0.70 of the logo's height (capitals as tall
// as the logo's) and, centred on the logo with line-height 1, its baseline would fall at 0.5 + 0.4 x 0.70 =
// 0.78 of the logo's height; lifted by 0.09 (checked in the close-up) it stands on the logo's baseline.
// Any padding round the logo (the white tile in the dark theme and on the station's header band) is the
// same above and below, so the centring and the lift still hold.
// Used by BrandMark and Letterhead in App.jsx, the board and the admin panel. The brand itself
// (palette, logo, typefaces; 27 Nov 2026) is described in docs/features/STATION-UI.md.
// The name's size and its lift, as fractions of the logo's height (measured above).
export const BRAND_NAME = 0.70;
export const BRAND_LIFT = 0.09;
// The style of the name beside a logo `h` high, in px, or in any CSS length unit (`unit`: "cqh" …).
export function brandName(h, unit = "px") {
  const r = v => Math.round(v * 100) / 100;
  return { fontSize: `${r(h * BRAND_NAME)}${unit}`, lineHeight: 1, position: "relative", top: `${r(-h * BRAND_LIFT)}${unit}` };
}
