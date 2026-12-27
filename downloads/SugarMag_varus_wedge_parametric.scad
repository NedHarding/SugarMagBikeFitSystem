// ============================================================================
// SugarMag Bike Fit System — Parametric Forefoot Varus / Valgus Insole Wedge
// ============================================================================
// Compatible with OpenSCAD Customizer and MakerWorld Parametric Model Maker.
//
// Prints flat on the build plate (Z = 0) with zero supports.
// Recommended slicer settings: 0.06–0.08 mm layer height, 100% infill.
// Reference baseline: Measured Men's US 11–11.5 / EU 44.5 forefoot outline
// (93.4 x 114.8 mm) sitting cleanly in front of a carbon arch support.
// ============================================================================

/* [Fit & Sizing] */
// European shoe size (36–49). US Men's ≈ EU - 33, US Women's ≈ EU - 31.5
eu_size = 44.5; // [36:0.5:49]

// Wedge slope angle in degrees (0.5°–1.0° is a common starting point)
wedge_angle_deg = 1.0; // [0.5:0.05:4.0]

// Foot side to generate
foot_side = "both"; // [right:Right Foot Only, left:Left Foot Only, both:Both (Pair)]

// Wedge tilt direction (varus = thickest under big toe; valgus = thickest under little toe)
wedge_type = "varus"; // [varus:Varus (Thickest under Big Toe), valgus:Valgus (Thickest under Little Toe)]

/* [Fine-Tuning] */
// Forefoot width fit preset (ignored if custom_width_mm > 0)
width_fit = "standard"; // [narrow:Narrow (-6%), standard:Standard, wide:Wide (+6%)]

// Optional exact forefoot width in mm (set 0 to auto-calculate from EU size & width_fit)
custom_width_mm = 0; // [0:0.5:120]

// Minimum thickness at the thin edge in mm (0.24 mm = 3 layers at 0.08 mm)
min_thickness_mm = 0.24; // [0.16:0.04:1.0]

// Spacing between Left & Right wedges when foot_side == "both" (mm)
pair_spacing_mm = 12; // [4:2:30]

/* [Hidden] */
REF_EU = 44.5;
REF_W = 93.35;
REF_L = 114.76;

// Exact CCW forefoot contour extracted from the verified EU 44.5 right-foot STEP model
// Centered in X: -46.67 (medial / big toe) to +46.68 (lateral / little toe), Y: 0.20 to 114.96
BASE_RIGHT_CONTOUR = [
  [46.54, 37.64], [46.15, 41.97], [45.54, 46.28], [44.75, 50.57], [43.81, 54.82],
  [42.73, 59.04], [41.52, 63.22], [40.18, 67.37], [38.69, 71.46], [37.04, 75.49],
  [35.21, 79.44], [33.24, 83.33], [31.13, 87.14], [28.89, 90.87], [26.49, 94.50],
  [23.93, 98.03], [21.18, 101.40], [18.18, 104.56], [14.87, 107.39], [11.27, 109.82],
  [7.40, 111.83], [3.33, 113.37], [-0.89, 114.42], [-5.21, 114.96], [-9.56, 114.96],
  [-13.88, 114.40], [-18.08, 113.27], [-22.07, 111.54], [-25.76, 109.22], [-29.05, 106.38],
  [-31.86, 103.06], [-34.17, 99.37], [-36.07, 95.45], [-37.70, 91.41], [-39.17, 87.31],
  [-40.47, 83.16], [-41.62, 78.95], [-42.62, 74.72], [-43.48, 70.45], [-44.23, 66.16],
  [-44.88, 61.85], [-45.45, 57.53], [-45.93, 53.20], [-46.30, 48.86], [-46.55, 44.52],
  [-46.67, 40.16], [-46.66, 35.81], [-46.52, 31.45], [-46.22, 27.11], [-45.71, 22.78],
  [-44.98, 18.49], [-43.32, 14.50], [-39.45, 12.84], [-35.22, 13.70], [-31.34, 15.69],
  [-27.32, 17.32], [-23.03, 18.08], [-18.68, 18.28], [-14.33, 18.15], [-9.99, 17.74],
  [-5.69, 17.11], [-1.41, 16.27], [2.81, 15.19], [6.95, 13.85], [11.02, 12.31],
  [15.06, 10.69], [19.11, 9.07], [23.14, 7.42], [27.07, 5.54], [30.79, 3.29],
  [34.53, 1.07], [38.73, 0.20], [41.45, 3.48], [43.21, 7.46], [44.36, 11.66],
  [45.10, 15.95], [45.66, 20.26], [46.16, 24.59], [46.53, 28.93], [46.68, 33.28]
];

width_mult = (width_fit == "narrow") ? 0.94 : (width_fit == "wide") ? 1.06 : 1.00;
auto_width_mm = (REF_W + (eu_size - REF_EU) * 1.80) * width_mult;
target_width_mm = (custom_width_mm > 0) ? custom_width_mm : auto_width_mm;

scale_x = target_width_mm / REF_W;
scale_y = eu_size / REF_EU;
target_length_mm = REF_L * scale_y;
max_thickness_mm = min_thickness_mm + target_width_mm * tan(wedge_angle_deg);

echo(str(
  "SugarMag Wedge | EU ", eu_size,
  " | ", wedge_angle_deg, " deg ", wedge_type,
  " | Footprint: ", round(target_width_mm * 10) / 10, " x ", round(target_length_mm * 10) / 10, " mm",
  " | Thickness: ", min_thickness_mm, " -> ", round(max_thickness_mm * 100) / 100, " mm"
));

// Builds a single right-foot wedge (flat bottom Z=0; varus thickest at -X, valgus thickest at +X)
module right_foot_wedge() {
  x_min = -46.67 * scale_x;
  x_max =  46.68 * scale_x;
  clip_h = max_thickness_mm + 30;
  box_w = target_width_mm * 4;
  box_l = target_length_mm * 2;
  box_h = max_thickness_mm + 40;

  intersection() {
    // 1. Extruded forefoot prism
    linear_extrude(height = clip_h, convexity = 4)
      scale([scale_x, scale_y])
        polygon(points = BASE_RIGHT_CONTOUR);

    // 2. Exact planar sloped half-space (Z <= top plane)
    if (wedge_type == "varus") {
      // Hinge at thin lateral edge (x_max, min_thickness_mm); rises toward -X (big toe)
      translate([x_max, 0, min_thickness_mm])
        rotate([0, wedge_angle_deg, 0])
          translate([-box_w / 2, -box_l / 4, -box_h])
            cube([box_w, box_l, box_h]);
    } else {
      // Valgus: hinge at thin medial edge (x_min, min_thickness_mm); rises toward +X (little toe)
      translate([x_min, 0, min_thickness_mm])
        rotate([0, -wedge_angle_deg, 0])
          translate([-box_w / 2, -box_l / 4, -box_h])
            cube([box_w, box_l, box_h]);
    }
  }
}

if (foot_side == "right") {
  right_foot_wedge();
} else if (foot_side == "left") {
  mirror([1, 0, 0]) right_foot_wedge();
} else {
  // Pair laid flat side-by-side (Left on -X, Right on +X — as worn from above)
  shift = target_width_mm / 2 + pair_spacing_mm / 2;
  translate([-shift, 0, 0]) mirror([1, 0, 0]) right_foot_wedge();
  translate([ shift, 0, 0]) right_foot_wedge();
}
